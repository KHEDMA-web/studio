import type { Diapo, Publication } from "../engine/schema";

// Les éléments cliquables d'une publication, tels qu'ils apparaissent dans le chat : [Bouton · diapo 1].

export type Ref = { diapo: number | null; champ: string };

const NOMS: Record<string, string> = {
  surtitre: "Surtitre", titre: "Titre", texte: "Texte", bouton: "Bouton", photo: "Photo", prix: "Prix", badge: "Badge",
  chiffre: "Chiffre", legende: "Légende", auteur: "Auteur", lieu: "Lieu", date: "Date", compte: "Compte",
};

export const lireRef = (dataEl: string): Ref => {
  const [d, ...reste] = dataEl.split(":");
  return { diapo: d === "global" ? null : Number(d), champ: reste.join(":") };
};

export const etiquette = (r: Ref) => {
  const nom = r.champ.startsWith("point:") ? `Point ${Number(r.champ.split(":")[1]) + 1}` : NOMS[r.champ] ?? r.champ;
  return r.diapo === null ? `[${nom}]` : `[${nom} · diapo ${r.diapo + 1}]`;
};

export const chemin = (r: Ref) =>
  r.diapo === null ? r.champ : r.champ.startsWith("point:") ? `diapos[${r.diapo}].points[${r.champ.split(":")[1]}]` : `diapos[${r.diapo}].${r.champ}`;

export const valeur = (p: Publication, r: Ref): string => {
  if (r.diapo === null) return String((p as Record<string, unknown>)[r.champ] ?? "");
  const d = p.diapos[r.diapo];
  if (!d) return "";
  if (r.champ.startsWith("point:")) return d.points?.[Number(r.champ.split(":")[1])] ?? "";
  if (r.champ === "date") return d.date ? `${d.date.jour} ${d.date.mois}${d.date.heure ? ` · ${d.date.heure}` : ""}` : "";
  return String((d as unknown as Record<string, unknown>)[r.champ] ?? "");
};

/** Champs texte qu'on peut remplacer sans IA (« change le [bouton] par … »). */
export const remplacable = (r: Ref) => !["photo", "date"].includes(r.champ);

export const appliquer = (p: Publication, r: Ref, v: string): Publication => {
  if (r.diapo === null) return { ...p, [r.champ]: v };
  return {
    ...p,
    diapos: p.diapos.map((d, i) => {
      if (i !== r.diapo) return d;
      if (r.champ.startsWith("point:")) {
        const k = Number(r.champ.split(":")[1]);
        const pts = [...(d.points ?? [])];
        pts[k] = v;
        return { ...d, points: pts };
      }
      return { ...d, [r.champ]: v } as Diapo;
    }),
  };
};

/** Reconnaît une demande de remplacement simple : « … par Réserver maintenant », « … en "Nouveau" ». */
export const remplacementSimple = (texte: string) => {
  const m = /(?:\bpar|\ben|:)\s+(.+)$/i.exec(texte.replace(/\[[^\]]+\]/g, "").trim());
  if (!m) return null;
  const v = m[1].trim().replace(/^[«"“'\s]+|[»"”'\s.]+$/g, "");
  return v || null;
};
