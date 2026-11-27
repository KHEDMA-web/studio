import React from "react";
import { AbsoluteFill, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { TitreMontage } from "../schema";

// Titres animés posés par-dessus le montage : cartons d'intertitre, bas de casse, mentions.
// C'est ce qui fait la différence entre un montage nu, un montage + motion (mixte) et
// une vidéo entièrement fabriquée (aucun plan, que des titres).

const COULEUR = "#ffffff";
const ACCENT = "#ffcf3f";
const POLICE = "Montserrat";

/** Découpe « un *mot* accentué » en morceaux normaux et accentués. */
const morceaux = (texte: string) =>
  texte.split(/(\*[^*]+\*)/g).filter(Boolean).map((m) =>
    m.startsWith("*") && m.endsWith("*") && m.length > 2 ? { texte: m.slice(1, -1), accent: true } : { texte: m, accent: false },
  );

const UnTitre: React.FC<{ t: TitreMontage; index: number }> = ({ t, index }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const total = Math.max(1, Math.round((t.fin - t.debut) * fps));

  const style = t.style ?? "carte";
  const position = t.position ?? "centre";
  const animation = t.animation ?? "ressort";
  const couleur = t.couleur ?? COULEUR;
  const accent = t.accent ?? ACCENT;
  const police = t.police ?? POLICE;
  // la taille suit la largeur de la vidéo : un titre tient pareil en 9:16 et en 16:9
  const taille = (W / 1080) * 68 * (t.taille ?? 1);

  // entrée sur les 18 premières images, sortie sur les 12 dernières
  const entree = spring({ frame, fps, config: { damping: 200, mass: 0.6 }, durationInFrames: 18 });
  const sortie = interpolate(frame, [total - 12, total], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const opacite = Math.min(animation === "ressort" ? Math.min(1, entree * 1.4) : entree, sortie);

  let transformation = "";
  if (animation === "ressort") transformation = `scale(${interpolate(entree, [0, 1], [0.86, 1])})`;
  else if (animation === "glisse") transformation = `translateY(${interpolate(entree, [0, 1], [taille * 0.5, 0])}px)`;

  // machine à écrire : les caractères arrivent un par un
  const avancement = animation === "machine" ? interpolate(frame, [0, Math.min(total - 12, t.texte.length * 1.6)], [0, t.texte.length], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : null;

  const lignes = (avancement === null ? t.texte : t.texte.slice(0, Math.round(avancement))).split("\n");

  const boite: React.CSSProperties =
    style === "carte"
      ? { background: "rgba(10,10,12,0.62)", padding: `${taille * 0.5}px ${taille * 0.72}px`, borderRadius: taille * 0.3, backdropFilter: "blur(6px)" }
      : style === "bandeau"
        ? { background: "rgba(10,10,12,0.78)", padding: `${taille * 0.34}px ${taille * 0.6}px`, borderLeft: `${Math.max(3, taille * 0.09)}px solid ${accent}` }
        : { textShadow: `0 ${taille * 0.05}px ${taille * 0.2}px rgba(0,0,0,0.75)` };

  const place: React.CSSProperties =
    typeof t.y === "number"
      ? { top: H * t.y, alignItems: "center", transform: "translateY(-50%)" }
      : position === "haut"
      ? { top: H * 0.14, alignItems: "flex-start" }
      : position === "bas"
        ? { top: H * 0.74, alignItems: "flex-end" }
        : { top: H * 0.5, alignItems: "center", transform: "translateY(-50%)" };

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: W * 0.08,
          width: W * 0.84,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          ...place,
          opacity: opacite,
        }}
      >
        {/* data-el : le titre devient cliquable dans l'aperçu de l'éditeur (puce [Titre « … »] dans le chat) */}
        <div data-el={`titre:${index}`} style={{ transform: transformation, transformOrigin: style === "bandeau" ? "0% 50%" : "50% 50%", pointerEvents: "auto", ...boite }}>
          {t.surtitre && (
            <div style={{ fontFamily: `"${police}"`, fontWeight: 800, fontSize: taille * 0.3, letterSpacing: "0.3em", color: accent, textTransform: "uppercase", marginBottom: taille * 0.22 }}>
              {t.surtitre}
            </div>
          )}
          <div style={{ fontFamily: `"${police}"`, fontWeight: 800, fontSize: taille, lineHeight: 1.12, color: couleur, letterSpacing: "-0.015em" }}>
            {lignes.map((ligne, i) => (
              <div key={i}>
                {morceaux(ligne).map((m, k) => (
                  <span key={k} style={m.accent ? { color: accent } : undefined}>{m.texte}</span>
                ))}
                {/* une ligne vide garde sa hauteur */}
                {ligne === "" && " "}
              </div>
            ))}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const Titres: React.FC<{ titres: TitreMontage[] }> = ({ titres }) => {
  const { fps } = useVideoConfig();
  return (
    <>
      {titres.map((t, index) => {
        const from = Math.round(t.debut * fps);
        const duree = Math.max(1, Math.round((t.fin - t.debut) * fps));
        return (
          <Sequence key={t.id} from={from} durationInFrames={duree} layout="none" name={`Titre ${t.texte.slice(0, 18)}`}>
            <UnTitre t={t} index={index} />
          </Sequence>
        );
      })}
    </>
  );
};
