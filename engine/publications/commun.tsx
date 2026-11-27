import React, { createContext, useContext } from "react";
import { CanvasImage, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { useEffetsEtalonnage } from "../etalonnage/etalonnage";
import type { Charte } from "../schema";

// Contexte commun aux gabarits : dimensions, charte, zones sûres, animation d'entrée.

export type FormatId = "story" | "portrait" | "carre";
export type Ctx = {
  W: number;
  H: number;
  u: number; // 1 px de la maquette 1080 de large
  format: FormatId;
  charte: Charte;
  zone: { haut: number; bas: number; cote: number };
  animee: boolean;
  duree: number; // secondes de la diapo
  compte?: string;
  page?: { n: number; total: number };
  index?: number; // rang de la diapo, pour cliquer un élément dans l'aperçu du Studio
};

export const CtxPub = createContext<Ctx | null>(null);
export const useCtx = () => {
  const c = useContext(CtxPub);
  if (!c) throw new Error("Gabarit hors d'une publication");
  return c;
};

/** Attribut qui rend un élément cliquable dans l'aperçu (il devient une puce dans le chat). */
export const useEl = () => {
  const { index } = useCtx();
  return (champ: string) => ({ "data-el": `${index ?? 0}:${champ}` });
};

/** Style d'entrée du i-ème élément, selon la personnalité de mouvement de la charte. */
export const useEntree = () => {
  const { charte, animee, u } = useCtx();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const m = charte.mouvement;
  return (i: number): React.CSSProperties => {
    if (!animee) return {};
    const f = frame - Math.round((0.12 + i * m.decalage) * fps);
    const s = spring({ frame: f, fps, config: m.ressort });
    const o = Math.min(1, Math.max(0, s * 1.4));
    switch (m.entree) {
      case "glisse":
        return { opacity: o, transform: `translateY(${(1 - s) * 46 * u}px)` };
      case "flou":
        return { opacity: o, filter: `blur(${Math.max(0, 1 - s) * 16 * u}px)`, transform: `translateY(${(1 - s) * 14 * u}px)` };
      case "zoom":
        return { opacity: o, transform: `scale(${0.84 + 0.16 * s})` };
      case "rebond":
        return { opacity: Math.min(1, Math.max(0, f / 4)), transform: `translateY(${(1 - s) * 90 * u}px) rotate(${(1 - s) * -3}deg)` };
      case "masque":
        return { clipPath: `inset(0 0 ${Math.max(0, 1 - s) * 100}% 0)`, transform: `translateY(${(1 - s) * 24 * u}px)` };
      case "coupe":
        return { opacity: f >= 0 ? 1 : 0 };
    }
  };
};

/** Texte avec *accent* : le mot entre étoiles prend la police et la couleur d'accent de la charte. */
export const TexteAccent: React.FC<{ texte: string; couleurAccent?: string }> = ({ texte, couleurAccent }) => {
  const { charte } = useCtx();
  const p = charte.polices.accent;
  return (
    <>
      {texte.split(/(\*[^*]+\*)/g).map((seg, i) =>
        seg.startsWith("*") && seg.endsWith("*") ? (
          <span key={i} style={{ fontFamily: `"${p.famille}"`, fontWeight: p.graisse, fontStyle: p.style ?? "normal", color: couleurAccent ?? charte.couleurs.accent, textTransform: p.majuscules === false ? "none" : undefined }}>
            {seg.slice(1, -1)}
          </span>
        ) : (
          <React.Fragment key={i}>{seg.split("\n").flatMap((l, j) => (j ? [<br key={j} />, l] : [l]))}</React.Fragment>
        ),
      )}
    </>
  );
};

export const styleTitre = (charte: Charte, taille: number): React.CSSProperties => {
  const p = charte.polices.titre;
  return {
    fontFamily: `"${p.famille}"`,
    fontWeight: p.graisse,
    fontSize: taille,
    lineHeight: p.hauteur ?? 1,
    letterSpacing: p.interlettrage ?? "-0.02em",
    textTransform: p.majuscules ? "uppercase" : "none",
    margin: 0,
    textWrap: "balance",
    textShadow: charte.forme.lueur ? `0 0 ${taille * 0.18}px ${charte.couleurs.accent}88` : undefined,
  };
};

export const styleTexte = (charte: Charte, taille: number): React.CSSProperties => ({
  fontFamily: `"${charte.polices.texte.famille}"`,
  fontWeight: charte.polices.texte.graisse,
  fontSize: taille,
  lineHeight: 1.32,
  margin: 0,
  textWrap: "pretty",
});

/** Taille de titre selon le format et la longueur du texte. */
export const tailleTitre = (format: FormatId, texte = "", u: number) => {
  const base = { story: 142, portrait: 108, carre: 96 }[format];
  const n = texte.replace(/\*/g, "").length;
  const k = n > 70 ? 0.62 : n > 48 ? 0.74 : n > 30 ? 0.88 : 1;
  return base * k * u;
};

/** Couleur d'accent lisible sur une photo assombrie : éclaircie si elle est trop sombre. */
export const accentSurPhoto = (hex: string) => {
  const n = parseInt(hex.slice(1, 7), 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  // une couleur vive (valeur haute) reste lisible sur fond sombre ; une couleur terne est éclaircie
  const valeur = Math.max(...rgb) / 255;
  if (valeur >= 0.8) return hex;
  const k = 0.5;
  return `rgb(${rgb.map((v) => Math.round(v + (255 - v) * k)).join(",")})`;
};

export const rayonCarte = (charte: Charte, u: number) => Math.min(charte.forme.rayon, 56) * u;

export const ombreCarte = (charte: Charte, u: number): React.CSSProperties =>
  charte.forme.ombreDure
    ? { border: `${charte.forme.bordure * u}px solid ${charte.couleurs.texte}`, boxShadow: `${12 * u}px ${12 * u}px 0 ${charte.couleurs.texte}` }
    : charte.forme.lueur
      ? { border: `${charte.forme.bordure * u}px solid ${charte.couleurs.accent}`, boxShadow: `0 0 ${40 * u}px ${charte.couleurs.accent}55` }
      : { boxShadow: `0 ${24 * u}px ${60 * u}px rgba(0,0,0,0.22)` };

/** Photo avec le look de la charte et un léger mouvement lent. */
export const Photo: React.FC<{ src: string; style?: React.CSSProperties; point?: { x?: number; y?: number }; largeur: number; hauteur: number; el?: string }> = ({ src, style, point, largeur, hauteur, el }) => {
  const { charte, animee, duree } = useCtx();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const effets = useEffetsEtalonnage({ look: charte.photo.look, intensite: charte.photo.intensite, grain: 0, vignette: 0, halo: 0 });
  const zoom = animee ? interpolate(frame, [0, duree * fps], [1.0, 1.07], { extrapolateRight: "clamp" }) : 1;
  return (
    <div data-el={el} style={{ overflow: "hidden", position: "relative", width: largeur, height: hauteur, ...style }}>
      <div style={{ width: "100%", height: "100%", transform: `scale(${zoom})`, transformOrigin: `${point?.x ?? 50}% ${point?.y ?? 50}%` }}>
        <CanvasImage src={staticFile(src)} width={Math.round(largeur)} height={Math.round(hauteur)} fit="cover" effects={effets} style={{ width: "100%", height: "100%", display: "block" }} />
      </div>
    </div>
  );
};

export const Bouton: React.FC<{ texte: string; style?: React.CSSProperties; inverse?: boolean; el?: string }> = ({ texte, style, inverse, el }) => {
  const { charte, u } = useCtx();
  const c = charte.couleurs;
  return (
    <div
      data-el={el}
      style={{
        alignSelf: "flex-start",
        display: "inline-flex",
        alignItems: "center",
        gap: 16 * u,
        padding: `${24 * u}px ${42 * u}px`,
        borderRadius: Math.min(charte.forme.rayon, 999) * u,
        background: inverse ? c.surface : c.accent,
        color: inverse ? c.texte : c.surAccent,
        ...styleTexte(charte, 38 * u),
        fontWeight: 800,
        letterSpacing: "0.01em",
        ...(charte.forme.ombreDure ? { border: `${4 * u}px solid ${c.texte}`, boxShadow: `${8 * u}px ${8 * u}px 0 ${c.texte}` } : {}),
        ...(charte.forme.lueur ? { boxShadow: `0 0 ${36 * u}px ${c.accent}aa` } : {}),
        ...style,
      }}
    >
      {texte}
      <span style={{ fontFamily: "Inter", fontWeight: 800 }}>→</span>
    </div>
  );
};

export const Badge: React.FC<{ texte: string; style?: React.CSSProperties; couleur?: string; fond?: string; el?: string }> = ({ texte, style, couleur, fond, el }) => {
  const { charte, u } = useCtx();
  const c = charte.couleurs;
  return (
    <div
      data-el={el}
      style={{
        alignSelf: "flex-start",
        padding: `${12 * u}px ${24 * u}px`,
        borderRadius: Math.min(charte.forme.rayon, 999) * u,
        background: fond ?? c.accent,
        color: couleur ?? c.surAccent,
        fontFamily: `"${charte.polices.texte.famille}"`,
        fontWeight: 800,
        fontSize: 28 * u,
        letterSpacing: "0.14em",
        textTransform: "uppercase",
        ...style,
      }}
    >
      {texte}
    </div>
  );
};

/** Grain de pellicule animé, d'après la charte (aucun effet si grain = 0). */
export const Grain: React.FC = () => {
  const { charte } = useCtx();
  const frame = useCurrentFrame();
  if (!charte.forme.grain) return null;
  return (
    <svg style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: charte.forme.grain * 4, mixBlendMode: "overlay", pointerEvents: "none" }}>
      <filter id={`grain-${frame % 12}`}>
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={frame % 12} stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width="100%" height="100%" filter={`url(#grain-${frame % 12})`} />
    </svg>
  );
};
