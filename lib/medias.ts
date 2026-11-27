import { promises as fs } from "node:fs";
import path from "node:path";

// Le dossier des médias : public/medias. Anis y range ses rushs, photos et sons (avec des sous-dossiers
// s'il veut) ; le Studio les liste tout seul. Les fichiers envoyés depuis l'interface y arrivent aussi.

export const RACINE_PUBLIC = path.join(process.cwd(), "public");
export const DOSSIER_MEDIAS = path.join(RACINE_PUBLIC, "medias");

export type TypeMedia = "image" | "video" | "audio";
export type Media = { chemin: string; type: TypeMedia; dossier: string; groupe: "medias" | "exemples" | "sfx"; taille: number; date: number };

const TYPES: [RegExp, TypeMedia][] = [
  [/\.(jpe?g|png|webp|gif|avif)$/i, "image"],
  [/\.(mp4|mov|webm|m4v|mkv)$/i, "video"],
  [/\.(wav|mp3|m4a|aac|ogg|flac|opus)$/i, "audio"],
];
export const typeDe = (f: string) => TYPES.find(([re]) => re.test(f))?.[1] ?? null;

/** Nom de fichier propre (garde les accents et les espaces, retire ce que Windows refuse). */
export const nomPropre = (nom: string) =>
  nom
    .normalize("NFC")
    .replace(/[\\/:*?"<>|#%\u0000-\u001f]+/g, "-")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(-120) || "fichier";

/** Sous-dossier de medias/ donné par l'interface : chemin relatif sans « .. ». */
export const sousDossierValide = (d: unknown): d is string =>
  typeof d === "string" && d.length < 200 && !d.split(/[\\/]/).some((p) => p === ".." || p === ".") && !/^[\\/]|[:*?"<>|]/.test(d);

const parcourir = async (rel: string, profondeur: number, groupe: Media["groupe"], res: Media[]) => {
  let entrees;
  try {
    entrees = await fs.readdir(path.join(RACINE_PUBLIC, rel), { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entrees) {
    if (e.name.startsWith(".")) continue;
    const chemin = `${rel}/${e.name}`;
    if (e.isDirectory()) {
      // dossiers produits par l'atelier son à côté d'un fichier (séparation de voix) : visités aussi
      if (profondeur > 0) await parcourir(chemin, profondeur - 1, groupe, res);
      continue;
    }
    const type = e.isFile() ? typeDe(e.name) : null;
    if (!type) continue;
    let st = { size: 0, mtimeMs: 0 };
    try {
      st = await fs.stat(path.join(RACINE_PUBLIC, chemin));
    } catch {
      /* fichier parti entre-temps */
    }
    res.push({ chemin, type, dossier: rel, groupe, taille: st.size, date: st.mtimeMs });
  }
};

/** Tous les médias utilisables au montage : d'abord le dossier medias/, puis les anciens emplacements. */
export const listerMedias = async (): Promise<Media[]> => {
  await fs.mkdir(DOSSIER_MEDIAS, { recursive: true });
  const mes: Media[] = [];
  await parcourir("medias", 6, "medias", mes);
  mes.sort((a, b) => b.date - a.date);
  const autres: Media[] = [];
  // anciens emplacements, gardés pour les projets qui y pointent déjà
  await parcourir("uploads", 0, "medias", autres);
  await parcourir("projets", 1, "exemples", autres);
  await parcourir("echantillons", 0, "exemples", autres);
  await parcourir("sfx", 1, "sfx", autres);
  return [...mes, ...autres];
};

/** Chemin libre dans le dossier : « rush.mp4 », sinon « rush (2).mp4 »… */
export const cheminLibre = async (dossier: string, nom: string) => {
  const ext = path.extname(nom);
  const base = nom.slice(0, nom.length - ext.length);
  for (let i = 1; i < 1000; i++) {
    const n = i === 1 ? nom : `${base} (${i})${ext}`;
    try {
      await fs.access(path.join(dossier, n));
    } catch {
      return n;
    }
  }
  return `${base}-${Date.now().toString(36)}${ext}`;
};
