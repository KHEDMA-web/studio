import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { continueRender, delayRender, getRemotionEnvironment, Sequence, Solid, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Audio, Video } from "@remotion/media";
import { compositeur } from "./compositeur";
import { gradeNeutre, gradeVersTexture } from "../etalonnage/grade";
import { cadrageA, etatPiste, fichierLecture, type ClipPlace } from "./calcul";
import { useEffetsEtalonnage } from "../etalonnage/etalonnage";
import type { Etalonnage } from "../schema";

// La piste vidéo : chaque clip est dessiné dans son propre plan (canvas 2D au format de sortie,
// cadrage « cover » + mouvement lent), puis le compositeur WebGL assemble le ou les deux plans
// actifs (transition) et l'étalonnage du projet passe par-dessus.

type Dessin = (id: string, frameAbs: number, signature: string) => void;

// ce qui change le dessin d'un plan : s'il change, le plan est redessiné même sur la même image
const signature = (c: ClipPlace) => JSON.stringify([c.source, c.duree, c.entree, c.vitesse, c.cadrage, c.cles]);
type Dims = { w: number; h: number };

const dimensions = (src: CanvasImageSource): Dims => {
  const s = src as { displayWidth?: number; displayHeight?: number; videoWidth?: number; videoHeight?: number; naturalWidth?: number; naturalHeight?: number; width?: number | SVGAnimatedLength; height?: number | SVGAnimatedLength };
  const w = s.displayWidth ?? s.videoWidth ?? s.naturalWidth ?? (typeof s.width === "number" ? s.width : 0);
  const h = s.displayHeight ?? s.videoHeight ?? s.naturalHeight ?? (typeof s.height === "number" ? s.height : 0);
  return { w, h };
};

const dessinerPlan = (canvas: HTMLCanvasElement, src: CanvasImageSource, clip: ClipPlace, tLocal: number) => {
  const ctx = canvas.getContext("2d")!;
  const W = canvas.width;
  const H = canvas.height;
  const { w, h } = dimensions(src);
  if (!w || !h) return;
  const c = cadrageA(clip, tLocal);
  const zoom = c.zoom;
  const echelle = Math.max(W / w, H / h) * zoom;
  const dw = w * echelle;
  const dh = h * echelle;
  const dx = (W - dw) / 2 - (c.x ?? 0) * Math.max(0, (dw - W) / 2);
  const dy = (H - dh) / 2 - (c.y ?? 0) * Math.max(0, (dh - H) / 2);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, dx, dy, dw, dh);
};

const imagesChargees = new Map<string, Promise<HTMLImageElement>>();
const chargerImage = (src: string) => {
  if (!imagesChargees.has(src)) {
    imagesChargees.set(
      src,
      new Promise((ok, ko) => {
        const img = new Image();
        img.onload = () => ok(img);
        img.onerror = () => ko(new Error(`Image introuvable : ${src}`));
        img.src = src;
      }),
    );
  }
  return imagesChargees.get(src)!;
};

const SourceImage: React.FC<{ clip: ClipPlace; canvas: HTMLCanvasElement; decalage: number; onDessine: Dessin }> = ({ clip, canvas, decalage, onDessine }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    const h = delayRender(`image ${clip.source}`);
    chargerImage(staticFile(clip.source)).then(setImg).finally(() => continueRender(h));
  }, [clip.source]);
  useLayoutEffect(() => {
    if (!img) return;
    dessinerPlan(canvas, img, clip, frame / fps);
    onDessine(clip.id, frame + decalage, signature(clip));
  }, [img, frame, canvas, clip, fps, decalage, onDessine]);
  return null;
};

const SourceVideo: React.FC<{ clip: ClipPlace; canvas: HTMLCanvasElement; decalage: number; onDessine: Dessin; proxies?: Record<string, string> }> = ({ clip, canvas, decalage, onDessine, proxies }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ref = useRef({ frame, clip, canvas, decalage, onDessine, fps });
  ref.current = { frame, clip, canvas, decalage, onDessine, fps };
  // callback stable : un nouveau callback à chaque rendu ferait réextraire l'image de la vidéo
  const surImage = useCallback((image: CanvasImageSource) => {
    const r = ref.current;
    dessinerPlan(r.canvas, image, r.clip, r.frame / r.fps);
    r.onDessine(r.clip.id, r.frame + r.decalage, signature(r.clip));
  }, []);
  return (
    <Video
      src={staticFile(fichierLecture(clip.source, proxies, getRemotionEnvironment().isRendering))}
      headless
      muted
      trimBefore={Math.round((clip.entree ?? 0) * fps)}
      playbackRate={clip.vitesse ?? 1}
      onVideoFrame={surImage}
    />
  );
};

export const Piste: React.FC<{ places: ClipPlace[]; etalonnage?: Etalonnage; proxies?: Record<string, string> }> = ({ places, etalonnage, proxies }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const plans = useRef(new Map<string, HTMLCanvasElement>());
  const recus = useRef(new Map<string, { f: number; sig: string }>());
  const plan = (id: string) => {
    let c = plans.current.get(id);
    if (!c) {
      c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      // plan en mémoire processeur : sinon le compositeur WebGL peut lire un canvas GPU pas encore rempli
      c.getContext("2d", { willReadFrequently: true, alpha: false });
      plans.current.set(id, c);
    }
    return c;
  };

  // un plan retiré du montage libère son image (8 Mo par plan en 1080×1920)
  const ids = places.map((c) => c.id).join("|");
  useEffect(() => {
    const vivants = new Set(ids.split("|"));
    for (const [id, c] of plans.current) {
      if (vivants.has(id)) continue;
      c.width = 0;
      c.height = 0;
      plans.current.delete(id);
      recus.current.delete(id);
    }
  }, [ids]);

  const etat = etatPiste(places, frame / fps);
  const actifs = etat ? [etat.a, etat.b].filter((c): c is ClipPlace => Boolean(c)) : [];

  // Le rendu attend que chaque plan actif soit dessiné pour cette image précise.
  const [version, setVersion] = useState(0);
  const poignee = useRef<number | null>(null);
  const onDessine = useCallback<Dessin>((id, f, sig) => {
    // le même plan redessiné à l'identique pour la même image ne relance pas le compositeur (évite une boucle)
    const r = recus.current.get(id);
    if (r && r.f === f && r.sig === sig) return;
    recus.current.set(id, { f, sig });
    setVersion((v) => v + 1);
  }, []);
  useLayoutEffect(() => {
    if (poignee.current === null) poignee.current = delayRender(`piste image ${frame}`);
  }, [frame]);
  const pret = actifs.every((c) => recus.current.get(c.id)?.f === frame);
  useEffect(() => {
    if (pret && poignee.current !== null) {
      continueRender(poignee.current);
      poignee.current = null;
    }
  }, [pret, version, frame]);

  const etalonnageEffets = useEffetsEtalonnage(etalonnage);
  // étalonnage à la main (roues, courbes, couleurs) : celui du plan, puis celui du film, cuits en LUT
  const lut = (g: ClipPlace["grade"] | undefined) => (g && !gradeNeutre(g) ? gradeVersTexture(g) : null);
  const lutA = lut(etat?.a.grade);
  const lutB = lut(etat?.b?.grade);
  const lutFilm = useMemo(() => lut(etalonnage?.grade), [etalonnage?.grade]);
  const effets = useMemo(
    () => [
      compositeur({
        a: etat ? plan(etat.a.id) : null,
        b: etat?.b ? plan(etat.b.id) : null,
        progres: etat?.progres ?? 0,
        transition: etat?.transition?.type ?? null,
        reglages: etat?.transition?.params,
        correctionA: etat?.a.correction,
        correctionB: etat?.b?.correction,
        version,
        ids: etat ? `${etat.a.id}|${etat.b?.id ?? ""}` : "",
        lutA,
        lutB,
        lutFilm,
      }),
      ...etalonnageEffets,
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [etat?.a.id, etat?.b?.id, etat?.progres, etat?.transition?.type, version, etalonnageEffets, JSON.stringify([etat?.a.correction, etat?.b?.correction, etat?.transition?.params]), lutA?.cle, lutB?.cle, lutFilm?.cle],
  );

  return (
    <>
      {places.map((c) => {
        const debut = Math.round(c.debut * fps);
        const duree = Math.max(1, Math.round((c.fin - c.debut) * fps));
        const props = { clip: c, canvas: plan(c.id), decalage: debut, onDessine, proxies };
        return (
          <Sequence key={c.id} from={debut} durationInFrames={duree} premountFor={Math.round(fps)} name={`Plan ${c.index + 1}`}>
            {c.type === "video" ? <SourceVideo {...props} /> : <SourceImage {...props} />}
          </Sequence>
        );
      })}
      <Solid width={width} height={height} color="#000000" effects={effets} style={{ position: "absolute", inset: 0 }} />
      <SonsDesClips places={places} />
    </>
  );
};

/** Le son des clips vidéo, en fondu croisé pendant les transitions. */
const SonsDesClips: React.FC<{ places: ClipPlace[] }> = ({ places }) => {
  const { fps } = useVideoConfig();
  return (
    <>
      {places
        .filter((c) => c.type === "video" && (c.volume ?? 1) > 0)
        .map((c) => {
          const v = c.vitesse ?? 1;
          // J-cut : le son commence avant l'image (pas avant le début du fichier) ; L-cut : il continue après
          const avant = Math.min(c.sonAvant ?? 0, (c.entree ?? 0) / v);
          const apres = c.sonApres ?? 0;
          const debut = Math.round((c.debut - avant) * fps);
          const duree = Math.max(1, Math.round((c.fin - c.debut + avant + apres) * fps));
          const precedent = c.index > 0 ? places[c.index - 1] : null;
          const suivant = places[c.index + 1];
          // fondus : transition d'image, ou débordement du son d'un voisin (on lui laisse la place en douceur)
          const entree = Math.max(c.transitionEntree ? c.transitionEntree.duree * fps : 0, avant * fps, (precedent?.sonApres ?? 0) * fps);
          const sortie = Math.max(suivant?.transitionEntree ? suivant.transitionEntree.duree * fps : 0, apres * fps, (suivant?.sonAvant ?? 0) * fps);
          return (
            <Sequence key={`son-${c.id}`} from={debut} durationInFrames={duree} layout="none" name={`Son plan ${c.index + 1}`}>
              <Audio
                src={staticFile(c.source)}
                trimBefore={Math.round(Math.max(0, (c.entree ?? 0) - avant * v) * fps)}
                playbackRate={v}
                volume={(f) => {
                  const fi = entree ? Math.min(1, f / entree) : 1;
                  const fo = sortie ? Math.min(1, (duree - f) / sortie) : 1;
                  return (c.volume ?? 1) * Math.max(0, Math.min(fi, fo));
                }}
              />
            </Sequence>
          );
        })}
    </>
  );
};
