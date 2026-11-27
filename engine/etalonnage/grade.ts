import type { Grade } from "../schema";

// L'étalonnage « à la main » : roues (ombres, tons moyens, hautes lumières), courbes, réglages par couleur.
// Tout est cuit en une LUT 3D (33 × 33 × 33) : à l'aperçu comme à l'export, une seule lecture de table
// par pixel, quel que soit le nombre de réglages. Une fonction pure : mêmes réglages → même LUT.

export const TAILLE_LUT = 33;

export type Roue = { x: number; y: number; l: number }; // couleur dans le disque (-1..1) + luminance (-1..1)
export type Point = [number, number];

/** Les 8 familles de couleurs réglables séparément (teinte du centre, en degrés). */
export const COULEURS = [
  { id: "rouge", nom: "Rouges", h: 0 },
  { id: "orange", nom: "Oranges (peau)", h: 30 },
  { id: "jaune", nom: "Jaunes", h: 58 },
  { id: "vert", nom: "Verts", h: 120 },
  { id: "cyan", nom: "Cyans", h: 180 },
  { id: "bleu", nom: "Bleus", h: 225 },
  { id: "violet", nom: "Violets", h: 270 },
  { id: "magenta", nom: "Magentas", h: 315 },
] as const;

const neutreRoue = (r?: Roue) => !r || (Math.abs(r.x) < 1e-4 && Math.abs(r.y) < 1e-4 && Math.abs(r.l) < 1e-4);
const neutreCourbe = (c?: Point[]) => !c || c.length < 2 || c.every(([x, y]) => Math.abs(x - y) < 1e-4);

/** Rien à faire : pas de LUT (l'image n'est pas touchée). */
export const gradeNeutre = (g: Grade | null | undefined) =>
  !g ||
  (neutreRoue(g.lift) && neutreRoue(g.gamma) && neutreRoue(g.gain) &&
    neutreCourbe(g.courbes?.y) && neutreCourbe(g.courbes?.r) && neutreCourbe(g.courbes?.g) && neutreCourbe(g.courbes?.b) &&
    Object.values(g.couleurs ?? {}).every((c) => !c || (!c.teinte && (c.saturation ?? 1) === 1 && !c.luminance)) &&
    (g.saturation ?? 1) === 1);

/** Direction d'une couleur de roue en RVB (somme nulle) : 0° = rouge, 120° = vert, 240° = bleu,
 *  comme sur un vectorscope. */
export const decalageRoue = (r: Roue): [number, number, number] => {
  const s = Math.min(1, Math.hypot(r.x, r.y));
  if (s < 1e-6) return [0, 0, 0];
  const a = Math.atan2(r.y, r.x);
  return [s * Math.cos(a), s * Math.cos(a - (2 * Math.PI) / 3), s * Math.cos(a - (4 * Math.PI) / 3)];
};

/** Courbe lisse et monotone passant par les points (interpolation de Fritsch-Carlson). */
export const fonctionCourbe = (points?: Point[]): ((x: number) => number) | null => {
  if (neutreCourbe(points)) return null;
  const p = [...points!].sort((a, b) => a[0] - b[0]);
  if (p[0][0] > 0) p.unshift([0, 0]);
  if (p[p.length - 1][0] < 1) p.push([1, 1]);
  const n = p.length;
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / Math.max(1e-6, p[i + 1][0] - p[i][0]));
  const m: number[] = [d[0]];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (x: number) => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0;
    while (i < n - 2 && x > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0];
    const t = (x - p[i][0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
};

const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

const versHsl = (r: number, g: number, b: number): [number, number, number] => {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max - min < 1e-6) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return [h, s, l];
};
const depuisHsl = (h: number, s: number, l: number): [number, number, number] => {
  if (s < 1e-6) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    let u = t;
    if (u < 0) u += 1;
    if (u > 1) u -= 1;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  const hh = (((h % 360) + 360) % 360) / 360;
  return [f(hh + 1 / 3), f(hh), f(hh - 1 / 3)];
};

/** La transformation complète d'une couleur (r, v, b dans 0..1). */
export const transformation = (g: Grade) => {
  const roue = (r: Roue | undefined) => {
    const o = r ? decalageRoue(r) : ([0, 0, 0] as const);
    return { o, l: r?.l ?? 0 };
  };
  const L = roue(g.lift);
  const M = roue(g.gamma);
  const H = roue(g.gain);
  // ombres : on relève ou on abaisse le noir ; hautes lumières : on multiplie ; tons moyens : gamma
  const lift = [0, 1, 2].map((c) => 0.25 * L.l + 0.12 * L.o[c]);
  const gain = [0, 1, 2].map((c) => Math.max(0, 1 + 0.6 * H.l + 0.3 * H.o[c]));
  const gamma = [0, 1, 2].map((c) => Math.pow(2, -(1.2 * M.l + 0.45 * M.o[c])));
  const cy = fonctionCourbe(g.courbes?.y);
  const cc = [fonctionCourbe(g.courbes?.r), fonctionCourbe(g.courbes?.g), fonctionCourbe(g.courbes?.b)];
  const bandes = COULEURS.map((c) => ({ h: c.h, r: g.couleurs?.[c.id] })).filter((b) => b.r && (b.r.teinte || (b.r.saturation ?? 1) !== 1 || b.r.luminance));
  const satGlobale = g.saturation ?? 1;

  return (r0: number, g0: number, b0: number): [number, number, number] => {
    let v = [r0, g0, b0];
    // 1. roues
    v = v.map((x, c) => {
      let y = x + lift[c] * (1 - x);
      y *= gain[c];
      y = Math.pow(clamp(y), gamma[c]);
      return y;
    });
    // 2. courbes : générale puis par canal
    if (cy) v = v.map((x) => cy(clamp(x)));
    v = v.map((x, c) => (cc[c] ? cc[c]!(clamp(x)) : x));
    // 3. couleurs : chaque famille de teintes se règle à part (les gris ne bougent pas)
    if (bandes.length || satGlobale !== 1) {
      let [h, s, l] = versHsl(clamp(v[0]), clamp(v[1]), clamp(v[2]));
      let dh = 0;
      let ks = 0;
      let dl = 0;
      let total = 0;
      for (const b of bandes) {
        let e = Math.abs(h - b.h) % 360;
        if (e > 180) e = 360 - e;
        // poids doux sur ± 45° autour du centre de la famille
        const w = e < 45 ? 0.5 + 0.5 * Math.cos((Math.PI * e) / 45) : 0;
        if (!w) continue;
        dh += w * (b.r!.teinte ?? 0);
        ks += w * ((b.r!.saturation ?? 1) - 1);
        dl += w * (b.r!.luminance ?? 0);
        total += w;
      }
      if (total > 0) {
        const n = Math.max(1, total);
        h += (dh / n) * 30;
        s *= 1 + ks / n;
        // la luminance d'une couleur ne touche pas les gris (pondérée par la saturation)
        l += (dl / n) * 0.25 * Math.min(1, s * 2);
      }
      s *= satGlobale;
      v = depuisHsl(h, clamp(s), clamp(l));
    }
    return [clamp(v[0]), clamp(v[1]), clamp(v[2])];
  };
};

/** Table 3D : index (r + v·N + b·N²), 3 valeurs par entrée (ordre des fichiers .cube). */
export const cuireGrade = (g: Grade, n = TAILLE_LUT): Float32Array => {
  const f = transformation(g);
  const t = new Float32Array(n * n * n * 3);
  let k = 0;
  for (let b = 0; b < n; b++)
    for (let v = 0; v < n; v++)
      for (let r = 0; r < n; r++) {
        const o = f(r / (n - 1), v / (n - 1), b / (n - 1));
        t[k++] = o[0];
        t[k++] = o[1];
        t[k++] = o[2];
      }
  return t;
};

/** Texte .cube (pour l'effet LUT de Remotion). Gardé en cache : mêmes réglages, même texte. */
const cacheCube = new Map<string, string>();
export const gradeVersCube = (g: Grade): string => {
  const cle = JSON.stringify(g);
  const deja = cacheCube.get(cle);
  if (deja) return deja;
  const t = cuireGrade(g);
  const lignes = [`TITLE "Studio"`, `LUT_3D_SIZE ${TAILLE_LUT}`];
  for (let i = 0; i < t.length; i += 3) lignes.push(`${t[i].toFixed(5)} ${t[i + 1].toFixed(5)} ${t[i + 2].toFixed(5)}`);
  const texte = lignes.join("\n");
  if (cacheCube.size > 40) cacheCube.clear();
  cacheCube.set(cle, texte);
  return texte;
};

/** Texture 2D pour la carte graphique (pour le compositeur) : N² × N pixels RVBA, ligne = vert, colonne = bleu·N + rouge. */
const cacheTexture = new Map<string, Uint8Array>();
export const gradeVersTexture = (g: Grade): { cle: string; donnees: Uint8Array } => {
  // clé courte (empreinte du réglage) : elle part dans la clé de cache des effets à chaque image
  const json = JSON.stringify(g);
  let h = 5381;
  for (let i = 0; i < json.length; i++) h = ((h << 5) + h + json.charCodeAt(i)) | 0;
  const cle = `${json.length}-${(h >>> 0).toString(36)}`;
  let d = cacheTexture.get(json);
  if (!d) {
    const n = TAILLE_LUT;
    const t = cuireGrade(g, n);
    d = new Uint8Array(n * n * n * 4);
    for (let b = 0; b < n; b++)
      for (let v = 0; v < n; v++)
        for (let r = 0; r < n; r++) {
          const src = (r + v * n + b * n * n) * 3;
          const dst = (v * n * n + b * n + r) * 4;
          d[dst] = Math.round(t[src] * 255);
          d[dst + 1] = Math.round(t[src + 1] * 255);
          d[dst + 2] = Math.round(t[src + 2] * 255);
          d[dst + 3] = 255;
        }
    if (cacheTexture.size > 60) cacheTexture.clear();
    cacheTexture.set(json, d);
  }
  return { cle, donnees: d };
};
