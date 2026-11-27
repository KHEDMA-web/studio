import GL_TRANSITIONS from "gl-transitions";
import LOOKS from "../engine/etalonnage/looks.json";
import { STYLES_SOUS_TITRES } from "../engine/sous-titres/styles";
import { placerClips } from "../engine/montage/calcul";
import type { ProjetMontage } from "../engine/schema";

// Les éléments d'un montage tels qu'ils apparaissent dans le chat : [Clip 2 · 0:03], [Bruitage clic · 0:14]…

export type RefM =
  | { type: "clip"; index: number }
  | { type: "transition"; index: number } // transition qui part du clip `index` vers le suivant
  | { type: "mot"; index: number }
  | { type: "bruitage"; index: number }
  | { type: "titre"; index: number }
  | { type: "incrustation"; index: number } // B-roll / image dans l'image
  | { type: "sous-titres" }
  | { type: "voix" }
  | { type: "musique" }
  | { type: "etalonnage" };

export const NOMS_TRANSITIONS: string[] = (GL_TRANSITIONS as { name: string }[])
  .map((t) => t.name)
  .filter((n) => !["DisplacementMap", "GlitchDisplace", "LumaWipe"].includes(n))
  .sort((a, b) => a.localeCompare(b));

/** data-el="clip:2" → { type: "clip", index: 2 } */
export const lireRefM = (s: string): RefM | null => {
  const [type, n] = s.split(":");
  if (["clip", "transition", "mot", "bruitage", "titre", "incrustation"].includes(type)) return { type, index: Number(n) } as RefM;
  if (["sous-titres", "voix", "musique", "etalonnage"].includes(type)) return { type } as RefM;
  return null;
};
export const cleRef = (r: RefM) => ("index" in r ? `${r.type}:${r.index}` : r.type);
export const memeRef = (a: RefM | null, b: RefM | null) => Boolean(a && b && cleRef(a) === cleRef(b));

export const temps = (s: number) => {
  const m = Math.floor(s / 60);
  const r = Math.floor(s - m * 60);
  return `${m}:${String(r).padStart(2, "0")}`;
};

export const etiquetteM = (r: RefM, p: ProjetMontage) => {
  switch (r.type) {
    case "clip": {
      const c = placerClips(p.clips)[r.index];
      return `[Clip ${r.index + 1}${c ? ` · ${temps(c.debut)}` : ""}]`;
    }
    case "transition":
      return `[Transition ${r.index + 1}→${r.index + 2}]`;
    case "mot": {
      const m = p.sousTitres?.mots[r.index];
      return m ? `[Mot « ${m.texte.replace(/[[\]]/g, "")} » · ${temps(m.debut)}]` : `[Mot ${r.index + 1}]`;
    }
    case "bruitage": {
      const b = p.bruitages?.[r.index];
      return b ? `[Bruitage ${b.son} · ${temps(b.t)}]` : `[Bruitage ${r.index + 1}]`;
    }
    case "incrustation": {
      const x = p.incrustations?.[r.index];
      return x ? `[B-roll ${r.index + 1} · ${temps(x.debut)}]` : `[B-roll ${r.index + 1}]`;
    }
    case "titre": {
      const t = p.titres?.[r.index];
      const court = t?.texte.replace(/[[\]*]/g, "").replace(/\s+/g, " ").trim().slice(0, 22);
      return t ? `[Titre « ${court} » · ${temps(t.debut)}]` : `[Titre ${r.index + 1}]`;
    }
    case "sous-titres":
      return "[Sous-titres]";
    case "voix":
      return "[Voix]";
    case "musique":
      return "[Musique]";
    case "etalonnage":
      return "[Étalonnage]";
  }
};

export const cheminM = (r: RefM) => {
  switch (r.type) {
    case "clip":
      return `clips[${r.index}]`;
    case "transition":
      return `clips[${r.index}].transition`;
    case "mot":
      return `sousTitres.mots[${r.index}]`;
    case "bruitage":
      return `bruitages[${r.index}]`;
    case "titre":
      return `titres[${r.index}]`;
    case "incrustation":
      return `incrustations[${r.index}]`;
    case "sous-titres":
      return "sousTitres (sans la liste des mots)";
    default:
      return r.type;
  }
};

const resume = (v: unknown) => {
  const s = JSON.stringify(v ?? null);
  return s.length > 600 ? `${s.slice(0, 600)}…` : s;
};

export const valeurM = (p: ProjetMontage, r: RefM) => {
  switch (r.type) {
    case "clip":
      return resume(p.clips[r.index]);
    case "transition":
      return resume(p.clips[r.index]?.transition ?? { type: "Coupe", duree: 0 });
    case "mot":
      return resume(p.sousTitres?.mots[r.index]);
    case "bruitage":
      return resume(p.bruitages?.[r.index]);
    case "titre":
      return resume(p.titres?.[r.index]);
    case "incrustation":
      return resume(p.incrustations?.[r.index]);
    case "sous-titres": {
      if (!p.sousTitres) return "aucun";
      const { mots, ...reste } = p.sousTitres;
      return resume({ ...reste, nombreDeMots: mots.length });
    }
    default:
      return resume(p[r.type]);
  }
};

const nu = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

/** « par X » appliqué sans IA quand c'est sans ambiguïté : texte d'un mot, type de transition, look, style. */
export const rapideM = (p: ProjetMontage, r: RefM, v: string): ProjetMontage | null => {
  if (r.type === "mot" && p.sousTitres?.mots[r.index]) {
    const mots = p.sousTitres.mots.map((m, i) => (i === r.index ? { ...m, texte: v } : m));
    return { ...p, sousTitres: { ...p.sousTitres, mots } };
  }
  if (r.type === "titre" && p.titres?.[r.index]) {
    return { ...p, titres: p.titres.map((t, i) => (i === r.index ? { ...t, texte: v } : t)) };
  }
  if (r.type === "transition" && p.clips[r.index]) {
    const nom = nu(v) === "coupe" ? "Coupe" : NOMS_TRANSITIONS.find((n) => nu(n) === nu(v));
    if (!nom) return null;
    const c = p.clips[r.index];
    const transition = { ...(c.transition ?? { duree: 0.6 }), type: nom, duree: nom === "Coupe" ? 0 : c.transition?.duree || 0.6 };
    return { ...p, clips: p.clips.map((x, i) => (i === r.index ? { ...x, transition } : x)) };
  }
  if (r.type === "etalonnage") {
    const look = (LOOKS as { id: string; nom: string }[]).find((l) => nu(l.id) === nu(v) || nu(l.nom) === nu(v));
    if (!look && nu(v) !== "aucun") return null;
    return { ...p, etalonnage: { ...(p.etalonnage ?? { intensite: 1 }), look: look?.id ?? null } };
  }
  if (r.type === "sous-titres" && p.sousTitres) {
    const style = STYLES_SOUS_TITRES.find((s) => nu(s.id) === nu(v) || nu(s.nom) === nu(v));
    if (!style) return null;
    return { ...p, sousTitres: { ...p.sousTitres, style: style.id } };
  }
  return null;
};

const nombre = (s: string) => Number(s.replace(",", "."));

/** Réglages chiffrés appliqués sans IA, quand la demande est sans ambiguïté :
 *  « le [Clip 2] à 2 s », « [Musique] volume 40 % », « [Clip 3] vitesse x2 », « [Transition 1→2] 0,8 s ».
 *  Renvoie le projet modifié et une phrase qui dit ce qui a changé, ou null (la demande part à Claude). */
export const rapideTexteM = (p: ProjetMontage, r: RefM, message: string): { doc: ProjetMontage; quoi: string } | null => {
  const m = message.replace(/\[[^\]]+\]/g, " ").toLowerCase();
  // une demande qui parle d'autre chose (couleur, texte, ordre…) n'est pas pour ce raccourci
  if (/\b(et|puis|aussi|couleur|chaud|froid|look|texte|mot|déplace|deplace|avant|après|apres)\b/.test(m)) return null;
  const secondes = /(\d+(?:[.,]\d+)?)\s*(?:s|sec|secondes?)\b/.exec(m);
  const pourcent = /(\d+(?:[.,]\d+)?)\s*%/.exec(m);
  const fois = /(?:x|×)\s*(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s*(?:x|×)\b/.exec(m);
  const veutVolume = /volume|son|fort|bas|niveau/.test(m);

  if (r.type === "clip" && p.clips[r.index]) {
    const c = p.clips[r.index];
    const maj = (x: Partial<typeof c>, quoi: string) => ({ doc: { ...p, clips: p.clips.map((y, i) => (i === r.index ? { ...y, ...x } : y)) }, quoi });
    if (fois && /vitesse|ralenti|accél|accel|x|×/.test(m)) {
      const v = Math.min(4, Math.max(0.25, nombre(fois[1] ?? fois[2])));
      return maj({ vitesse: v }, `vitesse ×${String(v).replace(".", ",")}`);
    }
    if (pourcent && veutVolume) return maj({ volume: Math.min(1.5, nombre(pourcent[1]) / 100) }, `son du clip à ${pourcent[1]} %`);
    if (secondes && !pourcent) {
      const d = Math.max(0.2, Math.round(nombre(secondes[1]) * 1000) / 1000);
      return maj({ duree: d }, `durée ${String(d).replace(".", ",")} s`);
    }
    return null;
  }
  if ((r.type === "voix" || r.type === "musique") && p[r.type] && pourcent && veutVolume) {
    const v = Math.min(1.5, nombre(pourcent[1]) / 100);
    return { doc: { ...p, [r.type]: { ...p[r.type]!, volume: v } }, quoi: `volume à ${pourcent[1]} %` };
  }
  if (r.type === "bruitage" && p.bruitages?.[r.index]) {
    if (pourcent && veutVolume) return { doc: { ...p, bruitages: p.bruitages.map((b, i) => (i === r.index ? { ...b, volume: Math.min(1.5, nombre(pourcent[1]) / 100) } : b)) }, quoi: `volume à ${pourcent[1]} %` };
    if (secondes && !pourcent) return { doc: { ...p, bruitages: p.bruitages.map((b, i) => (i === r.index ? { ...b, t: nombre(secondes[1]) } : b)) }, quoi: `placé à ${secondes[1]} s` };
    return null;
  }
  if (r.type === "incrustation" && p.incrustations?.[r.index]) {
    const x = p.incrustations[r.index];
    const maj = (m: Partial<typeof x>, quoi: string) => ({ doc: { ...p, incrustations: p.incrustations!.map((y, i) => (i === r.index ? { ...y, ...m } : y)) }, quoi });
    if (pourcent && veutVolume) return maj({ volume: Math.min(1.5, nombre(pourcent[1]) / 100) }, `son à ${pourcent[1]} %`);
    if (secondes && !pourcent) return maj({ duree: Math.max(0.2, nombre(secondes[1])) }, `durée ${secondes[1]} s`);
    return null;
  }
  if (r.type === "transition" && p.clips[r.index]?.transition && secondes && !pourcent) {
    const d = Math.min(2, Math.max(0.1, nombre(secondes[1])));
    return { doc: { ...p, clips: p.clips.map((c, i) => (i === r.index ? { ...c, transition: { ...c.transition!, duree: d } } : c)) }, quoi: `durée ${String(d).replace(".", ",")} s` };
  }
  if (r.type === "titre" && p.titres?.[r.index] && secondes && !pourcent && /dur|long|court|reste|pendant/.test(m)) {
    const d = Math.max(0.3, nombre(secondes[1]));
    return { doc: { ...p, titres: p.titres.map((t, i) => (i === r.index ? { ...t, fin: Math.round((t.debut + d) * 1000) / 1000 } : t)) }, quoi: `dure ${secondes[1]} s` };
  }
  return null;
};

/** Valeur lisible d'un élément après un remplacement rapide. */
export const afficheM = (p: ProjetMontage, r: RefM): string => {
  if (r.type === "mot") return p.sousTitres?.mots[r.index]?.texte ?? "";
  if (r.type === "transition") return p.clips[r.index]?.transition?.type ?? "Coupe";
  if (r.type === "etalonnage") return (LOOKS as { id: string; nom: string }[]).find((l) => l.id === p.etalonnage?.look)?.nom ?? "aucun look";
  if (r.type === "sous-titres") return STYLES_SOUS_TITRES.find((s) => s.id === p.sousTitres?.style)?.nom ?? "";
  return "";
};
