import { cadrageA, placerClips } from "../../engine/montage/calcul";
import type { Charte, Clip, ProjetMontage, TitreMontage } from "../../engine/schema";

// Opérations de montage, sans effet de bord : chacune prend un projet et en renvoie un nouveau.

export const nouvelId = (prefixe: string, existants: string[]) => {
  let i = existants.length + 1;
  while (existants.includes(`${prefixe}-${i}`)) i++;
  return `${prefixe}-${i}`;
};

export const FORMATS_VIDEO = [
  { id: "vertical", nom: "Vertical 9:16 (TikTok, Reels)", largeur: 1080, hauteur: 1920 },
  { id: "portrait", nom: "Portrait 4:5 (post)", largeur: 1080, hauteur: 1350 },
  { id: "carre", nom: "Carré 1:1", largeur: 1080, hauteur: 1080 },
  { id: "paysage", nom: "Paysage 16:9 (YouTube)", largeur: 1920, hauteur: 1080 },
];

export const projetVierge = (nom: string, mode: ProjetMontage["mode"] = "montage"): ProjetMontage => {
  const slug = nom.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "montage";
  return {
    id: `${slug}-${Date.now().toString(36).slice(-4)}`,
    nom,
    mode,
    format: { largeur: 1080, hauteur: 1920, fps: 30 },
    clips: [],
    etalonnage: { look: null, intensite: 1 },
    bruitages: [],
    // un projet avec des titres en démarre un : sinon l'écran est vide et on ne sait pas quoi faire
    ...(mode === "montage" ? {} : { titres: [{ id: "t1", debut: 0, fin: 3, texte: nom, surtitre: "", style: "carte" as const, position: "centre" as const }] }),
  };
};

const majClips = (p: ProjetMontage, clips: Clip[]): ProjetMontage => ({ ...p, clips });

// ------------------------------------------------------------------ outils de raccord (roll, slip, slide, vitesse)

/** Durée du fichier source d'un plan, si on la connaît (sinon : pas de limite côté fichier). */
export type Durees = (source: string) => number | undefined;
const finSource = (c: Clip, d?: Durees) => (c.type === "video" ? (d?.(c.source) ?? Infinity) : Infinity);
const decalerCles = (cles: Clip["cles"], dt: number, max: number) =>
  cles?.map((k) => ({ ...k, t: round(Math.min(max, Math.max(0, k.t + dt))) }));
const borner = (v: number, lo: number, hi: number) => (lo > hi ? 0 : Math.min(hi, Math.max(lo, v)));

/** Roll : déplace la coupe entre le plan i et le suivant. Le premier s'allonge, le second raccourcit d'autant :
 *  la durée du film ne change pas. */
export const roller = (p: ProjetMontage, i: number, dt: number, durees?: Durees): ProjetMontage => {
  const a = p.clips[i];
  const b = p.clips[i + 1];
  if (!a || !b) return p;
  const va = a.vitesse ?? 1;
  const vb = b.vitesse ?? 1;
  let lo = 0.2 - a.duree;
  let hi = b.duree - 0.2;
  if (a.type === "video") hi = Math.min(hi, (finSource(a, durees) - (a.entree ?? 0)) / va - a.duree);
  if (b.type === "video") lo = Math.max(lo, -(b.entree ?? 0) / vb);
  const d = round(borner(dt, lo, hi));
  if (!d) return p;
  const clips = [...p.clips];
  clips[i] = { ...a, duree: round(a.duree + d) };
  clips[i + 1] = {
    ...b,
    duree: round(b.duree - d),
    ...(b.type === "video" ? { entree: round((b.entree ?? 0) + d * vb), ...(b.cles ? { cles: decalerCles(b.cles, -d, b.duree - d) } : {}) } : {}),
  };
  return majClips(p, clips);
};

/** Slip : fait défiler le contenu du plan dans sa fenêtre (autre passage du rush), sans rien déplacer.
 *  ds en secondes de source (positif = plus loin dans le rush). */
export const glisserContenu = (p: ProjetMontage, i: number, ds: number, durees?: Durees): ProjetMontage => {
  const c = p.clips[i];
  if (!c || c.type !== "video") return p;
  const max = Math.max(0, finSource(c, durees) - c.duree * (c.vitesse ?? 1));
  const entree = round(Math.min(max, Math.max(0, (c.entree ?? 0) + ds)));
  if (entree === (c.entree ?? 0)) return p;
  return majClips(p, p.clips.map((x, k) => (k === i ? { ...x, entree } : x)));
};

/** Slide : déplace le plan i entre ses voisins. Le précédent s'allonge, le suivant raccourcit (ou l'inverse) ;
 *  le plan garde son contenu et la durée du film ne change pas. */
export const glisserPlan = (p: ProjetMontage, i: number, dt: number, durees?: Durees): ProjetMontage => {
  const a = p.clips[i - 1];
  const b = p.clips[i + 1];
  if (!a || !b || !p.clips[i]) return p;
  const va = a.vitesse ?? 1;
  const vb = b.vitesse ?? 1;
  let lo = 0.2 - a.duree;
  let hi = b.duree - 0.2;
  if (a.type === "video") hi = Math.min(hi, (finSource(a, durees) - (a.entree ?? 0)) / va - a.duree);
  if (b.type === "video") lo = Math.max(lo, -(b.entree ?? 0) / vb);
  const d = round(borner(dt, lo, hi));
  if (!d) return p;
  const clips = [...p.clips];
  clips[i - 1] = { ...a, duree: round(a.duree + d) };
  clips[i + 1] = {
    ...b,
    duree: round(b.duree - d),
    ...(b.type === "video" ? { entree: round((b.entree ?? 0) + d * vb), ...(b.cles ? { cles: decalerCles(b.cles, -d, b.duree - d) } : {}) } : {}),
  };
  return majClips(p, clips);
};

/** Étirer : le plan garde le même passage du rush mais dure plus ou moins longtemps (la vitesse s'adapte). */
export const etirerPlan = (p: ProjetMontage, i: number, nouvelleDuree: number): ProjetMontage => {
  const c = p.clips[i];
  if (!c) return p;
  if (c.type !== "video") return majClips(p, p.clips.map((x, k) => (k === i ? { ...x, duree: round(Math.max(0.2, nouvelleDuree)) } : x)));
  const contenu = c.duree * (c.vitesse ?? 1);
  const vitesse = round(Math.min(16, Math.max(0.1, contenu / Math.max(0.05, nouvelleDuree))));
  const duree = round(contenu / vitesse);
  const f = duree / c.duree;
  return majClips(p, p.clips.map((x, k) => (k === i ? { ...x, vitesse, duree, ...(x.cles ? { cles: x.cles.map((q) => ({ ...q, t: round(q.t * f) })) } : {}) } : x)));
};

/** Écraser (montage trois points) : le passage remplace ce qui se trouve au curseur sur sa durée.
 *  Rien ne se décale après lui, contrairement à l'insertion. */
export const ecraserAuCurseur = (p: ProjetMontage, t: number, clip: Clip): { projet: ProjetMontage; index: number } => {
  const fin = t + clip.duree;
  let q = p;
  const c1 = couperAuCurseur(q, fin);
  if (c1) q = c1.projet;
  const c2 = couperAuCurseur(q, t);
  if (c2) q = c2.projet;
  const places = placerClips(q.clips);
  const avant = places.filter((c) => c.debut < t - 0.05);
  const apres = places.filter((c) => c.debut >= t - 0.05 && c.fin > fin + 0.05);
  const clips = [...avant.map((c) => q.clips[c.index]), clip, ...apres.map((c) => q.clips[c.index])];
  return { projet: majClips(q, clips), index: avant.length };
};

/** Coupe le clip sous le curseur en deux. La transition du clip passe au second morceau. */
export const couperAuCurseur = (p: ProjetMontage, t: number): { projet: ProjetMontage; index: number } | null => {
  const places = placerClips(p.clips);
  // en cas de chevauchement (transition), on coupe le clip qui commence le plus tard
  const i = [...places].reverse().find((c) => t > c.debut + 0.1 && t < c.fin - 0.1)?.index;
  if (i === undefined) return null;
  const c = p.clips[i];
  const local = t - places[i].debut;
  const cles = couperCles(c, local);
  const premier: Clip = { ...c, duree: round(local), transition: undefined, ...(cles.avant ? { cles: cles.avant } : {}) };
  const z0 = c.cadrage?.zoomDebut ?? 1;
  const z1 = c.cadrage?.zoomFin ?? z0;
  const zMilieu = round(z0 + (z1 - z0) * (local / c.duree));
  if (c.cadrage) premier.cadrage = { ...c.cadrage, zoomFin: zMilieu };
  const second: Clip = {
    ...c,
    id: nouvelId("plan", p.clips.map((x) => x.id)),
    duree: round(c.duree - local),
    entree: c.type === "video" ? round((c.entree ?? 0) + local * (c.vitesse ?? 1)) : c.entree,
    cadrage: c.cadrage ? { ...c.cadrage, zoomDebut: zMilieu } : undefined,
    ...(cles.apres ? { cles: cles.apres } : {}),
  };
  const clips = [...p.clips];
  clips.splice(i, 1, premier, second);
  return { projet: majClips(p, clips), index: i + 1 };
};

/** Images clés d'un plan coupé à `local` secondes : chaque morceau garde les siennes (recalées sur son début),
 *  plus une image clé à l'endroit de la coupe pour que le mouvement ne saute pas. */
const couperCles = (c: Clip, local: number) => {
  if (!c.cles?.length) return { avant: undefined, apres: undefined };
  const ici = cadrageA(c, local);
  const pointe = { t: round(local), zoom: round(ici.zoom), x: round(ici.x), y: round(ici.y) };
  return {
    avant: [...c.cles.filter((k) => k.t < local - 0.01), pointe],
    apres: [{ ...pointe, t: 0 }, ...c.cles.filter((k) => k.t > local + 0.01).map((k) => ({ ...k, t: round(k.t - local) }))],
  };
};

export const deplacerClip = (p: ProjetMontage, de: number, vers: number): ProjetMontage => {
  if (de === vers || vers < 0 || vers >= p.clips.length) return p;
  const clips = [...p.clips];
  const [c] = clips.splice(de, 1);
  clips.splice(vers, 0, c);
  return majClips(p, clips);
};

export const supprimerClip = (p: ProjetMontage, i: number): ProjetMontage => majClips(p, p.clips.filter((_, k) => k !== i));

export const dupliquerClip = (p: ProjetMontage, i: number): ProjetMontage => {
  const clips = [...p.clips];
  clips.splice(i + 1, 0, { ...p.clips[i], id: nouvelId("plan", p.clips.map((x) => x.id)) });
  return majClips(p, clips);
};

export const ajouterClip = (p: ProjetMontage, source: string, type: "image" | "video", duree: number, apres?: number | null): { projet: ProjetMontage; index: number } => {
  const clip: Clip = {
    id: nouvelId("plan", p.clips.map((x) => x.id)),
    source,
    type,
    duree: round(duree),
    ...(type === "video" ? { entree: 0 } : { cadrage: { zoomDebut: 1, zoomFin: 1.08 } }),
  };
  const clips = [...p.clips];
  const index = apres === null || apres === undefined ? clips.length : apres + 1;
  clips.splice(index, 0, clip);
  return { projet: majClips(p, clips), index };
};

/** Insère un plan à l'instant t : si t tombe dans un plan, celui-ci est coupé en deux et le nouveau se glisse entre. */
export const insererAuCurseur = (p: ProjetMontage, t: number, clip: Clip): { projet: ProjetMontage; index: number } => {
  const coupe = couperAuCurseur(p, t);
  if (coupe) {
    const clips = [...coupe.projet.clips];
    clips.splice(coupe.index, 0, clip);
    return { projet: majClips(coupe.projet, clips), index: coupe.index };
  }
  const places = placerClips(p.clips);
  const i = places.findIndex((c) => c.debut >= t - 0.1);
  const index = i < 0 ? p.clips.length : i;
  const clips = [...p.clips];
  clips.splice(index, 0, clip);
  return { projet: majClips(p, clips), index };
};

/** Remplace un clip vidéo par les segments trouvés (plans détectés ou parties sans silence). */
export const remplacerParSegments = (p: ProjetMontage, i: number, segments: { debut: number; fin: number }[]): ProjetMontage => {
  const c = p.clips[i];
  const debutSource = c.entree ?? 0;
  const finSource = debutSource + c.duree * (c.vitesse ?? 1);
  const ids = p.clips.map((x) => x.id);
  const nouveaux: Clip[] = [];
  for (const s of segments) {
    const a = Math.max(s.debut, debutSource);
    const b = Math.min(s.fin, finSource);
    if (b - a < 0.15) continue;
    const id = nouvelId("plan", [...ids, ...nouveaux.map((x) => x.id)]);
    nouveaux.push({ ...c, id, entree: round(a), duree: round((b - a) / (c.vitesse ?? 1)), transition: undefined });
  }
  if (!nouveaux.length) return p;
  nouveaux[nouveaux.length - 1].transition = c.transition;
  const clips = [...p.clips];
  clips.splice(i, 1, ...nouveaux);
  return majClips(p, clips);
};

/** Rogne le plan sous le curseur : « debut » retire du début du plan jusqu'au curseur (Q),
 *  « fin » retire du curseur jusqu'à la fin du plan (W). Les plans suivants se recollent. */
export const rognerAuCurseur = (p: ProjetMontage, t: number, cote: "debut" | "fin"): { projet: ProjetMontage; index: number; aller: number } | null => {
  const places = placerClips(p.clips);
  const i = [...places].reverse().find((c) => t > c.debut + 0.05 && t < c.fin - 0.05)?.index;
  if (i === undefined) return null;
  const c = p.clips[i];
  const local = t - places[i].debut;
  const clips = [...p.clips];
  const cles = couperCles(c, local);
  if (cote === "fin") {
    clips[i] = { ...c, duree: round(local), ...(cles.avant ? { cles: cles.avant } : {}) };
    return { projet: majClips(p, clips), index: i, aller: places[i].debut + local };
  }
  clips[i] = {
    ...c,
    ...(cles.apres ? { cles: cles.apres } : {}),
    duree: round(c.duree - local),
    ...(c.type === "video" ? { entree: round((c.entree ?? 0) + local * (c.vitesse ?? 1)) } : {}),
  };
  return { projet: majClips(p, clips), index: i, aller: places[i].debut };
};

/** Les sous-titres transcrits depuis la voix la suivent : si on la décale ou qu'on coupe son début,
 *  les mots bougent d'autant, et ceux qui tombent hors de la partie gardée disparaissent. */
export const suivreVoix = (avant: ProjetMontage, apres: ProjetMontage): ProjetMontage => {
  const st = apres.sousTitres;
  const a = avant.voix;
  const b = apres.voix;
  if (!st || !a || !b || a.fichier !== b.fichier || (st.source ?? "voix") !== "voix" || st !== avant.sousTitres) return apres;
  // position sur la timeline du début du fichier son
  const origine = (v: typeof a) => (v.debut ?? 0) - (v.entree ?? 0);
  const dt = origine(b) - origine(a);
  const finA = a.duree !== undefined ? (a.debut ?? 0) + a.duree : Infinity;
  const finB = b.duree !== undefined ? (b.debut ?? 0) + b.duree : Infinity;
  if (Math.abs(dt) < 1e-6 && (a.debut ?? 0) === (b.debut ?? 0) && finA === finB) return apres;
  const debut = b.debut ?? 0;
  const mots = st.mots
    .map((m) => ({ ...m, debut: round(m.debut + dt), fin: round(m.fin + dt) }))
    .filter((m) => m.fin > debut + 0.02 && m.debut < finB - 0.02);
  return { ...apres, sousTitres: { ...st, mots } };
};

/** Place sur la timeline des mots transcrits dans le son d'une source, pour chaque plan qui l'utilise. */
export const motsDesPlans = (p: ProjetMontage, parSource: Record<string, { texte: string; debut: number; fin: number }[]>) => {
  const res: { texte: string; debut: number; fin: number }[] = [];
  for (const c of placerClips(p.clips)) {
    const mots = c.type === "video" && (c.volume ?? 1) > 0 ? parSource[c.source] : undefined;
    if (!mots) continue;
    const v = c.vitesse ?? 1;
    const a = c.entree ?? 0;
    const b = a + c.duree * v;
    for (const m of mots) {
      const milieu = (m.debut + m.fin) / 2;
      if (milieu < a || milieu > b) continue;
      const debut = c.debut + (Math.max(m.debut, a) - a) / v;
      const fin = c.debut + (Math.min(m.fin, b) - a) / v;
      res.push({ texte: m.texte, debut: round(debut), fin: round(Math.max(fin, debut + 0.05)) });
    }
  }
  return res.sort((x, y) => x.debut - y.debut);
};

type MotT = { texte: string; debut: number; fin: number };

/** Corrige les sous-titres à partir d'un texte retapé : chaque mot gardé (ou corrigé) garde son minutage,
 *  un mot supprimé disparaît, un mot ajouté prend la place libre entre ses voisins.
 *  Alignement mot à mot (distance d'édition), comme un « comparer » de traitement de texte. */
export const appliquerTexte = (mots: MotT[], texte: string): MotT[] => alignerTexte(mots, texte).mots;

/** Même alignement, avec en plus les mots d'origine effacés (index dans la liste d'origine). */
export const alignerTexte = (mots: MotT[], texte: string): { mots: MotT[]; effaces: number[] } => {
  // une ponctuation tapée seule (« bienvenue ! ») se colle au mot d'avant, comme dans les sous-titres
  const nouveaux: string[] = [];
  for (const t of texte.split(/\s+/).filter(Boolean)) {
    if (nouveaux.length && !/[\p{L}\p{N}]/u.test(t)) nouveaux[nouveaux.length - 1] += t;
    else nouveaux.push(t);
  }
  const n = mots.length;
  const m = nouveaux.length;
  const nu = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]/gu, "");
  // coût : identique 0, mot corrigé 1 (0,6 si c'est le même mot à la ponctuation près), ajout ou retrait 1
  const D = new Float32Array((n + 1) * (m + 1));
  const at = (i: number, j: number) => i * (m + 1) + j;
  for (let i = 0; i <= n; i++) D[at(i, 0)] = i;
  for (let j = 0; j <= m; j++) D[at(0, j)] = j;
  // un mot proche (même début : « bienvenu » → « bienvenue ») coûte moins qu'un mot sans rapport
  // (formes normalisées calculées une fois : c'est ce qui rend l'alignement rapide sur des milliers de mots)
  const nuA = mots.map((x) => nu(x.texte));
  const nuB = nouveaux.map(nu);
  const coutIJ = (i: number, j: number) => {
    if (mots[i].texte === nouveaux[j]) return 0;
    const x = nuA[i];
    const y = nuB[j];
    if (x === y) return 0.2;
    let k = 0;
    while (k < x.length && k < y.length && x.charCodeAt(k) === y.charCodeAt(k)) k++;
    // mot sans rapport : 1,6 (plus cher qu'un mot proche, mais moins qu'« effacer + ajouter » = 2)
    return 0.4 + 1.2 * (1 - k / Math.max(1, x.length, y.length));
  };
  const cout = (_a: string, _b: string, i: number, j: number) => coutIJ(i, j);
  for (let i = 1; i <= n; i++) {
    const ligne = i * (m + 1);
    const prec = (i - 1) * (m + 1);
    for (let j = 1; j <= m; j++) {
      const diag = D[prec + j - 1] + coutIJ(i - 1, j - 1);
      const haut = D[prec + j] + 1;
      const gauche = D[ligne + j - 1] + 1;
      D[ligne + j] = diag < haut ? (diag < gauche ? diag : gauche) : haut < gauche ? haut : gauche;
    }
  }
  // on remonte le chemin : chaque nouveau mot reçoit le minutage de l'ancien qu'il remplace, ou rien
  const sortie: { texte: string; ancien: MotT | null }[] = [];
  const effaces: number[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && Math.abs(D[at(i, j)] - (D[at(i - 1, j - 1)] + cout(mots[i - 1].texte, nouveaux[j - 1], i - 1, j - 1))) < 1e-4) {
      sortie.push({ texte: nouveaux[j - 1], ancien: mots[i - 1] });
      i--;
      j--;
    } else if (i > 0 && Math.abs(D[at(i, j)] - (D[at(i - 1, j)] + 1)) < 1e-4) {
      effaces.push(i - 1);
      i--;
    }
    else {
      sortie.push({ texte: nouveaux[j - 1], ancien: null });
      j--;
    }
  }
  sortie.reverse();
  const res: MotT[] = sortie.map((s) => ({ texte: s.texte, debut: s.ancien?.debut ?? NaN, fin: s.ancien?.fin ?? NaN }));
  // mots ajoutés : répartis entre leurs voisins (ou en partageant le mot d'avant s'il n'y a pas de place)
  for (let k = 0; k < res.length; k++) {
    if (!Number.isNaN(res[k].debut)) continue;
    let fin = k;
    while (fin < res.length && Number.isNaN(res[fin].debut)) fin++;
    const avant = k > 0 ? res[k - 1] : null;
    const apres = fin < res.length ? res[fin] : null;
    const nb = fin - k;
    let a = avant ? avant.fin : apres ? Math.max(0, apres.debut - 0.3 * nb) : 0;
    const b = apres ? apres.debut : a + 0.3 * nb;
    let premier = k;
    if (b - a < 0.06 * nb && avant) {
      // pas de place : le mot d'avant partage sa durée avec les mots ajoutés
      a = avant.debut;
      premier = k - 1;
    }
    const tranches = fin - premier;
    const pas = Math.max(0.02, (b - a) / tranches);
    for (let q = 0; q < tranches; q++) {
      res[premier + q].debut = round(a + pas * q);
      res[premier + q].fin = round(a + pas * (q + 1));
    }
    k = fin;
  }
  return { mots: res, effaces: effaces.reverse() };
};

/** Passages à couper quand on efface des mots (montage par le texte) : de chaque groupe de mots effacés
 *  jusqu'au mot gardé suivant (la pause disparaît avec), sans jamais entamer un mot gardé. */
export const plagesEffacees = (mots: MotT[], effaces: number[]): [number, number][] => {
  const e = new Set(effaces);
  const plages: [number, number][] = [];
  for (let k = 0; k < mots.length; k++) {
    if (!e.has(k)) continue;
    let fin = k;
    while (fin + 1 < mots.length && e.has(fin + 1)) fin++;
    const avant = k > 0 ? mots[k - 1] : null;
    const apres = fin + 1 < mots.length ? mots[fin + 1] : null;
    const a = Math.max(avant ? avant.fin : 0, mots[k].debut - 0.02);
    const b = apres ? Math.min(apres.debut, mots[fin].fin + 0.35) : mots[fin].fin + 0.1;
    if (b - a > 0.05) plages.push([round(a), round(b)]);
    k = fin;
  }
  return plages;
};

/** Retire des passages de la timeline (montage par le texte) : les plans sont coupés, les morceaux supprimés,
 *  et tout ce qui suit recule d'autant (mots, titres, bruitages, B-roll). La musique et la voix ne bougent pas. */
export const couperPlages = (p: ProjetMontage, plages: [number, number][]): ProjetMontage => {
  let q = p;
  // de la fin vers le début : couper un passage ne déplace pas ceux d'avant
  for (const [a, b] of [...plages].sort((x, y) => y[0] - x[0])) {
    const l = b - a;
    for (const t of [b, a]) {
      const r = couperAuCurseur(q, t);
      if (r) q = r.projet;
    }
    const places = placerClips(q.clips);
    const garder = places.filter((c) => !(c.debut >= a - 0.12 && c.fin <= b + 0.12)).map((c) => c.index);
    // un plan à cheval (coupe trop près d'un bord pour couper) : on le raccourcit
    const clips = garder.map((i) => {
      const c = q.clips[i];
      const pl = places[i];
      if (pl.debut < a && pl.fin > a && pl.fin <= b + 0.12) return { ...c, duree: round(Math.max(0.1, a - pl.debut)) };
      if (pl.debut >= a - 0.12 && pl.debut < b && pl.fin > b) {
        const pris = b - pl.debut;
        return { ...c, duree: round(Math.max(0.1, c.duree - pris)), ...(c.type === "video" ? { entree: round((c.entree ?? 0) + pris * (c.vitesse ?? 1)) } : {}) };
      }
      return c;
    });
    const recule = (t: number) => (t >= b ? round(t - l) : t);
    q = {
      ...q,
      clips,
      sousTitres: q.sousTitres
        ? { ...q.sousTitres, mots: q.sousTitres.mots.filter((m) => m.fin <= a + 0.01 || m.debut >= b - 0.01).map((m) => ({ ...m, debut: recule(m.debut), fin: recule(m.fin) })) }
        : q.sousTitres,
      titres: q.titres?.map((t) => ({ ...t, debut: recule(t.debut), fin: Math.max(recule(t.debut) + 0.2, recule(t.fin)) })),
      bruitages: q.bruitages?.filter((x) => x.t < a || x.t >= b).map((x) => ({ ...x, t: recule(x.t) })),
      incrustations: q.incrustations?.map((x) => ({ ...x, debut: recule(x.debut) })),
    };
  }
  return q;
};

type Ref = { type: string; index?: number };

/** Supprime plusieurs éléments d'un coup (plans, mots, titres, bruitages, B-roll, transitions).
 *  Les index sont traités du plus grand au plus petit : supprimer l'un ne décale pas les autres. */
export const supprimerGroupe = (p: ProjetMontage, refs: Ref[]): ProjetMontage => {
  const de = (type: string) => new Set(refs.filter((r) => r.type === type && typeof r.index === "number").map((r) => r.index!));
  const clips = de("clip");
  const transitions = de("transition");
  const mots = de("mot");
  const titres = de("titre");
  const bruitages = de("bruitage");
  const incrustations = de("incrustation");
  return {
    ...p,
    clips: p.clips.map((c, i) => (transitions.has(i) ? { ...c, transition: undefined } : c)).filter((_, i) => !clips.has(i)),
    sousTitres: p.sousTitres && mots.size ? { ...p.sousTitres, mots: p.sousTitres.mots.filter((_, i) => !mots.has(i)) } : p.sousTitres,
    titres: titres.size ? p.titres?.filter((_, i) => !titres.has(i)) : p.titres,
    bruitages: bruitages.size ? p.bruitages?.filter((_, i) => !bruitages.has(i)) : p.bruitages,
    incrustations: incrustations.size ? p.incrustations?.filter((_, i) => !incrustations.has(i)) : p.incrustations,
  };
};

/** Presse-papiers du montage : des plans (posés à la suite) et des éléments datés (titres, bruitages, B-roll),
 *  avec leurs temps relatifs au premier d'entre eux. */
export type PressePapiers = {
  clips: Clip[];
  titres: NonNullable<ProjetMontage["titres"]>;
  bruitages: NonNullable<ProjetMontage["bruitages"]>;
  incrustations: NonNullable<ProjetMontage["incrustations"]>;
};

export const copierGroupe = (p: ProjetMontage, refs: Ref[]): PressePapiers | null => {
  const pris = (type: string) => refs.filter((r) => r.type === type && typeof r.index === "number").map((r) => r.index!).sort((a, b) => a - b);
  const clips = pris("clip").map((i) => p.clips[i]).filter(Boolean).map((c) => ({ ...c, transition: undefined }));
  const titres = pris("titre").map((i) => p.titres?.[i]).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const bruitages = pris("bruitage").map((i) => p.bruitages?.[i]).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const incrustations = pris("incrustation").map((i) => p.incrustations?.[i]).filter((x): x is NonNullable<typeof x> => Boolean(x));
  if (!clips.length && !titres.length && !bruitages.length && !incrustations.length) return null;
  const t0 = Math.min(...titres.map((x) => x.debut), ...bruitages.map((x) => x.t), ...incrustations.map((x) => x.debut), Infinity);
  const rel = Number.isFinite(t0) ? t0 : 0;
  return {
    clips,
    titres: titres.map((x) => ({ ...x, debut: round(x.debut - rel), fin: round(x.fin - rel) })),
    bruitages: bruitages.map((x) => ({ ...x, t: round(x.t - rel) })),
    incrustations: incrustations.map((x) => ({ ...x, debut: round(x.debut - rel) })),
  };
};

/** Colle au curseur : les plans s'insèrent à la suite les uns des autres, le reste garde ses écarts. Nouveaux id. */
export const collerGroupe = (p: ProjetMontage, pp: PressePapiers, t: number): ProjetMontage => {
  let q = p;
  let instant = t;
  for (const c of pp.clips) {
    const r = insererAuCurseur(q, instant, { ...c, id: nouvelId("plan", q.clips.map((x) => x.id)) });
    q = r.projet;
    instant = placerClips(q.clips)[r.index].fin;
  }
  const ids = (l: { id: string }[] | undefined, pre: string, n: number) => {
    const res: string[] = [];
    for (let k = 0; k < n; k++) res.push(nouvelId(pre, [...(l ?? []).map((x) => x.id), ...res]));
    return res;
  };
  const it = ids(q.titres, "t", pp.titres.length);
  const ib = ids(q.bruitages, "b", pp.bruitages.length);
  const ii = ids(q.incrustations, "br", pp.incrustations.length);
  return {
    ...q,
    titres: pp.titres.length ? [...(q.titres ?? []), ...pp.titres.map((x, k) => ({ ...x, id: it[k], debut: round(x.debut + t), fin: round(x.fin + t) }))] : q.titres,
    bruitages: pp.bruitages.length ? [...(q.bruitages ?? []), ...pp.bruitages.map((x, k) => ({ ...x, id: ib[k], t: round(x.t + t) }))] : q.bruitages,
    incrustations: pp.incrustations.length ? [...(q.incrustations ?? []), ...pp.incrustations.map((x, k) => ({ ...x, id: ii[k], debut: round(x.debut + t) }))] : q.incrustations,
  };
};

export const decalerMots = (p: ProjetMontage, dt: number): ProjetMontage =>
  p.sousTitres
    ? { ...p, sousTitres: { ...p.sousTitres, mots: p.sousTitres.mots.map((m) => ({ ...m, debut: round(Math.max(0, m.debut + dt)), fin: round(Math.max(0, m.fin + dt)) })) } }
    : p;

export const round = (x: number) => Math.round(x * 1000) / 1000;

/** Habillage d'un titre selon une charte (police de titre, couleur du texte, accent). */
export const styleTitreCharte = (c: Charte): Pick<TitreMontage, "police" | "couleur" | "accent"> => ({
  police: c.polices.titre.famille,
  couleur: "#ffffff",
  accent: c.couleurs.accent,
});

/** Habille tout le film avec une charte : look des images, style et couleurs des sous-titres, police et couleurs
 *  des titres. Ce qui a été réglé à la main sur un plan (grade, correction) n'est pas touché. */
export const appliquerCharte = (p: ProjetMontage, c: Charte): ProjetMontage => ({
  ...p,
  charte: c.id,
  etalonnage: { ...(p.etalonnage ?? { look: null, intensite: 1 }), look: c.photo.look, intensite: c.photo.intensite || 1, grain: c.forme.grain || null },
  sousTitres: p.sousTitres
    ? { ...p.sousTitres, style: c.sousTitres, accent: c.couleurs.accent, police: c.polices.texte.famille, couleur: undefined }
    : p.sousTitres,
  titres: p.titres?.map((t) => ({ ...t, ...styleTitreCharte(c) })),
});
