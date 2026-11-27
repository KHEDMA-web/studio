import React, { useMemo } from "react";
import { getRemotionEnvironment, Img, Sequence, staticFile, useCurrentFrame, useVideoConfig, type EffectsProp } from "remotion";
import { Video } from "@remotion/media";
import { lut } from "@remotion/effects/lut";
import { adoucir, fichierLecture } from "./calcul";
import { useEffetsEtalonnage } from "../etalonnage/etalonnage";
import { gradeNeutre, gradeVersCube } from "../etalonnage/grade";
import type { Etalonnage, Grade, Incrustation } from "../schema";

// B-roll et images dans l'image : des plans posés par-dessus la piste principale.
// Plein écran (taille 1) : un plan de coupe qui cache le face caméra le temps d'une phrase.
// Plus petit : une incrustation en coin, aux bords arrondis, avec une ombre.
// Ils reçoivent l'étalonnage du film (et le leur), comme les plans de la piste principale.

const lutDe = (g: Grade | undefined) => (g && !gradeNeutre(g) ? lut({ content: gradeVersCube(g) }) : null);

const UneIncrustation: React.FC<{ it: Incrustation; index: number; etalonnage?: Etalonnage; proxies?: Record<string, string> }> = ({ it, index, etalonnage, proxies }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const taille = Math.min(1, Math.max(0.05, it.cadre?.taille ?? 1));
  const plein = taille >= 0.99;
  const finitions = useEffetsEtalonnage(etalonnage, { finitions: plein });
  const clePropre = JSON.stringify(it.grade ?? null);
  const cleFilm = JSON.stringify(etalonnage?.grade ?? null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const lutPropre = useMemo(() => lutDe(it.grade), [clePropre]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const lutFilm = useMemo(() => lutDe(etalonnage?.grade), [cleFilm]);
  // ordre : étalonnage du plan, puis du film, puis réglages et look (comme sur la piste principale)
  const effets = [lutPropre, lutFilm, ...finitions].filter(Boolean) as unknown as EffectsProp;

  const total = Math.max(1, Math.round(it.duree * fps));
  const f = it.fondu ? Math.max(1, Math.round(it.fondu * fps)) : 0;
  const opacite = f ? Math.max(0, Math.min(1, frame / f, (total - frame) / f)) : 1;
  const z0 = it.cadrage?.zoomDebut ?? 1;
  const z1 = it.cadrage?.zoomFin ?? z0;
  const zoom = z0 + (z1 - z0) * adoucir(frame / total);

  const w = W * taille;
  const h = H * taille;
  const cx = (it.cadre?.x ?? 0.5) * W;
  const cy = (it.cadre?.y ?? 0.5) * H;
  const arrondi = Math.min(0.5, it.cadre?.arrondi ?? (plein ? 0 : 0.06)) * Math.min(w, h);
  const media: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover", transform: zoom !== 1 ? `scale(${zoom})` : undefined };

  return (
    <div
      // data-el : l'incrustation devient cliquable dans l'aperçu de l'éditeur (puce [B-roll 1 · 0:03] dans le chat)
      data-el={`incrustation:${index}`}
      style={{
        position: "absolute",
        left: cx - w / 2,
        top: cy - h / 2,
        width: w,
        height: h,
        overflow: "hidden",
        borderRadius: arrondi,
        opacity: opacite,
        boxShadow: plein ? undefined : `0 ${H * 0.008}px ${H * 0.03}px rgba(0,0,0,0.45)`,
        pointerEvents: "auto",
      }}
    >
      {it.type === "video" ? (
        <Video
          src={staticFile(fichierLecture(it.source, proxies, getRemotionEnvironment().isRendering))}
          trimBefore={Math.round((it.entree ?? 0) * fps)}
          playbackRate={it.vitesse ?? 1}
          volume={it.volume ?? 0}
          muted={!it.volume}
          objectFit="cover"
          style={media}
          effects={effets}
        />
      ) : (
        <Img src={staticFile(it.source)} style={media} effects={effets} />
      )}
    </div>
  );
};

export const Incrustations: React.FC<{ items: Incrustation[]; etalonnage?: Etalonnage; proxies?: Record<string, string> }> = ({ items, etalonnage, proxies }) => {
  const { fps } = useVideoConfig();
  return (
    <>
      {items.map((it, index) => (
        <Sequence key={it.id} from={Math.round(it.debut * fps)} durationInFrames={Math.max(1, Math.round(it.duree * fps))} premountFor={Math.round(fps)} name={`B-roll ${index + 1}`}>
          <UneIncrustation it={it} index={index} etalonnage={etalonnage} proxies={proxies} />
        </Sequence>
      ))}
    </>
  );
};
