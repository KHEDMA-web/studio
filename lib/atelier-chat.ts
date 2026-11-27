import { promises as fs } from "node:fs";
import path from "node:path";
import GL_TRANSITIONS from "gl-transitions";
import LOOKS from "../engine/etalonnage/looks.json";
import { STYLES_SOUS_TITRES } from "../engine/sous-titres/styles";
import { RACINE } from "./outil";

// Le dossier où travaille Claude pour le chat : une copie du projet et des fiches de référence, rien d'autre.
// Claude Code n'écrit que dans le dossier où il est lancé : le code du Studio reste hors de sa portée.
// Seul le fichier du projet revient dans le Studio, après vérification.

export type Genre = "publication" | "montage" | "modele";
export const FICHIER: Record<Genre, string> = { publication: "publication.json", montage: "projet.json", modele: "modele.json" };

export const dossierAtelier = (genre: Genre, id: string) => path.join(RACINE, ".studio", "chat", `${genre}-${id}`);

const lister = async (rel: string, profondeur: number, res: string[]) => {
  let entrees;
  try {
    entrees = await fs.readdir(path.join(RACINE, "public", rel), { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entrees) {
    const chemin = `${rel}/${e.name}`;
    if (e.isDirectory() && profondeur > 0) await lister(chemin, profondeur - 1, res);
    else if (e.isFile() && /\.(jpe?g|png|webp|mp4|mov|webm|m4v|wav|mp3|m4a|aac|ogg)$/i.test(e.name)) res.push(chemin);
  }
};

const CONSIGNES = `# Chat du Studio d'Anis

Tu modifies UN fichier : celui du projet, dans ce dossier (projet.json pour un montage, publication.json pour une story ou un post).
C'est une copie : le Studio la vérifie avec son schéma, puis la reprend. Tout autre fichier que tu créerais ici est ignoré.

- Réponds en français, en une ou deux phrases qui disent ce que tu as changé.
- Garde le JSON valide et conforme à reference/schema.ts (ProjetMontageSchema ou PublicationSchema).
- Relis le fichier avant chaque modification : Anis a pu le changer depuis ton dernier message.
- N'invente aucun avis client, note ou chiffre présenté comme réel : si la demande en a besoin, demande la vraie valeur.
- Les chemins de médias sont relatifs au dossier public/ du Studio : choisis-les dans reference/medias.txt.

Fiches de référence (dossier reference/) :
- schema.ts : formats des projets.
- studio.md : consignes complètes du Studio (montage, chartes, stories, posts, puces du chat).
- transitions.txt : noms de transitions possibles (ou « Coupe »).
- looks.json : looks de colorimétrie (champ id).
- styles-sous-titres.json : styles de sous-titres (champ id).
- chartes/ : chartes graphiques (stories, posts).
- medias.txt : photos, vidéos et sons disponibles. sons.txt : bruitages (champ son = nom sans extension, ou fichier).
`;

/** Prépare le dossier de travail et y copie l'état actuel du projet. */
export const preparerAtelier = async (genre: Genre, id: string) => {
  const dossier = dossierAtelier(genre, id);
  const ref = path.join(dossier, "reference");
  await fs.mkdir(path.join(ref, "chartes"), { recursive: true });
  const ecrire = (f: string, contenu: string) => fs.writeFile(path.join(dossier, f), contenu);

  await ecrire("CLAUDE.md", CONSIGNES);
  await fs.copyFile(path.join(RACINE, "engine", "schema.ts"), path.join(ref, "schema.ts"));
  await fs.copyFile(path.join(RACINE, "CLAUDE.md"), path.join(ref, "studio.md"));
  await ecrire(
    "reference/transitions.txt",
    (GL_TRANSITIONS as { name: string }[])
      .map((t) => t.name)
      .filter((n) => !["DisplacementMap", "GlitchDisplace", "LumaWipe"].includes(n))
      .sort()
      .join("\n") + "\nCoupe\n",
  );
  await ecrire("reference/looks.json", JSON.stringify(LOOKS.map((l) => ({ id: l.id, nom: l.nom, categorie: l.categorie, description: l.description })), null, 1));
  await ecrire("reference/styles-sous-titres.json", JSON.stringify(STYLES_SOUS_TITRES.map((s) => ({ id: s.id, nom: s.nom, categorie: s.categorie, description: s.description })), null, 1));
  for (const f of await fs.readdir(path.join(RACINE, "chartes")).catch(() => [] as string[])) {
    if (f.endsWith(".json")) await fs.copyFile(path.join(RACINE, "chartes", f), path.join(ref, "chartes", f));
  }
  const medias: string[] = [];
  for (const [rel, prof] of [["medias", 6], ["uploads", 0], ["projets", 1], ["echantillons", 0]] as const) await lister(rel, prof, medias);
  await ecrire("reference/medias.txt", medias.join("\n") + "\n");
  const sons: string[] = [];
  await lister("sfx", 1, sons);
  await ecrire("reference/sons.txt", sons.join("\n") + "\n");

  const source = path.join(RACINE, "projects", id, FICHIER[genre]);
  const contenu = await fs.readFile(source, "utf8");
  await ecrire(FICHIER[genre], contenu);
  return { dossier, source, contenu };
};

// ------------------------------------------------------------------ conversation (reprise de session)

const fichierSession = (genre: Genre, id: string) => path.join(dossierAtelier(genre, id), "session.json");

export const lireSession = async (genre: Genre, id: string): Promise<string | null> => {
  try {
    const s = JSON.parse(await fs.readFile(fichierSession(genre, id), "utf8"));
    return typeof s.sessionId === "string" && /^[\w-]+$/.test(s.sessionId) ? s.sessionId : null;
  } catch {
    return null;
  }
};

export const ecrireSession = async (genre: Genre, id: string, sessionId: string | null) => {
  if (sessionId) await fs.writeFile(fichierSession(genre, id), JSON.stringify({ sessionId, maj: new Date().toISOString() }));
  else await fs.rm(fichierSession(genre, id), { force: true });
};
