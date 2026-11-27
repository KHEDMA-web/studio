import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { Diapo } from "../schema";
import { Badge, Bouton, Photo, TexteAccent, Grain, accentSurPhoto, ombreCarte, rayonCarte, styleTexte, styleTitre, tailleTitre, useCtx, useEl, useEntree } from "./commun";

// Les sept gabarits de stories et de posts. Ils s'adaptent au format (9:16, 4:5, 1:1) et prennent
// tout leur style dans la charte : couleurs, polices, formes, look des photos, mouvement d'entrée.

const Contenu: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => {
  const { zone, u } = useCtx();
  return (
    <div style={{ position: "absolute", left: zone.cote * u, right: zone.cote * u, top: zone.haut * u, bottom: zone.bas * u, display: "flex", flexDirection: "column", ...style }}>
      {children}
    </div>
  );
};

const Compte: React.FC<{ clair?: boolean }> = ({ clair }) => {
  const { compte, zone, u, charte, format } = useCtx();
  if (!compte) return null;
  const haut = format === "story" ? zone.haut - 70 : zone.haut - 40;
  return (
    <div data-el="global:compte" style={{ position: "absolute", top: Math.max(30, haut) * u, left: zone.cote * u, ...styleTexte(charte, 28 * u), fontWeight: 700, color: clair ? "rgba(255,255,255,0.85)" : charte.couleurs.doux, letterSpacing: "0.04em" }}>
      {compte}
    </div>
  );
};

const Pagination: React.FC<{ clair?: boolean }> = ({ clair }) => {
  const { page, zone, u, charte, format } = useCtx();
  if (!page || page.total < 2) return null;
  const haut = format === "story" ? zone.haut - 70 : zone.haut - 40;
  return (
    <div style={{ position: "absolute", top: Math.max(30, haut) * u, right: zone.cote * u, ...styleTexte(charte, 26 * u), fontWeight: 800, color: clair ? "#fff" : charte.couleurs.texte, opacity: 0.8 }}>
      {page.n}/{page.total}
      {page.n === 1 ? <span style={{ marginLeft: 14 * u }}>Glisse →</span> : null}
    </div>
  );
};

// ---------------------------------------------------------------- 1. couverture

const Couverture: React.FC<{ d: Diapo }> = ({ d }) => {
  const { charte, u, W, H, format } = useCtx();
  const e = useEntree();
  const el = useEl();
  const c = charte.couleurs;
  const photo = Boolean(d.photo);
  const clair = photo;
  return (
    <AbsoluteFill style={{ background: c.fond }}>
      {photo ? (
        <>
          <Photo el={el("photo")["data-el"]} src={d.photo!} largeur={W} hauteur={H} point={d.cadragePhoto} style={{ position: "absolute", inset: 0 }} />
          <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, rgba(0,0,0,0.28) 0%, rgba(0,0,0,0) 22%, rgba(0,0,0,0) 38%, ${c.voile} 72%, ${c.voile} 100%)` }} />
        </>
      ) : null}
      <Compte clair={clair} />
      <Pagination clair={clair} />
      <Contenu style={{ justifyContent: "flex-end", gap: 30 * u }}>
        {d.surtitre ? <Badge el={el("surtitre")["data-el"]} texte={d.surtitre} style={e(0)} /> : null}
        {d.titre ? (
          <h1 {...el("titre")} style={{ ...styleTitre(charte, tailleTitre(format, d.titre, u) * (photo ? 1 : 1.12)), color: clair ? "#ffffff" : c.texte, ...e(1) }}>
            <TexteAccent texte={d.titre} couleurAccent={clair ? accentSurPhoto(c.accent) : undefined} />
          </h1>
        ) : null}
        {d.texte ? <p {...el("texte")} style={{ ...styleTexte(charte, 40 * u), color: clair ? "rgba(255,255,255,0.88)" : c.doux, maxWidth: 860 * u, ...e(2) }}>{d.texte}</p> : null}
        {d.bouton ? <Bouton el={el("bouton")["data-el"]} texte={d.bouton} style={{ marginTop: 10 * u, ...e(3) }} /> : null}
      </Contenu>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 2. citation

const Citation: React.FC<{ d: Diapo }> = ({ d }) => {
  const { charte, u, format } = useCtx();
  const e = useEntree();
  const el = useEl();
  const c = charte.couleurs;
  const pa = charte.polices.accent;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(120% 80% at 20% 10%, ${c.fond} 0%, ${c.fond2} 100%)` }}>
      <Compte />
      <Pagination />
      <Contenu style={{ justifyContent: "center", gap: 36 * u }}>
        <div style={{ fontFamily: `"${pa.famille}"`, fontWeight: pa.graisse, fontStyle: pa.style ?? "normal", fontSize: 300 * u, lineHeight: 0.6, height: 150 * u, color: c.accent, ...e(0) }}>“</div>
        <blockquote {...el("titre")} style={{ ...styleTitre(charte, tailleTitre(format, d.titre, u) * (format === "story" ? 0.8 : 0.95)), textTransform: "none", color: c.texte, margin: 0, ...e(1) }}>
          <TexteAccent texte={d.titre ?? ""} />
        </blockquote>
        <div style={{ display: "flex", alignItems: "center", gap: 24 * u, ...e(2) }}>
          {d.photo ? <Photo el={el("photo")["data-el"]} src={d.photo} largeur={120 * u} hauteur={120 * u} style={{ borderRadius: "50%" }} /> : <div style={{ width: 70 * u, height: 4 * u, background: c.accent }} />}
          <div>
            <div {...el("auteur")} style={{ ...styleTexte(charte, 36 * u), fontWeight: 800, color: c.texte }}>{d.auteur}</div>
            {d.texte ? <div {...el("texte")} style={{ ...styleTexte(charte, 30 * u), color: c.doux }}>{d.texte}</div> : null}
          </div>
        </div>
      </Contenu>
      <Grain />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 3. chiffre clé

const decouperChiffre = (s: string) => {
  const m = /^(\D*?)(\d[\d\s.,]*)(.*)$/.exec(s.trim());
  if (!m) return null;
  const brut = m[2].trim();
  const decimales = /[.,](\d+)$/.exec(brut)?.[1]?.length ?? 0;
  const valeur = Number(brut.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(valeur) ? { avant: m[1], valeur, decimales, apres: m[3], virgule: brut.includes(",") } : null;
};

const Chiffre: React.FC<{ d: Diapo }> = ({ d }) => {
  const { charte, u, format, animee } = useCtx();
  const e = useEntree();
  const el = useEl();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const c = charte.couleurs;
  const parts = decouperChiffre(d.chiffre ?? "");
  let affiche = d.chiffre ?? "";
  if (parts) {
    const k = animee ? interpolate(frame, [0.3 * fps, 1.6 * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) }) : 1;
    const v = (parts.valeur * k).toFixed(parts.decimales);
    affiche = `${parts.avant}${parts.virgule ? v.replace(".", ",") : v}${parts.apres}`;
  }
  const taille = { story: 420, portrait: 280, carre: 240 }[format] * u * (affiche.length > 6 ? 0.72 : 1);
  return (
    <AbsoluteFill style={{ background: c.fond }}>
      <Compte />
      <Pagination />
      <Contenu style={{ justifyContent: "center", gap: 26 * u }}>
        {d.surtitre ? <Badge el={el("surtitre")["data-el"]} texte={d.surtitre} style={e(0)} /> : null}
        <div {...el("chiffre")} style={{ ...styleTitre(charte, taille), color: c.accent, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", ...e(1) }}>{affiche}</div>
        {d.legende ? (
          <div {...el("legende")} style={{ ...styleTitre(charte, tailleTitre(format, d.legende, u) * 0.72), color: c.texte, ...e(2) }}>
            <TexteAccent texte={d.legende} />
          </div>
        ) : null}
        {d.texte ? <p {...el("texte")} style={{ ...styleTexte(charte, 36 * u), color: c.doux, ...e(3) }}>{d.texte}</p> : null}
      </Contenu>
      <Grain />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 4. liste

const Liste: React.FC<{ d: Diapo }> = ({ d }) => {
  const { charte, u, format } = useCtx();
  const e = useEntree();
  const el = useEl();
  const c = charte.couleurs;
  const points = d.points ?? [];
  const tPoint = (format === "story" ? 48 : format === "portrait" ? 46 : 38) * u;
  return (
    <AbsoluteFill style={{ background: c.fond }}>
      <Compte />
      <Pagination />
      <Contenu style={{ justifyContent: "center", gap: (format === "story" ? 56 : 36) * u }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 * u }}>
          {d.surtitre ? <Badge el={el("surtitre")["data-el"]} texte={d.surtitre} style={e(0)} /> : null}
          <h2 {...el("titre")} style={{ ...styleTitre(charte, tailleTitre(format, d.titre, u) * 0.9), color: c.texte, ...e(1) }}>
            <TexteAccent texte={d.titre ?? ""} />
          </h2>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: (format === "story" ? 30 : 20) * u }}>
          {points.map((p, i) => (
            <div key={i} {...el(`point:${i}`)} style={{ display: "flex", alignItems: "center", gap: 28 * u, paddingBottom: (format === "story" ? 28 : 18) * u, borderBottom: i < points.length - 1 ? `${2 * u}px solid ${c.texte}1f` : "none", ...e(2 + i) }}>
              <div style={{ flex: "none", width: tPoint * 1.8, height: tPoint * 1.8, borderRadius: Math.min(charte.forme.rayon, 999) >= 30 ? "50%" : rayonCarte(charte, u) / 2, background: c.accent, color: c.surAccent, display: "flex", alignItems: "center", justifyContent: "center", ...styleTitre(charte, tPoint * 0.95), textShadow: "none" }}>
                {i + 1}
              </div>
              <div style={{ ...styleTexte(charte, tPoint), color: c.texte }}>{p}</div>
            </div>
          ))}
        </div>
      </Contenu>
      <Grain />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 5. événement

const Icone: React.FC<{ type: "lieu" | "heure"; taille: number; couleur: string }> = ({ type, taille, couleur }) => (
  <svg width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke={couleur} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none" }}>
    {type === "lieu" ? (
      <>
        <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
        <circle cx="12" cy="9.5" r="2.5" />
      </>
    ) : (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    )}
  </svg>
);

const Evenement: React.FC<{ d: Diapo }> = ({ d }) => {
  const { charte, u, format, zone, W } = useCtx();
  const e = useEntree();
  const el = useEl();
  const c = charte.couleurs;
  const largeur = W - zone.cote * 2 * u;
  const hPhoto = { story: 860, portrait: 540, carre: 380 }[format] * u;
  const r = rayonCarte(charte, u);
  return (
    <AbsoluteFill style={{ background: c.fond }}>
      <Compte />
      <Pagination />
      <Contenu style={{ justifyContent: "center", gap: (format === "story" ? 44 : 26) * u }}>
        <div style={{ position: "relative", ...e(0) }}>
          {d.photo ? <Photo el={el("photo")["data-el"]} src={d.photo} largeur={largeur} hauteur={hPhoto} point={d.cadragePhoto} style={{ borderRadius: r, ...ombreCarte(charte, u) }} /> : <div style={{ height: hPhoto * 0.4 }} />}
          {d.date ? (
            <div {...el("date")} style={{ position: "absolute", left: 36 * u, bottom: -60 * u, background: c.accent, color: c.surAccent, padding: `${18 * u}px ${30 * u}px`, borderRadius: Math.min(r, 28 * u), textAlign: "center", minWidth: 190 * u, ...(charte.forme.ombreDure ? { border: `${4 * u}px solid ${c.texte}` } : {}), ...e(1) }}>
              <div style={{ ...styleTitre(charte, 118 * u), textShadow: "none" }}>{d.date.jour}</div>
              <div style={{ ...styleTexte(charte, 30 * u), fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase" }}>{d.date.mois}</div>
            </div>
          ) : null}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 * u, marginTop: d.date ? 60 * u : 0 }}>
          {d.surtitre ? <Badge el={el("surtitre")["data-el"]} texte={d.surtitre} style={e(2)} fond="transparent" couleur={c.accent} /> : null}
          <h2 {...el("titre")} style={{ ...styleTitre(charte, tailleTitre(format, d.titre, u) * 0.78), color: c.texte, ...e(2) }}>
            <TexteAccent texte={d.titre ?? ""} />
          </h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: `${12 * u}px ${36 * u}px`, ...e(3) }}>
            {d.lieu ? (
              <div {...el("lieu")} style={{ display: "flex", alignItems: "center", gap: 12 * u, ...styleTexte(charte, 36 * u), color: c.doux }}>
                <Icone type="lieu" taille={38 * u} couleur={c.accent} />
                {d.lieu}
              </div>
            ) : null}
            {d.date?.heure ? (
              <div style={{ display: "flex", alignItems: "center", gap: 12 * u, ...styleTexte(charte, 36 * u), color: c.doux }}>
                <Icone type="heure" taille={38 * u} couleur={c.accent} />
                {d.date.heure}
              </div>
            ) : null}
          </div>
          {d.bouton ? <Bouton el={el("bouton")["data-el"]} texte={d.bouton} style={{ marginTop: 8 * u, ...e(4) }} /> : null}
        </div>
      </Contenu>
      <Grain />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 6. produit / plat / offre

const Produit: React.FC<{ d: Diapo }> = ({ d }) => {
  const { charte, u, format, zone, W } = useCtx();
  const e = useEntree();
  const el = useEl();
  const c = charte.couleurs;
  const largeur = W - zone.cote * 2 * u;
  const hPhoto = { story: 980, portrait: 640, carre: 450 }[format] * u;
  const r = rayonCarte(charte, u);
  return (
    <AbsoluteFill style={{ background: `linear-gradient(180deg, ${c.fond} 0%, ${c.fond2} 100%)` }}>
      <Compte />
      <Pagination />
      <Contenu style={{ justifyContent: "center", gap: (format === "story" ? 46 : 26) * u }}>
        <div style={{ position: "relative", ...e(0) }}>
          {d.photo ? <Photo el={el("photo")["data-el"]} src={d.photo} largeur={largeur} hauteur={hPhoto} point={d.cadragePhoto} style={{ borderRadius: r, ...ombreCarte(charte, u) }} /> : null}
          {d.badge ? <Badge el={el("badge")["data-el"]} texte={d.badge} style={{ position: "absolute", top: 30 * u, left: 30 * u, transform: "rotate(-4deg)", fontSize: 30 * u, ...e(1) }} /> : null}
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 30 * u, ...e(2) }}>
          <h2 {...el("titre")} style={{ ...styleTitre(charte, tailleTitre(format, d.titre, u) * 0.74), color: c.texte }}>
            <TexteAccent texte={d.titre ?? ""} />
          </h2>
          {d.prix ? <div {...el("prix")} style={{ ...styleTitre(charte, 96 * u), color: c.accent, whiteSpace: "nowrap" }}>{d.prix}</div> : null}
        </div>
        {d.texte ? <p {...el("texte")} style={{ ...styleTexte(charte, 36 * u), color: c.doux, marginTop: -8 * u, ...e(3) }}>{d.texte}</p> : null}
      </Contenu>
      <Grain />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- 7. appel à l'action (fin de carrousel, story finale)

const Appel: React.FC<{ d: Diapo }> = ({ d }) => {
  const { charte, u, format, compte } = useCtx();
  const e = useEntree();
  const el = useEl();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const c = charte.couleurs;
  const fond = charte.id === "brut-minimal" ? c.texte : c.accent;
  const encre = charte.id === "brut-minimal" ? c.fond : c.surAccent;
  const pousse = Math.sin((frame / fps) * Math.PI * 1.6) * 10 * u;
  return (
    <AbsoluteFill style={{ background: fond }}>
      <Pagination clair />
      <Contenu style={{ justifyContent: "center", gap: 40 * u }}>
        {d.surtitre ? <Badge el={el("surtitre")["data-el"]} texte={d.surtitre} fond={encre} couleur={fond} style={e(0)} /> : null}
        <h2 {...el("titre")} style={{ ...styleTitre(charte, tailleTitre(format, d.titre, u) * 1.05), color: encre, textShadow: "none", ...e(1) }}>
          <TexteAccent texte={d.titre ?? ""} couleurAccent={encre} />
        </h2>
        {d.texte ? <p {...el("texte")} style={{ ...styleTexte(charte, (format === "story" ? 46 : 40) * u), color: encre, opacity: 0.85, ...e(2) }}>{d.texte}</p> : null}
        {d.bouton ? <Bouton el={el("bouton")["data-el"]} texte={d.bouton} inverse style={{ ...e(3), transform: `${e(3).transform ?? ""} translateX(${pousse}px)` }} /> : null}
        {compte ? <div data-el="global:compte" style={{ ...styleTexte(charte, 44 * u), fontWeight: 800, color: encre, marginTop: 20 * u, ...e(4) }}>{compte}</div> : null}
      </Contenu>
      <Grain />
    </AbsoluteFill>
  );
};

export const GABARIT_COMPOSANTS: Record<Diapo["gabarit"], React.FC<{ d: Diapo }>> = {
  couverture: Couverture,
  citation: Citation,
  chiffre: Chiffre,
  liste: Liste,
  evenement: Evenement,
  produit: Produit,
  appel: Appel,
};

export const NOMS_GABARITS: Record<Diapo["gabarit"], string> = {
  couverture: "Couverture (photo + titre)",
  citation: "Citation / avis client",
  chiffre: "Chiffre clé",
  liste: "Liste (3 à 5 points)",
  evenement: "Événement (date, lieu)",
  produit: "Produit / plat / offre",
  appel: "Appel à l'action",
};
