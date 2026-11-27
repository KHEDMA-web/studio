import React, { useMemo } from "react";
import { AbsoluteFill, Img, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Audio } from "@remotion/media";
import type { Mood, Template } from "../../schema";
import { Piste, clamp, stepR, vis, type Ressort } from "../../springs";
import { chargerPolices } from "../../fonts";

chargerPolices();

// Géométrie du téléphone (un écran de 390 × 844 points, comme un iPhone récent)
const W0 = 600, K = W0 / 430, FW = 5 * K, BZ = 14 * K, R = 66 * K;
const KS = (W0 - 2 * FW - 2 * BZ) / 390, H0 = 844 * KS + 2 * FW + 2 * BZ;

export type KeynoteProps = { template: Template; mood: Mood };

// « *mot* » devient l'accent en italique doré
function TexteAccent({ texte, accent, accentStyle }: { texte: string; accent: string; accentStyle?: React.CSSProperties }) {
  return (
    <>
      {texte.split("\n").map((ligne, i) => (
        <React.Fragment key={i}>
          {i > 0 && <br />}
          {ligne.split(/(\*[^*]+\*)/).map((part, j) =>
            part.startsWith("*") ? (
              <em key={j} style={{ fontFamily: "Cormorant", fontStyle: "italic", fontWeight: 500, fontSize: "1.12em", letterSpacing: 0, color: accent, display: "inline-block", ...accentStyle }}>
                {part.slice(1, -1)}
              </em>
            ) : (
              <React.Fragment key={j}>{part}</React.Fragment>
            ),
          )}
        </React.Fragment>
      ))}
    </>
  );
}

function Icones() {
  return (
    <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
      <span style={{ display: "flex", gap: 2, alignItems: "flex-end", height: 11 }}>
        {[35, 55, 78, 100].map((h) => <b key={h} style={{ width: 3, height: `${h}%`, background: "#fff", borderRadius: 1, display: "block" }} />)}
      </span>
      <span style={{ width: 25, height: 12, border: "1.5px solid rgba(255,255,255,.6)", borderRadius: 4, padding: 1.5, display: "block" }}>
        <i style={{ display: "block", height: "100%", width: "80%", background: "#fff", borderRadius: 2 }} />
      </span>
    </span>
  );
}

// Coque du téléphone : cadre métal, verre noir, écran aux coins arrondis
function Coque({ transform, children }: { transform: string; children: React.ReactNode }) {
  const btn = (s: React.CSSProperties) => <div style={{ position: "absolute", background: "linear-gradient(90deg,#77736d,#d2cec8)", borderRadius: 3, ...s }} />;
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: W0, height: H0, transform, transformOrigin: "50% 50%" }}>
      {btn({ left: -3 * K, top: 170 * K, width: 4 * K, height: 58 * K })}
      {btn({ left: -3 * K, top: 242 * K, width: 4 * K, height: 58 * K })}
      {btn({ right: -3 * K, top: 210 * K, width: 4 * K, height: 92 * K })}
      <div style={{ position: "absolute", inset: 0, borderRadius: R, background: "linear-gradient(135deg,#dedbd6 0%,#94908a 22%,#ece9e4 48%,#83807a 74%,#cdc9c3 100%)", boxShadow: "0 40px 80px rgba(60,40,20,.20)" }} />
      <div style={{ position: "absolute", inset: FW, borderRadius: R - FW, background: "#050505" }}>
        <div style={{ position: "absolute", inset: BZ, borderRadius: R - FW - BZ, overflow: "hidden", background: "#120d0a" }}>
          <div style={{ position: "absolute", left: 0, top: 0, width: 390, height: 844, transform: `scale(${KS})`, transformOrigin: "0 0" }}>
            {children}
            <div style={{ position: "absolute", left: 133, top: 11, width: 124, height: 36, background: "#000", borderRadius: 999 }} />
            <div style={{ position: "absolute", left: 128, bottom: 8, width: 134, height: 5, borderRadius: 9, background: "rgba(255,255,255,.85)" }} />
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(115deg,rgba(255,255,255,.10) 0%,rgba(255,255,255,0) 38%)" }} />
          </div>
        </div>
      </div>
    </div>
  );
}

const phoneTf = (x: number, y: number, s: number, r: number) => `translate(${x - W0 / 2}px,${y - H0 / 2}px) rotate(${r}deg) scale(${s})`;
function ecranVersMonde(x: number, y: number, s: number, r: number, lx: number, ly: number) {
  const ux = -W0 / 2 + FW + BZ + lx * KS, uy = -H0 / 2 + FW + BZ + ly * KS, a = (r * Math.PI) / 180;
  return [x + s * (ux * Math.cos(a) - uy * Math.sin(a)), y + s * (ux * Math.sin(a) + uy * Math.cos(a))];
}

// Toutes les pistes animées, construites une fois à partir du template
function usePistes(tp: Template) {
  return useMemo(() => {
    const R = (n?: string): Ressort => tp.ressorts[n ?? "disposition"] ?? { w: 7, z: 0.86 };
    const p = tp.pistes;
    const camX = new Piste(p.cameraDepart.x), camY = new Piste(p.cameraDepart.y), camZ = new Piste(Math.log(p.cameraDepart.zoom));
    for (const c of p.camera) {
      if (c.x != null) camX.to(c.t, c.x, R(c.ressort));
      if (c.y != null) camY.to(c.t, c.y, R(c.ressort));
      if (c.zoom != null) camZ.to(c.t, Math.log(c.zoom), R(c.ressort));
    }
    const px = new Piste(540), py = new Piste(1080), ps = new Piste(1), pr = new Piste(0);
    const tx = new Piste(1700), ty = new Piste(1060), ts = new Piste(0.92), tr = new Piste(8);
    for (const d of p.disposition) {
      const L = R(d.ressort);
      if (d.mode === "deux") { px.to(d.t, 318, L); py.to(d.t, 1080, L); ps.to(d.t, 0.74, L); pr.to(d.t, -4, L); tx.to(d.t, 742, L); ty.to(d.t, 1050, L); ts.to(d.t, 0.92, L); tr.to(d.t, 3, L); }
      else { px.to(d.t, 540, L); py.to(d.t, d.y ?? 1080, L); ps.to(d.t, d.echelle ?? 1, L); pr.to(d.t, 0, L); tx.to(d.t, 1750, L); tr.to(d.t, 9, L); }
    }
    const scroll = new Piste(0);
    for (const k of p.ecranPatron.defilement) scroll.to(k.t, k.y, R(k.ressort));
    const morph = new Piste(0).to(p.morph.t, 1, R("morph")).to(p.morph.fin, 2, R("morph-sortie"));
    return { camX, camY, camZ, px, py, ps, pr, tx, ty, ts, tr, scroll, morph };
  }, [tp]);
}

export const Keynote: React.FC<KeynoteProps> = ({ template: tp, mood }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const P = usePistes(tp);
  const C = mood.couleurs;
  const dir = tp.medias.dossier;
  const src = (f: string) => staticFile(`${dir}/${f}`);
  const pg = tp.pistes, ep = pg.ecranPatron, page = tp.medias.page;
  const { t: tImpact, respiration } = pg.grandMoment;

  // fond vivant + lumière au grand moment
  const hit = t >= tImpact ? Math.exp(-(t - tImpact) * 1.6) : 0;
  const bgx = 50 + 6 * Math.sin((t * 2 * Math.PI) / 9.1), bgy = 55 + 4 * Math.sin((t * 2 * Math.PI) / 6.7);

  // caméra
  const z = Math.exp(P.camZ.at(t)), cX = P.camX.at(t), cY = P.camY.at(t);

  // téléphones (flottement d'ambiance, qui se tait pendant la respiration)
  const calm = 1 - clamp((t - respiration) / 0.3) * (1 - clamp((t - tImpact) / 0.3));
  const fl = 6 * Math.sin((t * 2 * Math.PI) / 3.4) * calm, fr = 0.35 * Math.sin((t * 2 * Math.PI) / 5.3) * calm;
  const PX = P.px.at(t), PY = P.py.at(t) + fl, PS = P.ps.at(t), PR = P.pr.at(t) + fr;
  const TX = P.tx.at(t), TY = P.ty.at(t) - fl * 0.7, TS = P.ts.at(t), TR = P.tr.at(t) - fr;
  const sc = P.scroll.at(t);

  // état de la page du patron
  let etat = ep.etats[0];
  for (const e of ep.etats) if (t >= e.t) etat = e;
  const box = page.case, cb = page.boutonCommenter, ta = page.zoneTexte;
  const cp = t >= ep.coche.t ? stepR(t - ep.coche.t, { w: 26, z: 0.62 }) : 0;
  const montrerSaisie = t >= ep.commentaire.t + 0.25 && t < ep.commentaire.finSaisie + 0.25;
  const nSaisie = Math.floor(ep.commentaire.texte.length * clamp((t - (ep.commentaire.t + 0.35)) / (ep.commentaire.finSaisie - ep.commentaire.t - 0.35)));
  const ondes = [{ t: ep.coche.t, x: box.x + box.w / 2, y: box.y + box.h / 2 }, { t: ep.commentaire.t, x: cb.x + cb.w / 2, y: cb.y + cb.h / 2 }];

  // écran de l'équipe
  const te = pg.telephoneEquipe;
  const adm = vis(t, te.adminDebut, te.adminFin, 0.2);
  const lockOpacity = 1 - adm.e * (t < te.adminFin ? 1 : 0);

  // la case cochée devient la notification
  const m = P.morph.at(t);
  let morph: React.CSSProperties | null = null, ncard: React.CSSProperties = {};
  if (t >= pg.morph.t && m < 1.98) {
    const a = ecranVersMonde(PX, PY, PS, PR, box.x, box.y - sc), aw = box.w * KS * PS, ah = box.h * KS * PS;
    const b = ecranVersMonde(TX, TY, TS, TR, 12, 232), bw = 366 * KS * TS, bh = 74 * KS * TS;
    const k = clamp(m), lx = a[0] + (b[0] - a[0]) * k, ly = a[1] + (b[1] - a[1]) * k - Math.sin(Math.PI * clamp(m)) * 160;
    const w = aw + (bw - aw) * k, h = ah + (bh - ah) * k, rot = TR * k + PR * (1 - k);
    const r1 = 6 * KS * PS + (20 * KS * TS - 6 * KS * PS) * k;
    morph = { position: "absolute", left: 0, top: 0, transformOrigin: "0 0", overflow: "hidden", transform: `translate(${lx}px,${ly}px) rotate(${rot}deg)`, width: w, height: h, borderRadius: r1,
      background: k < 0.6 ? "#d4a24c" : "rgba(252,248,242,.93)", boxShadow: `0 ${10 * k}px ${30 * k}px rgba(40,20,0,${0.25 * k})`, opacity: m > 1 ? clamp(2 - m) : 1 };
    const nv = clamp((k - 0.7) / 0.25);
    ncard = { opacity: nv, filter: `blur(${(1 - nv) * 8}px)`, transform: `scale(${KS * TS})`, transformOrigin: "0 0", width: 366, height: 74 };
  }

  const ombre = (x: number, y: number, s: number) => (
    <div style={{ position: "absolute", left: x - W0 * 0.42 * s, top: y + (H0 / 2) * s - 30 * s, width: W0 * 0.84 * s, height: W0 * 0.13 * s, borderRadius: "50%", background: `radial-gradient(closest-side,${C.ombre},rgba(70,45,20,0))`, filter: "blur(12px)" }} />
  );

  return (
    <AbsoluteFill style={{ background: C.fondMilieu, fontFamily: "Inter", color: C.encre, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 72% 48% at ${bgx}% ${bgy}%,${C.fondCentre} 0%,${C.fondMilieu} 55%,${C.fondBord} 100%)` }} />
      <div style={{ position: "absolute", width: 1400, height: 1400, borderRadius: "50%", left: 540 + (720 - cX) * z - 700, top: 960 + (1050 - cY) * z - 700, background: `radial-gradient(closest-side,${C.halo},rgba(240,190,100,0))`, opacity: 0.15 + 0.85 * hit }} />

      {/* le monde (téléphones), filmé par la caméra */}
      <div style={{ position: "absolute", left: 0, top: 0, width: 1080, height: 1920, transformOrigin: "0 0", transform: `translate(540px,960px) scale(${z}) translate(${-cX}px,${-cY}px)` }}>
        {ombre(PX, PY, PS)}
        <Coque transform={phoneTf(PX, PY, PS, PR)}>
          {ep.etats.map((e) => (
            <Img key={e.id} src={src(tp.medias.ecrans[e.image])} style={{ position: "absolute", left: 0, top: 0, width: 390, transform: `translateY(${-sc}px)`, opacity: e.id === etat.id ? 1 : 0 }} />
          ))}
          <div style={{ position: "absolute", left: 0, top: 0, width: 390, transform: `translateY(${-sc}px)` }}>
            <div style={{ position: "absolute", left: box.x + 2, top: box.y + 2, width: box.w - 4, height: box.h - 4, borderRadius: 6, background: "#d4a24c", display: "grid", placeItems: "center",
              transform: `scale(${t >= ep.coche.t && t < ep.commentaire.t ? 0.4 + 0.6 * cp : 0})`, opacity: t >= ep.coche.t && t < ep.coche.t + 0.5 ? 1 : 0 }}>
              <svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 8.5l3.2 3L13 4.5" stroke="#1a120c" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </div>
            {montrerSaisie && (
              <div style={{ position: "absolute", left: ta.x + 6, top: ta.y + 6, width: ta.w - 12, height: ta.h - 12, background: "#160f0b", borderRadius: 8, color: "#f3e9dc", fontSize: 14, padding: "6px 7px" }}>
                {ep.commentaire.texte.slice(0, nSaisie)}
                <span style={{ display: "inline-block", width: 2, height: 17, background: "#d4a24c", verticalAlign: -3, marginLeft: 1, opacity: Math.floor(t * 2.4) % 2 ? 0.2 : 1 }} />
              </div>
            )}
            {ep.surlignes.map((s, i) => {
              const b = page.badges[s.badge]; const e = stepR(t - s.t, { w: 18, z: 0.75 }), out = clamp((t - ep.finSurlignes) / 0.2);
              return <div key={i} style={{ position: "absolute", left: b.x - 5, top: b.y - 5, width: b.w + 10, height: b.h + 10, border: "2.5px solid #ffc24a", borderRadius: 9,
                opacity: Math.min(1, e * 2) * (1 - out), transform: `scale(${1.6 - 0.6 * e})`, boxShadow: `0 0 ${14 * e}px rgba(255,194,74,.7)` }} />;
            })}
          </div>
          {ep.etats.map((e) => <Img key={e.id + "b"} src={src(tp.medias.ecrans[e.barre])} style={{ position: "absolute", left: 0, bottom: 0, width: 390, opacity: e.id === etat.id ? 1 : 0 }} />)}
          <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 54, display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 32px 0 44px", color: "#fff", fontWeight: 600, fontSize: 16, background: "linear-gradient(#120d0a 70%,rgba(18,13,10,0))" }}>
            <span>21:30</span><Icones />
          </div>
          {ondes.map((o, i) => {
            if (t < o.t || t >= o.t + 0.45) return null;
            const rip = (t - o.t) / 0.45;
            return <div key={i} style={{ position: "absolute", left: o.x, top: o.y - sc, width: 46, height: 46, margin: "-23px 0 0 -23px", borderRadius: "50%", border: "3px solid #ffc24a", opacity: 1 - rip, transform: `scale(${1 + 2.6 * (1 - Math.pow(1 - rip, 3))})` }} />;
          })}
        </Coque>

        {ombre(TX, TY, TS)}
        <Coque transform={phoneTf(TX, TY, TS, TR)}>
          <div style={{ position: "absolute", inset: 0, opacity: lockOpacity, background: "radial-gradient(circle at 30% 22%,#f6d79a 0%,rgba(246,215,154,0) 45%),linear-gradient(160deg,#c99a4c 0%,#8a5a26 55%,#3b2412 100%)" }}>
            <div style={{ position: "absolute", left: 0, right: 0, top: 92, textAlign: "center", color: "rgba(255,255,255,.85)", fontWeight: 600, fontSize: 19 }}>vendredi 21 novembre</div>
            <div style={{ position: "absolute", left: 0, right: 0, top: 116, textAlign: "center", color: "#fff", fontWeight: 800, fontSize: 86, letterSpacing: "-.02em", lineHeight: 1 }}>21:30</div>
          </div>
          <Img src={src(tp.medias.ecrans.admin)} style={{ position: "absolute", left: 0, top: 40, width: 390, opacity: adm.o, filter: `blur(${adm.b}px)` }} />
          <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 54, display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 32px 0 44px", color: "#fff", fontWeight: 600, fontSize: 16, background: adm.e > 0.5 ? "linear-gradient(#120d0a 70%,rgba(18,13,10,0))" : "none" }}>
            <span /><Icones />
          </div>
        </Coque>

        {morph && (
          <div style={morph}>
            <div style={{ position: "absolute", left: 0, top: 0, display: "flex", gap: 11, padding: "12px 14px", alignItems: "flex-start", fontSize: 14, lineHeight: 1.32, color: "#1d1712", ...ncard }}>
              <Img src={src(tp.medias.ecrans.icone)} style={{ width: 38, height: 38, borderRadius: 9 }} />
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, letterSpacing: ".06em", fontWeight: 600, color: "#6b5f52" }}>{te.notification.app}<span>maintenant</span></div>
                <b style={{ fontWeight: 800, fontSize: 15.5 }}>{te.notification.titre}</b><br />{te.notification.texte}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* titres */}
      {pg.titres.map((h) => {
        const v = vis(t, h.debut, h.fin);
        if (v.o < 0.003) return null;
        const av = h.accentDebut != null ? vis(t, h.accentDebut, h.fin) : null;
        return (
          <div key={h.id} style={{ position: "absolute", left: 0, right: 0, top: 170, textAlign: "center", opacity: v.o, filter: `blur(${v.b}px)`, transform: `translateY(${v.dy}px)` }}>
            <div style={{ fontWeight: 600, fontSize: 30, letterSpacing: ".32em", color: C.accent }}>{h.surtitre}</div>
            <div style={{ fontWeight: 800, fontSize: 88, lineHeight: 1.02, letterSpacing: "-.025em", marginTop: 24 }}>
              <TexteAccent texte={h.texte} accent={C.accent} accentStyle={av ? { opacity: av.o, filter: `blur(${av.b}px)`, transform: `translateY(${av.dy}px)` } : undefined} />
            </div>
          </div>
        );
      })}

      {/* pastilles */}
      {pg.pastilles.map((p) => {
        const v = vis(t, p.debut, p.fin);
        if (v.o < 0.003) return null;
        const s = 0.86 + 0.14 * stepR(t - p.debut, { w: 20, z: 0.75 });
        return (
          <div key={p.id} style={{ position: "absolute", left: 540, top: 1640, whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 16, background: C.carte, border: "2px solid rgba(176,129,43,.35)", borderRadius: 999,
            padding: "20px 34px", fontWeight: 800, fontSize: 40, boxShadow: "0 18px 40px rgba(0,0,0,.25)", opacity: v.o, filter: `blur(${v.b}px)`, transform: `translateX(-50%) translateY(${v.dy}px) scale(${s})` }}>
            <span style={{ width: 52, height: 52, borderRadius: "50%", background: C.accent, color: "#fff", display: "grid", placeItems: "center", fontSize: 28 }}>{p.icone}</span>
            {p.texte}
          </div>
        );
      })}

      {/* lien final */}
      {(() => {
        const uv = vis(t, pg.lien.t, null);
        if (uv.o < 0.003) return null;
        const us = 0.85 + 0.15 * stepR(t - pg.lien.t, { w: 18, z: 0.72 });
        return <div style={{ position: "absolute", left: 540, bottom: 110, background: C.encre, color: "#fff", borderRadius: 999, padding: "24px 46px", fontWeight: 600, fontSize: 38, whiteSpace: "nowrap", opacity: uv.o, filter: `blur(${uv.b}px)`, transform: `translateX(-50%) translateY(${uv.dy}px) scale(${us})` }}>{pg.lien.texte}</div>;
      })()}

      <Son template={tp} />
    </AbsoluteFill>
  );
};

// Voix, musique et bruitages, placés à l'image près
const Son: React.FC<{ template: Template }> = ({ template: tp }) => {
  const { fps, durationInFrames } = useVideoConfig();
  const dir = tp.medias.dossier, mu = tp.medias.musique, vo = tp.medias.voix;
  const fMontee = mu.montee * fps, fFin = durationInFrames - 0.6 * fps;
  return (
    <>
      <Audio src={staticFile(`${dir}/${mu.fichier}`)} volume={(f) => {
        const up = clamp((f - fMontee) / (0.3 * fps)), fade = clamp((durationInFrames - f) / (durationInFrames - fFin));
        return (mu.volume + (mu.volumeFin - mu.volume) * up) * fade;
      }} />
      <Sequence from={Math.round(vo.debut * fps)} layout="none" name="Voix off">
        <Audio src={staticFile(`${dir}/${vo.fichier}`)} volume={vo.volume} />
      </Sequence>
      {tp.pistes.bruitages.map((b) => (
        <Sequence key={b.id} from={Math.max(0, Math.round(b.t * fps))} layout="none" name={`Bruitage ${b.son}`}>
          <Audio src={staticFile(`sfx/${b.son}.wav`)} volume={b.volume} />
        </Sequence>
      ))}
    </>
  );
};
