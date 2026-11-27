import React, { useMemo } from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { HESITATIONS, trouverStyle, type StyleSousTitres } from "./styles";
import type { Mot, SousTitres as SousTitresT } from "../schema";

// Sous-titres calés au mot, rendus selon un style de la bibliothèque (styles.ts).

type MotP = Mot & { cle: boolean; idx: number }; // idx : position dans la liste d'origine (clic dans l'éditeur)
type Page = { mots: MotP[]; debut: number; fin: number };

const nu = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/** Règles d'écriture : hésitations, mots-clés (*étoiles*, liste, chiffres), ponctuation. */
export const preparerMots = (mots: Mot[], style: StyleSousTitres, motsCles: string[] = []): MotP[] => {
  const cles = new Set(motsCles.map(nu));
  const res: MotP[] = [];
  mots.forEach((m, idx) => {
    let texte = m.texte.trim();
    if (!texte) return;
    if (style.ecriture.sansHesitations && HESITATIONS.has(nu(texte))) return;
    let cle = false;
    if (/^\*.+\*[.,!?;:…]*$/.test(texte)) {
      cle = true;
      texte = texte.replace(/\*/g, "");
    }
    if (cles.has(nu(texte)) || /\d/.test(texte)) cle = true;
    if (style.ecriture.sansPonctuation) texte = texte.replace(/[.,;:…]+$/u, "").replace(/^[«"“]|[»"”]$/gu, "");
    if (texte) res.push({ ...m, texte, cle, idx });
  });
  return res;
};

export const decouperPages = (mots: MotP[], maxMots: number, maxCaracteres: number, parPhrase: boolean, pauseMax = 0.6): Page[] => {
  const pages: Page[] = [];
  let courant: MotP[] = [];
  let caracteres = 0;
  const fermer = () => {
    if (!courant.length) return;
    pages.push({ mots: courant, debut: courant[0].debut, fin: courant[courant.length - 1].fin });
    courant = [];
    caracteres = 0;
  };
  mots.forEach((m, i) => {
    const prec = mots[i - 1];
    const finPhrase = parPhrase && prec && /[.!?…]$/.test(prec.texte);
    const trop = courant.length >= maxMots || (courant.length > 0 && caracteres + 1 + m.texte.length > maxCaracteres);
    if (trop || (prec && m.debut - prec.fin > pauseMax) || finPhrase) fermer();
    courant.push(m);
    caracteres += (caracteres ? 1 : 0) + m.texte.length;
  });
  fermer();
  pages.forEach((p, i) => {
    const suivante = pages[i + 1];
    p.fin = suivante ? Math.min(suivante.debut, p.fin + 0.8) : p.fin + 0.6;
  });
  return pages;
};

export const SousTitres: React.FC<{ st: SousTitresT; largeur?: number; hauteur?: number }> = ({ st, largeur, hauteur }) => {
  const frame = useCurrentFrame();
  const conf = useVideoConfig();
  const fps = conf.fps;
  const W = largeur ?? conf.width;
  const H = hauteur ?? conf.height;
  const t = frame / fps;

  const style = useMemo(() => {
    const s = trouverStyle(st.style);
    return {
      ...s,
      police: st.police ?? s.police,
      taille: st.taille ?? s.taille,
      y: st.y ?? s.y,
      couleurs: {
        ...s.couleurs,
        texte: st.couleur ?? s.couleurs.texte,
        actif: st.accent ?? s.couleurs.actif,
        motCle: st.accent ?? s.couleurs.motCle,
        contour: st.contour ?? s.couleurs.contour,
      },
      decoupe: { ...s.decoupe, maxMots: st.motsParGroupe ?? s.decoupe.maxMots },
    };
  }, [st]);
  const pages = useMemo(
    () => decouperPages(preparerMots(st.mots, style, st.motsCles), style.decoupe.maxMots, style.decoupe.maxCaracteres, style.decoupe.parPhrase),
    [st.mots, st.motsCles, style],
  );
  const page = pages.find((p) => t >= p.debut && t < p.fin);
  if (!page) return null;

  const fDebut = Math.round(page.debut * fps);
  const s = spring({ frame: frame - fDebut, fps, config: { damping: 15, stiffness: 210, mass: 0.6 } });
  const resteSortie = clamp((page.fin - t) / 0.14);
  let opacite = 1;
  let ty = 0;
  let echelle = 1;
  if (style.animationGroupe === "fondu") opacite = clamp(s * 1.6);
  if (style.animationGroupe === "glisse") { ty = (1 - s) * 70; opacite = clamp(s * 1.6); }
  if (style.animationGroupe === "zoom") echelle = 0.82 + 0.18 * s;
  if (style.sortie === "fondu") opacite *= resteSortie;
  if (style.sortie === "glisse") { ty -= (1 - resteSortie) * 50; opacite *= resteSortie; }

  const c = style.couleurs;
  const taille = style.taille;
  const boite = c.fondGroupe
    ? { background: c.fondGroupe, padding: `${taille * 0.32}px ${taille * 0.5}px`, borderRadius: taille * 0.28 }
    : {};

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          top: style.y * H,
          left: (W * (1 - style.largeur)) / 2,
          width: W * style.largeur,
          display: "flex",
          justifyContent: "center",
          transform: `translateY(calc(-50% + ${ty}px)) scale(${echelle}) rotate(${style.inclinaison ?? 0}deg)`,
          opacity: opacite,
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            alignItems: "baseline",
            // l'espace tient compte du contour et du grossissement du mot actif, sinon les mots se touchent
            gap: `${taille * 0.08}px ${taille * (style.actif === "echelle" || style.animationMot === "zoom" ? 0.4 : 0.28) + style.contour}px`,
            fontFamily: `"${style.police}"`,
            fontWeight: style.graisse,
            fontSize: taille,
            lineHeight: style.hauteurLigne ?? 1.12,
            letterSpacing: style.interlettrage ?? "-0.01em",
            textTransform: style.majuscules ? "uppercase" : "none",
            textAlign: "center",
            ...boite,
          }}
        >
          {page.mots.map((m, i) => (
            <MotRendu key={`${m.debut}-${i}`} m={m} i={i} t={t} frame={frame} fps={fps} style={style} finActif={page.mots[i + 1]?.debut ?? page.fin} />
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const MotRendu: React.FC<{ m: MotP; i: number; t: number; frame: number; fps: number; style: StyleSousTitres; finActif: number }> = ({ m, i, t, frame, fps, style, finActif }) => {
  const c = style.couleurs;
  const u = t - m.debut;
  const avenir = u < 0;
  const actif = !avenir && t < finActif;
  const duree = Math.max(0.08, m.fin - m.debut);
  const fMot = frame - Math.round(m.debut * fps);
  const css: React.CSSProperties = { display: "inline-block", position: "relative", whiteSpace: "pre", transformOrigin: "50% 60%" };
  let tf = "";
  let couleur = avenir ? c.avenir : m.cle ? c.motCle : c.texte;
  if (actif && ["couleur", "echelle", "arc-en-ciel", "lueur", "projecteur", "pastille"].includes(style.actif)) couleur = m.cle ? c.motCle : c.actif;
  let texte: React.ReactNode = m.texte;

  // animation d'arrivée du mot
  if (!avenir) {
    if (style.animationMot === "pop") tf += ` scale(${0.55 + 0.45 * spring({ frame: fMot, fps, config: { damping: 9, stiffness: 260, mass: 0.5 } })})`;
    if (style.animationMot === "zoom") tf += ` scale(${1.4 - 0.4 * spring({ frame: fMot, fps, config: { damping: 13, stiffness: 240, mass: 0.5 } })})`;
    if (style.animationMot === "rebond") {
      const b = spring({ frame: fMot, fps, config: { damping: 7, stiffness: 180, mass: 0.6 } });
      tf += ` translateY(${(1 - b) * -taillePx(style) * 0.7}px)`;
      css.opacity = clamp(fMot / 3);
    }
    if (style.animationMot === "flou") css.filter = `blur(${(1 - clamp(u / 0.18)) * 10}px)`;
    if (style.animationMot === "apparition") css.opacity = clamp(u / 0.08);
    if (style.animationMot === "scintille") css.opacity = u < 0.22 ? [1, 0.25, 1, 0.5, 1, 0.8, 1][Math.floor(u / 0.035)] ?? 1 : 1;
    if (style.animationMot === "machine") {
      const n = Math.ceil(m.texte.length * clamp(u / (duree * 0.85)));
      texte = (
        <>
          {m.texte.slice(0, n)}
          <span style={{ opacity: 0 }}>{m.texte.slice(n)}</span>
        </>
      );
    }
  } else {
    if (style.animationMot === "machine") return null; // la machine à écrire ne réserve pas la place des mots à venir
    if (style.animationMot === "flou") css.filter = "blur(10px)";
    if (["rebond", "apparition", "machine"].includes(style.animationMot)) css.opacity = 0;
  }
  if (style.animationMot === "vague") tf += ` translateY(${Math.sin(t * 4 + i * 0.9) * taillePx(style) * 0.07 - (actif ? taillePx(style) * 0.12 : 0)}px)`;

  // mise en avant du mot en cours
  if (actif) {
    const a = spring({ frame: fMot, fps, config: { damping: 14, stiffness: 300, mass: 0.5 } });
    if (style.actif === "echelle") tf += ` scale(${1 + 0.1 * a})`;
    if (style.actif === "pastille") {
      css.background = c.fondActif;
      css.borderRadius = "0.2em";
      css.padding = "0 0.18em";
      css.margin = "0 -0.18em";
      tf += ` scale(${0.94 + 0.06 * a}) rotate(${(i % 2 ? 1 : -1) * 1.5}deg)`;
    }
    if (style.actif === "surligneur") {
      css.backgroundImage = `linear-gradient(transparent 52%, ${c.fondActif} 52%, ${c.fondActif} 92%, transparent 92%)`;
      css.backgroundRepeat = "no-repeat";
      css.backgroundSize = `${clamp(u / 0.16) * 100}% 100%`;
    }
    if (style.actif === "arc-en-ciel") couleur = `hsl(${(t * 420 + i * 47) % 360}, 95%, 62%)`;
    if (style.actif === "lueur") css.textShadow = `0 0 10px ${couleur}, 0 0 26px ${c.motCle}, 0 0 54px ${c.motCle}`;
  }
  if (style.actif === "surligneur" && !avenir && !actif) {
    css.backgroundImage = `linear-gradient(transparent 52%, ${c.fondActif} 52%, ${c.fondActif} 92%, transparent 92%)`;
    css.backgroundRepeat = "no-repeat";
  }
  if (style.actif === "lueur" && !actif && !avenir) css.textShadow = `0 0 8px ${couleur}`;
  if (style.actif === "projecteur") css.opacity = actif ? 1 : 0.32;
  if (style.actif === "karaoke") {
    const p = avenir ? 0 : actif ? clamp(u / duree) * 100 : 100;
    css.backgroundImage = `linear-gradient(90deg, ${m.cle ? c.motCle : c.actif} ${p}%, ${c.avenir} ${p}%)`;
    css.WebkitBackgroundClip = "text";
    css.backgroundClip = "text";
    couleur = "transparent";
  }

  css.color = couleur;
  if (style.contour > 0) {
    css.WebkitTextStroke = `${style.contour}px ${c.contour ?? "#000"}`;
    css.paintOrder = "stroke fill";
  }
  if (style.ombre && !css.textShadow) css.textShadow = style.ombre;
  if (tf) css.transform = tf.trim();
  // data-el : le mot devient cliquable dans l'aperçu de l'éditeur (puce [Mot « … »] dans le chat)
  return (
    <span data-el={`mot:${m.idx}`} style={{ ...css, pointerEvents: "auto" }}>
      {texte}
    </span>
  );
};

const taillePx = (s: StyleSousTitres) => s.taille;
