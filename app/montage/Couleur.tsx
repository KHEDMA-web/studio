"use client";
import { useCallback, useEffect, useId, useRef, useState, type PointerEvent as PE } from "react";
import LOOKS from "../../engine/etalonnage/looks.json";
import { COULEURS, fonctionCourbe, gradeNeutre, type Point, type Roue as RoueT } from "../../engine/etalonnage/grade";
import { placerClips, type ClipPlace } from "../../engine/montage/calcul";
import type { Etalonnage, Grade, ProjetMontage, ReglagesCouleur } from "../../engine/schema";
import { temps } from "../../lib/elements-montage";
import type { Modifier } from "./Timeline";
import { round } from "./operations";
import { useVignettes } from "./medias";

// L'espace Couleur : l'étalonnage comme dans un vrai logiciel.
// - roues Ombres / Tons moyens / Hautes lumières (couleur + luminance) ;
// - courbes (générale, rouge, vert, bleu) ;
// - réglages par famille de couleurs (teinte, saturation, luminance : « les oranges », « les bleus »…) ;
// - base (exposition, contraste…) et look (LUT) ;
// - histogramme, forme d'onde, parade RVB et vectorscope de l'image affichée ;
// - avant / après, et tout ça pour le film entier ou pour un plan, avec copier / coller.

export type CibleCouleur = "film" | number;

const CATEGORIES_LOOKS = [...new Set(LOOKS.map((l) => l.categorie))];
const ROUE_NEUTRE: RoueT = { x: 0, y: 0, l: 0 };
const COURBE_NEUTRE: Point[] = [[0, 0], [1, 1]];
const PRESSE_PAPIERS = "studio-etalonnage-copie";

// ------------------------------------------------------------------ petits outils

function Glissiere({ nom, valeur, defaut, min, max, pas = 0.01, surChange }: { nom: string; valeur?: number | null; defaut: number; min: number; max: number; pas?: number; surChange: (v: number) => void }) {
  const id = useId();
  const v = valeur ?? defaut;
  return (
    <div className="glissiere">
      <label htmlFor={id} onDoubleClick={() => surChange(defaut)} title="Double-clic : valeur d'origine">{nom}</label>
      <input id={id} type="range" min={min} max={max} step={pas} value={Math.min(max, Math.max(min, v))} onChange={(e) => surChange(Number(e.target.value))} onDoubleClick={() => surChange(defaut)} />
      <span className="valeur">{(v >= 0 && min < 0 ? "+" : "") + v.toFixed(2).replace(".", ",")}</span>
    </div>
  );
}

/** Roue de couleur : on tire le point vers une couleur (Maj : plus fin), le curseur dessous règle la luminance. */
function Roue({ nom, aide, valeur, surChange }: { nom: string; aide: string; valeur?: RoueT; surChange: (r: RoueT) => void }) {
  const v = valeur ?? ROUE_NEUTRE;
  const disque = useRef<HTMLDivElement>(null);
  const depart = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const poser = (e: PE<HTMLDivElement>) => {
    const b = disque.current!.getBoundingClientRect();
    const r = b.width / 2;
    let x = (e.clientX - (b.left + r)) / r;
    let y = -(e.clientY - (b.top + r)) / r;
    // Maj : mouvement 4 fois plus fin, à partir de la position de départ
    if (e.shiftKey && depart.current) {
      x = depart.current.x + ((e.clientX - depart.current.px) / r) * 0.25;
      y = depart.current.y - ((e.clientY - depart.current.py) / r) * 0.25;
    }
    const d = Math.hypot(x, y);
    if (d > 1) {
      x /= d;
      y /= d;
    }
    surChange({ ...v, x: round(x), y: round(y) });
  };
  const neutre = !v.x && !v.y && !v.l;
  return (
    <div className="roue">
      <div className="roue-titre">
        <strong title={aide}>{nom}</strong>
        {!neutre && <button className="petit" onClick={() => surChange(ROUE_NEUTRE)} title="Remettre à zéro">↺</button>}
      </div>
      <div
        ref={disque}
        className="roue-disque"
        role="slider"
        tabIndex={0}
        aria-label={`${nom} : couleur`}
        aria-valuetext={`${Math.round(Math.hypot(v.x, v.y) * 100)} %`}
        title={`${aide}. Tire le point vers une couleur (Maj : plus fin), double-clic : neutre. Flèches au clavier.`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          depart.current = { x: v.x, y: v.y, px: e.clientX, py: e.clientY };
          if (!e.shiftKey) poser(e);
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && poser(e)}
        onPointerUp={() => (depart.current = null)}
        onDoubleClick={() => surChange({ ...v, x: 0, y: 0 })}
        onKeyDown={(e) => {
          const pas = e.shiftKey ? 0.01 : 0.04;
          const d = { ArrowLeft: [-pas, 0], ArrowRight: [pas, 0], ArrowUp: [0, pas], ArrowDown: [0, -pas] }[e.key];
          if (!d) return;
          e.preventDefault();
          surChange({ ...v, x: round(Math.max(-1, Math.min(1, v.x + d[0]))), y: round(Math.max(-1, Math.min(1, v.y + d[1]))) });
        }}
      >
        <div className="roue-point" style={{ left: `${50 + v.x * 50}%`, top: `${50 - v.y * 50}%` }} />
      </div>
      <input
        type="range"
        className="roue-luminance"
        min={-1}
        max={1}
        step={0.01}
        value={v.l}
        aria-label={`${nom} : luminance`}
        title="Luminance (double-clic : 0)"
        onChange={(e) => surChange({ ...v, l: Number(e.target.value) })}
        onDoubleClick={() => surChange({ ...v, l: 0 })}
      />
      <span className="roue-valeur">{v.l >= 0 ? "+" : ""}{v.l.toFixed(2).replace(".", ",")}</span>
    </div>
  );
}

/** Éditeur de courbe : clic = nouveau point, glisser = déplacer, double-clic sur un point = le retirer. */
function Courbe({ points, couleur, surChange }: { points?: Point[]; couleur: string; surChange: (p: Point[]) => void }) {
  const p = points && points.length >= 2 ? points : COURBE_NEUTRE;
  const svg = useRef<SVGSVGElement>(null);
  const tenu = useRef<number | null>(null);
  // points à jour pendant un geste : la souris va plus vite que l'affichage, on ne travaille pas sur une copie périmée
  const actuels = useRef(p);
  if (tenu.current === null) actuels.current = p;
  const poser = (n: Point[]) => {
    actuels.current = n;
    surChange(n);
  };
  const f = fonctionCourbe(p);
  const chemin = Array.from({ length: 65 }, (_, k) => {
    const x = k / 64;
    const y = f ? Math.min(1, Math.max(0, f(x))) : x;
    return `${k ? "L" : "M"}${(x * 100).toFixed(2)},${(100 - y * 100).toFixed(2)}`;
  }).join(" ");
  const coords = (e: { clientX: number; clientY: number }) => {
    const b = svg.current!.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), Math.min(1, Math.max(0, 1 - (e.clientY - b.top) / b.height))] as Point;
  };
  const deplacer = (i: number, [x, y]: Point) => {
    const p = actuels.current;
    const n = [...p];
    const fixe = i === 0 || i === p.length - 1; // les deux bouts restent au bord
    const xmin = i > 0 ? p[i - 1][0] + 0.01 : 0;
    const xmax = i < p.length - 1 ? p[i + 1][0] - 0.01 : 1;
    n[i] = [fixe ? p[i][0] : round(Math.min(xmax, Math.max(xmin, x))), round(y)];
    poser(n);
  };
  return (
    <svg
      ref={svg}
      className="courbe"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      role="img"
      aria-label="Courbe de tonalité"
      onPointerDown={(e) => {
        const [x, y] = coords(e);
        // un point proche ? on le prend ; sinon on en crée un sur la courbe
        let i = p.findIndex(([px, py]) => Math.abs(px - x) < 0.04 && Math.abs(py - y) < 0.08);
        if (i < 0) {
          const n = [...p, [round(x), round(f ? f(x) : x)] as Point].sort((a, b) => a[0] - b[0]);
          i = n.findIndex((q) => q[0] === round(x));
          poser(n);
        }
        tenu.current = i;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (tenu.current === null || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        deplacer(tenu.current, coords(e));
      }}
      onPointerUp={() => (tenu.current = null)}
      onDoubleClick={(e) => {
        const [x, y] = coords(e);
        const i = p.findIndex(([px, py]) => Math.abs(px - x) < 0.04 && Math.abs(py - y) < 0.08);
        if (i > 0 && i < p.length - 1) poser(p.filter((_, k) => k !== i));
      }}
    >
      {[25, 50, 75].map((g) => (
        <g key={g}>
          <line x1={g} y1={0} x2={g} y2={100} className="courbe-grille" />
          <line x1={0} y1={g} x2={100} y2={g} className="courbe-grille" />
        </g>
      ))}
      <line x1={0} y1={100} x2={100} y2={0} className="courbe-diagonale" />
      <path d={chemin} fill="none" stroke={couleur} strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
      {p.map(([x, y], i) => (
        <circle key={i} cx={x * 100} cy={100 - y * 100} r={2.2} fill="#111" stroke={couleur} strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

// ------------------------------------------------------------------ scopes

type TypeScope = "histogramme" | "onde" | "parade" | "vecteur";

/** Lit l'image affichée par l'aperçu et dessine l'instrument choisi. */
function Scope() {
  const [type, setType] = useState<TypeScope>("onde");
  const toile = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const lecture = document.createElement("canvas");
    const ctxL = lecture.getContext("2d", { willReadFrequently: true })!;
    let vivant = true;
    const tour = () => {
      if (!vivant) return;
      const sortie = toile.current;
      const source = [...document.querySelectorAll<HTMLCanvasElement>(".apercu-montage canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      if (sortie && source && source.width > 0) {
        const L = 180;
        const H = Math.max(1, Math.round((L * source.height) / source.width));
        lecture.width = L;
        lecture.height = H;
        try {
          ctxL.drawImage(source, 0, 0, L, H);
          dessiner(type, ctxL.getImageData(0, 0, L, H), sortie);
        } catch {
          /* image pas encore prête */
        }
      }
      setTimeout(() => requestAnimationFrame(tour), 220);
    };
    tour();
    return () => {
      vivant = false;
    };
  }, [type]);
  return (
    <div className="scope">
      <div className="scope-choix" role="tablist" aria-label="Instrument de mesure">
        {([["onde", "Onde"], ["parade", "Parade"], ["vecteur", "Vecteur"], ["histogramme", "Histo"]] as const).map(([id, nom]) => (
          <button key={id} role="tab" aria-selected={type === id} className={`petit${type === id ? " actif" : ""}`} onClick={() => setType(id)}>{nom}</button>
        ))}
      </div>
      <canvas ref={toile} width={300} height={170} aria-label={`Instrument : ${type}`} />
    </div>
  );
}

const dessiner = (type: TypeScope, img: ImageData, c: HTMLCanvasElement) => {
  const ctx = c.getContext("2d")!;
  const W = c.width;
  const H = c.height;
  ctx.fillStyle = "#0b0b0d";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#26262c";
  ctx.lineWidth = 1;
  const d = img.data;
  const n = img.width * img.height;
  if (type === "histogramme") {
    const bins = [new Float32Array(256), new Float32Array(256), new Float32Array(256)];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) bins[k][d[i * 4 + k]]++;
    const max = Math.max(1, ...bins.flatMap((b) => Array.from(b).slice(2, 254)));
    ["rgba(255,80,80,0.75)", "rgba(80,220,110,0.75)", "rgba(90,140,255,0.75)"].forEach((coul, k) => {
      ctx.strokeStyle = coul;
      ctx.beginPath();
      for (let x = 0; x < 256; x++) ctx.lineTo((x / 255) * W, H - Math.min(1, bins[k][x] / max) * (H - 6));
      ctx.stroke();
    });
    return;
  }
  if (type === "vecteur") {
    const cx = W / 2;
    const cy = H / 2;
    const R = H / 2 - 6;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();
    // ligne des carnations (environ 123° sur un vectorscope)
    ctx.strokeStyle = "rgba(255,207,63,0.35)";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos((-123 * Math.PI) / 180) * R, cy + Math.sin((-123 * Math.PI) / 180) * R);
    ctx.stroke();
    const p = ctx.getImageData(0, 0, W, H);
    for (let i = 0; i < n; i++) {
      const r = d[i * 4] / 255;
      const g = d[i * 4 + 1] / 255;
      const b = d[i * 4 + 2] / 255;
      const cb = -0.1146 * r - 0.3854 * g + 0.5 * b;
      const cr = 0.5 * r - 0.4542 * g - 0.0458 * b;
      const x = Math.round(cx + cb * R * 1.8);
      const y = Math.round(cy - cr * R * 1.8);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const o = (y * W + x) * 4;
      p.data[o] = Math.min(255, p.data[o] + 40 * r + 10);
      p.data[o + 1] = Math.min(255, p.data[o + 1] + 40 * g + 10);
      p.data[o + 2] = Math.min(255, p.data[o + 2] + 40 * b + 10);
    }
    ctx.putImageData(p, 0, 0);
    return;
  }
  // forme d'onde (luminance) ou parade (R, V, B côte à côte)
  for (const g of [0.25, 0.5, 0.75]) {
    ctx.beginPath();
    ctx.moveTo(0, H - g * H);
    ctx.lineTo(W, H - g * H);
    ctx.stroke();
  }
  const p = ctx.getImageData(0, 0, W, H);
  const canaux = type === "parade" ? [0, 1, 2] : [-1];
  const largeur = W / canaux.length;
  canaux.forEach((k, j) => {
    for (let i = 0; i < n; i++) {
      const px = i % img.width;
      const v = k < 0 ? (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255 : d[i * 4 + k] / 255;
      const x = Math.floor(j * largeur + (px / img.width) * largeur);
      const y = Math.round((1 - v) * (H - 1));
      const o = (y * W + x) * 4;
      if (k < 0 || k === 1) p.data[o + 1] = Math.min(255, p.data[o + 1] + 28);
      if (k < 0 || k === 0) p.data[o] = Math.min(255, p.data[o] + 28);
      if (k < 0 || k === 2) p.data[o + 2] = Math.min(255, p.data[o + 2] + 28);
    }
  });
  ctx.putImageData(p, 0, 0);
};

// ------------------------------------------------------------------ vignette d'un plan

function VignettePlan({ c, choisi, etalonne, surClic }: { c: ClipPlace; choisi: boolean; etalonne: boolean; surClic: () => void }) {
  const instant = (c.entree ?? 0) + Math.min(1, c.duree / 2) * (c.vitesse ?? 1);
  const [img] = useVignettes(c.source, c.type, [instant]);
  return (
    <button className={`plan-couleur${choisi ? " actif" : ""}`} onClick={surClic} title={`Plan ${c.index + 1} : ${c.source.split("/").pop()}`} aria-pressed={choisi}>
      <span className="plan-image" style={{ backgroundImage: img ? `url("${img}")` : undefined }} />
      <span className="plan-nom">{c.index + 1}{etalonne ? " ●" : ""} · {temps(c.debut)}</span>
    </button>
  );
}

// ------------------------------------------------------------------ l'espace

type Onglet = "courbes" | "couleurs" | "base" | "look";

export function EspaceCouleur({ projet, modifier, t, enLecture, basculerLecture, allerA, cible, setCible, avant, setAvant }: {
  projet: ProjetMontage;
  modifier: Modifier;
  t: number;
  enLecture: boolean;
  basculerLecture: () => void;
  allerA: (s: number) => void;
  cible: CibleCouleur;
  setCible: (c: CibleCouleur) => void;
  avant: boolean;
  setAvant: (v: boolean) => void;
}) {
  const [onglet, setOnglet] = useState<Onglet>("courbes");
  const [canal, setCanal] = useState<"y" | "r" | "g" | "b">("y");
  const [copie, setCopie] = useState<Grade | null>(null);
  useEffect(() => {
    try {
      setCopie(JSON.parse(localStorage.getItem(PRESSE_PAPIERS) ?? "null"));
    } catch {
      /* rien de copié */
    }
  }, []);
  const places = placerClips(projet.clips);
  const clip = typeof cible === "number" ? projet.clips[cible] : null;
  const grade: Grade = (clip ? clip.grade : projet.etalonnage?.grade) ?? {};
  const et: Etalonnage = projet.etalonnage ?? { look: null, intensite: 1 };
  const nomCible = clip ? `Plan ${(cible as number) + 1}` : "Tout le film";

  // un plan choisi qui n'existe plus (supprimé) : retour au film
  useEffect(() => {
    if (typeof cible === "number" && !projet.clips[cible]) setCible("film");
  }, [cible, projet.clips, setCible]);

  /** Modifie l'étalonnage de la cible. `cle` regroupe un geste continu en une seule étape d'annulation. */
  const majGrade = useCallback((fn: (g: Grade) => Grade, cle: string) => {
    modifier((p) => {
      if (typeof cible === "number") {
        return { ...p, clips: p.clips.map((c, i) => (i === cible ? { ...c, grade: ouRien(nettoyer(fn(c.grade ?? {}))) } : c)) };
      }
      const e = p.etalonnage ?? { look: null, intensite: 1 };
      return { ...p, etalonnage: { ...e, grade: ouRien(nettoyer(fn(e.grade ?? {}))) } };
    }, `couleur-${cible}-${cle}`);
  }, [cible, modifier]);
  const majEt = (m: Partial<Etalonnage>, cle: string) => modifier((p) => ({ ...p, etalonnage: { ...(p.etalonnage ?? { look: null, intensite: 1 }), ...m } }), `couleur-et-${cle}`);
  const majReg = (m: Partial<ReglagesCouleur>, cle: string) => majEt({ reglages: { ...(et.reglages ?? {}), ...m } }, cle);
  const majCorr = (m: Record<string, number>, cle: string) =>
    typeof cible === "number" && modifier((p) => ({ ...p, clips: p.clips.map((c, i) => (i === cible ? { ...c, correction: { ...(c.correction ?? {}), ...m } } : c)) }), `couleur-corr-${cible}-${cle}`);

  const choisirPlan = (i: CibleCouleur) => {
    setCible(i);
    if (typeof i === "number" && places[i]) allerA(places[i].debut + Math.min(1, places[i].duree / 2));
  };

  const copier = () => {
    setCopie(grade);
    try {
      localStorage.setItem(PRESSE_PAPIERS, JSON.stringify(grade));
    } catch {
      /* pas grave */
    }
  };
  const coller = () => copie && majGrade(() => copie, `coller-${Date.now()}`);
  const versTousLesPlans = () =>
    modifier((p) => ({ ...p, clips: p.clips.map((c) => ({ ...c, grade: gradeNeutre(grade) ? undefined : grade })) }), `couleur-tous-${Date.now()}`);
  const remettre = () => majGrade(() => ({}), `zero-${Date.now()}`);

  const duree = places.length ? places[places.length - 1].fin : 1;
  const couleurCanal = { y: "#e8e8ee", r: "#ff6464", g: "#5bd67c", b: "#6a9bff" }[canal];
  const nomCanal = { y: "Générale", r: "Rouge", g: "Vert", b: "Bleu" };

  return (
    <div className="carte espace-couleur">
      {/* lecture et choix de ce qu'on étalonne */}
      <div className="couleur-barre">
        <button className="principal bouton-lecture" onClick={basculerLecture} aria-label={enLecture ? "Pause" : "Lecture"} title="Lecture / pause (Espace)">{enLecture ? "❚❚" : "▶"}</button>
        <span className="tl-temps">{temps(t)}</span>
        <input type="range" className="couleur-position" min={0} max={duree} step={0.01} value={Math.min(t, duree)} onChange={(e) => allerA(Number(e.target.value))} aria-label="Position dans le film" />
        <button className={avant ? "actif" : ""} aria-pressed={avant} onClick={() => setAvant(!avant)} title="Voir l'image sans aucun étalonnage (raccourci : maintenir B)">{avant ? "Avant (sans étalonnage)" : "Avant / après"}</button>
      </div>
      <div className="plans-couleur" role="listbox" aria-label="Ce que tu étalonnes">
        <button className={`plan-couleur film${cible === "film" ? " actif" : ""}`} onClick={() => choisirPlan("film")} aria-pressed={cible === "film"} title="L'étalonnage s'applique à tout le film, après celui de chaque plan">
          <span className="plan-image film">Film</span>
          <span className="plan-nom">Tout le film{gradeNeutre(projet.etalonnage?.grade) ? "" : " ●"}</span>
        </button>
        {places.map((c) => (
          <VignettePlan key={c.id} c={c} choisi={cible === c.index} etalonne={!gradeNeutre(c.grade) || Boolean(c.correction)} surClic={() => choisirPlan(c.index)} />
        ))}
      </div>

      <div className="couleur-haut">
        <div className="roues">
          <Roue nom="Ombres" aide="Lift : les zones sombres" valeur={grade.lift} surChange={(r) => majGrade((g) => ({ ...g, lift: r }), "lift")} />
          <Roue nom="Tons moyens" aide="Gamma : les tons moyens, la peau" valeur={grade.gamma} surChange={(r) => majGrade((g) => ({ ...g, gamma: r }), "gamma")} />
          <Roue nom="Hautes lumières" aide="Gain : les zones claires, le ciel" valeur={grade.gain} surChange={(r) => majGrade((g) => ({ ...g, gain: r }), "gain")} />
        </div>
        <Scope />
      </div>

      <div className="couleur-actions">
        <strong>{nomCible}</strong>
        <button className="petit" onClick={copier} title="Copier l'étalonnage (roues, courbes, couleurs) de cette cible">Copier</button>
        <button className="petit" disabled={!copie} onClick={coller} title="Coller l'étalonnage copié sur cette cible">Coller</button>
        {clip && <button className="petit" onClick={versTousLesPlans} title="Donner l'étalonnage de ce plan à tous les plans">Appliquer à tous les plans</button>}
        <button className="petit danger" disabled={gradeNeutre(grade)} onClick={remettre}>Remettre à zéro</button>
        <div className="onglets-couleur" role="tablist">
          {([["courbes", "Courbes"], ["couleurs", "Couleurs"], ["base", "Base"], ["look", "Look"]] as const).map(([id, nom]) => (
            <button key={id} role="tab" aria-selected={onglet === id} className={`petit${onglet === id ? " actif" : ""}`} onClick={() => setOnglet(id)}>{nom}</button>
          ))}
        </div>
      </div>

      <div className="couleur-bas">
        {onglet === "courbes" && (
          <div className="courbes">
            <div className="canaux" role="tablist">
              {(["y", "r", "g", "b"] as const).map((k) => (
                <button key={k} role="tab" aria-selected={canal === k} className={`petit canal-${k}${canal === k ? " actif" : ""}`} onClick={() => setCanal(k)}>{nomCanal[k]}</button>
              ))}
              <button className="petit" onClick={() => majGrade((g) => ({ ...g, courbes: { ...(g.courbes ?? {}), [canal]: undefined } }), `courbe-zero-${Date.now()}`)}>↺ Droite</button>
            </div>
            <Courbe points={grade.courbes?.[canal]} couleur={couleurCanal} surChange={(pts) => majGrade((g) => ({ ...g, courbes: { ...(g.courbes ?? {}), [canal]: pts } }), `courbe-${canal}`)} />
            <p className="aide petite">Clique sur la courbe pour poser un point et tire-le. Double-clic sur un point : le retirer. Une courbe en S donne du contraste.</p>
          </div>
        )}

        {onglet === "couleurs" && (
          <div className="couleurs-hsl">
            <Glissiere nom="Saturation générale" valeur={grade.saturation} defaut={1} min={0} max={2} surChange={(v) => majGrade((g) => ({ ...g, saturation: v }), "sat")} />
            <div className="hsl-entete"><span /><span>Teinte</span><span>Saturation</span><span>Luminance</span></div>
            {COULEURS.map((c) => {
              const v = grade.couleurs?.[c.id] ?? {};
              const maj = (m: { teinte?: number; saturation?: number; luminance?: number }, cle: string) =>
                majGrade((g) => ({ ...g, couleurs: { ...(g.couleurs ?? {}), [c.id]: { ...(g.couleurs?.[c.id] ?? {}), ...m } } }), `hsl-${c.id}-${cle}`);
              return (
                <div key={c.id} className="hsl-ligne">
                  <span className="hsl-nom"><i style={{ background: `hsl(${c.h}, 85%, 55%)` }} />{c.nom}</span>
                  <input type="range" min={-1} max={1} step={0.01} value={v.teinte ?? 0} aria-label={`${c.nom} : teinte`} onChange={(e) => maj({ teinte: Number(e.target.value) }, "t")} onDoubleClick={() => maj({ teinte: 0 }, "t")} />
                  <input type="range" min={0} max={2} step={0.01} value={v.saturation ?? 1} aria-label={`${c.nom} : saturation`} onChange={(e) => maj({ saturation: Number(e.target.value) }, "s")} onDoubleClick={() => maj({ saturation: 1 }, "s")} />
                  <input type="range" min={-1} max={1} step={0.01} value={v.luminance ?? 0} aria-label={`${c.nom} : luminance`} onChange={(e) => maj({ luminance: Number(e.target.value) }, "l")} onDoubleClick={() => maj({ luminance: 0 }, "l")} />
                </div>
              );
            })}
            <p className="aide petite">Ex. : baisser la saturation des oranges adoucit la peau ; décaler la teinte des verts vers le jaune réchauffe la végétation. Double-clic : valeur d&apos;origine.</p>
          </div>
        )}

        {onglet === "base" &&
          (clip ? (
            <div className="base-couleur">
              <p className="aide petite">Raccord de ce plan (avant les roues). Pour l&apos;exposition fine de tout le film, choisis « Tout le film ».</p>
              <Glissiere nom="Exposition" valeur={clip.correction?.exposition} defaut={0} min={-2} max={2} surChange={(v) => majCorr({ exposition: v }, "expo")} />
              <Glissiere nom="Contraste" valeur={clip.correction?.contraste} defaut={1} min={0.5} max={1.6} surChange={(v) => majCorr({ contraste: v }, "contraste")} />
              <Glissiere nom="Saturation" valeur={clip.correction?.saturation} defaut={1} min={0} max={2} surChange={(v) => majCorr({ saturation: v }, "sat")} />
              <Glissiere nom="Température" valeur={clip.correction?.temperature} defaut={0} min={-1} max={1} surChange={(v) => majCorr({ temperature: v }, "temp")} />
            </div>
          ) : (
            <div className="base-couleur">
              <Glissiere nom="Exposition" valeur={et.reglages?.exposition} defaut={0} min={-2} max={2} surChange={(v) => majReg({ exposition: v }, "exposition")} />
              <Glissiere nom="Contraste" valeur={et.reglages?.contraste} defaut={1} min={0.5} max={1.6} surChange={(v) => majReg({ contraste: v }, "contraste")} />
              <Glissiere nom="Saturation" valeur={et.reglages?.saturation} defaut={1} min={0} max={2} surChange={(v) => majReg({ saturation: v }, "saturation")} />
              <Glissiere nom="Vibrance" valeur={et.reglages?.vibrance} defaut={0} min={-1} max={1} surChange={(v) => majReg({ vibrance: v }, "vibrance")} />
              <Glissiere nom="Température" valeur={et.reglages?.temperature} defaut={0} min={-1} max={1} surChange={(v) => majReg({ temperature: v }, "temperature")} />
              <Glissiere nom="Teinte" valeur={et.reglages?.teinte} defaut={0} min={-1} max={1} surChange={(v) => majReg({ teinte: v }, "teinte")} />
              <Glissiere nom="Ombres" valeur={et.reglages?.ombres} defaut={0} min={-1} max={1} surChange={(v) => majReg({ ombres: v }, "ombres")} />
              <Glissiere nom="Hautes lum." valeur={et.reglages?.hautesLumieres} defaut={0} min={-1} max={1} surChange={(v) => majReg({ hautesLumieres: v }, "hl")} />
              <Glissiere nom="Noirs" valeur={et.reglages?.noirs} defaut={0} min={-1} max={1} surChange={(v) => majReg({ noirs: v }, "noirs")} />
              <Glissiere nom="Blancs" valeur={et.reglages?.blancs} defaut={0} min={-1} max={1} surChange={(v) => majReg({ blancs: v }, "blancs")} />
            </div>
          ))}

        {onglet === "look" && (
          <div className="look-couleur">
            <p className="aide petite">Le look s&apos;applique à tout le film, après les roues et les courbes.</p>
            <Glissiere nom="Intensité" valeur={et.intensite} defaut={1} min={0} max={1} surChange={(v) => majEt({ intensite: v }, "intensite")} />
            <Glissiere nom="Grain" valeur={et.grain} defaut={0} min={0} max={0.3} surChange={(v) => majEt({ grain: v }, "grain")} />
            <Glissiere nom="Vignette" valeur={et.vignette} defaut={0} min={0} max={1} surChange={(v) => majEt({ vignette: v }, "vignette")} />
            <Glissiere nom="Halo" valeur={et.halo} defaut={0} min={0} max={1} surChange={(v) => majEt({ halo: v }, "halo")} />
            <div className="moteur-choix" style={{ marginTop: 8 }}>
              <button className={et.look === null ? "actif" : ""} onClick={() => majEt({ look: null }, `look-${Date.now()}`)}>Aucun</button>
              {CATEGORIES_LOOKS.map((cat) =>
                LOOKS.filter((l) => l.categorie === cat).map((l) => (
                  <button key={l.id} className={l.id === et.look ? "actif" : ""} onClick={() => majEt({ look: l.id, grain: null, vignette: null, halo: null }, `look-${Date.now()}`)} title={`${cat} — ${l.description}`}>
                    <span className="num">{l.numero}</span> {l.nom}
                  </button>
                )),
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const ouRien = (g: Grade) => (Object.keys(g).length ? g : undefined);

/** Image « avant » : le projet sans aucun étalonnage (ni roues, ni look, ni raccords). */
export const sansEtalonnage = (p: ProjetMontage): ProjetMontage => ({
  ...p,
  etalonnage: undefined,
  clips: p.clips.map((c) => ({ ...c, grade: undefined, correction: undefined })),
});

/** Retire les réglages revenus à zéro : le projet reste lisible et l'image n'est pas recalculée pour rien. */
const nettoyer = (g: Grade): Grade => {
  const n: Grade = {};
  for (const k of ["lift", "gamma", "gain"] as const) if (g[k] && (g[k]!.x || g[k]!.y || g[k]!.l)) n[k] = g[k];
  const courbes = Object.fromEntries(Object.entries(g.courbes ?? {}).filter(([, v]) => v && v.length >= 2 && v.some(([x, y]) => Math.abs(x - y) > 1e-4)));
  if (Object.keys(courbes).length) n.courbes = courbes;
  const couleurs = Object.fromEntries(Object.entries(g.couleurs ?? {}).filter(([, v]) => v && (v.teinte || (v.saturation ?? 1) !== 1 || v.luminance)));
  if (Object.keys(couleurs).length) n.couleurs = couleurs;
  if (g.saturation !== undefined && g.saturation !== 1) n.saturation = g.saturation;
  return n;
};
