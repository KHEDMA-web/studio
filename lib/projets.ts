import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

// Écriture sûre des projets : écriture atomique, empreinte de version (deux onglets, chat et éditeur
// ne s'écrasent plus en silence) et instantanés réguliers dans projects/<id>/.historique.

export const PROJETS = path.join(process.cwd(), "projects");
export const FICHIERS = { montage: "projet.json", publication: "publication.json", modele: "modele.json" } as const;
export type GenreProjet = keyof typeof FICHIERS;

export const idValide = (id: unknown): id is string => typeof id === "string" && /^[\w-]+$/.test(id) && id.length < 120;

/** Empreinte courte du contenu exact du fichier. */
export const version = (contenu: string) => createHash("sha1").update(contenu).digest("hex").slice(0, 16);

/** Écrit d'abord à côté, puis remplace : un arrêt brutal ne laisse jamais un fichier à moitié écrit. */
export const ecrireAtomique = async (fichier: string, contenu: string) => {
  await fs.mkdir(path.dirname(fichier), { recursive: true });
  const tmp = `${fichier}.${process.pid}.${Date.now().toString(36)}.tmp`;
  await fs.writeFile(tmp, contenu);
  await fs.rename(tmp, fichier);
};

const dossierHistorique = (id: string) => path.join(PROJETS, id, ".historique");
const MAX_VERSIONS = 60;

/** Garde l'état actuel dans .historique. `intervalle` (ms) : rien si le dernier instantané est plus récent. */
export const instantane = async (id: string, genre: GenreProjet, contenu: string, intervalle = 0, motif = "") => {
  const dossier = dossierHistorique(id);
  await fs.mkdir(dossier, { recursive: true });
  const toutes = (await fs.readdir(dossier)).filter((f) => f.endsWith(".json")).sort();
  if (intervalle > 0 && toutes.length) {
    const st = await fs.stat(path.join(dossier, toutes[toutes.length - 1])).catch(() => null);
    if (st && Date.now() - st.mtimeMs < intervalle) return;
  }
  // même contenu que le dernier instantané : inutile d'en refaire un
  if (toutes.length) {
    const dernier = await fs.readFile(path.join(dossier, toutes[toutes.length - 1]), "utf8").catch(() => "");
    if (dernier === contenu) return;
  }
  const nom = `${new Date().toISOString().replace(/[:.]/g, "-")}${motif ? `--${motif}` : ""}-${FICHIERS[genre]}`;
  await fs.writeFile(path.join(dossier, nom), contenu);
  const apres = [...toutes, nom].sort();
  for (const f of apres.slice(0, Math.max(0, apres.length - MAX_VERSIONS))) await fs.rm(path.join(dossier, f), { force: true });
};

export const listerVersions = async (id: string) => {
  const dossier = dossierHistorique(id);
  let noms: string[] = [];
  try {
    noms = (await fs.readdir(dossier)).filter((f) => f.endsWith(".json"));
  } catch {
    return [];
  }
  const res = [];
  for (const nom of noms) {
    const st = await fs.stat(path.join(dossier, nom)).catch(() => null);
    if (!st) continue;
    const motif = /--([a-z-]+)-(projet|publication|modele)\.json$/.exec(nom)?.[1] ?? "auto";
    res.push({ nom, date: st.mtimeMs, taille: st.size, motif });
  }
  return res.sort((a, b) => b.date - a.date);
};

export const lireVersion = async (id: string, nom: string) => {
  if (!/^[\w.-]+\.json$/.test(nom)) throw new Error("nom invalide");
  return fs.readFile(path.join(dossierHistorique(id), nom), "utf8");
};

/** Le genre d'un dossier de projet, d'après le fichier qu'il contient. */
export const genreDe = async (id: string): Promise<GenreProjet | null> => {
  for (const g of Object.keys(FICHIERS) as GenreProjet[]) {
    try {
      await fs.access(path.join(PROJETS, id, FICHIERS[g]));
      return g;
    } catch {
      /* suivant */
    }
  }
  return null;
};

/** Enregistre un projet. Avec `base` (empreinte de la version chargée), refuse si le fichier a changé depuis. */
export const enregistrerProjet = async (id: string, genre: GenreProjet, contenu: string, base?: string | null, forcer = false) => {
  const fichier = path.join(PROJETS, id, FICHIERS[genre]);
  const actuel = await fs.readFile(fichier, "utf8").catch(() => null);
  if (actuel !== null && base && !forcer && version(actuel) !== base) return { ok: false as const, conflit: true as const, version: version(actuel) };
  if (actuel !== null && actuel !== contenu) await instantane(id, genre, actuel, 3 * 60 * 1000);
  if (actuel !== contenu) await ecrireAtomique(fichier, contenu);
  return { ok: true as const, version: version(contenu) };
};
