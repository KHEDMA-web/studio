import { promises as fs } from "node:fs";
import path from "node:path";

// Même fichier que outils/reglages.py : .studio/reglages.json, exclu de git.
const FICHIER = path.join(process.cwd(), ".studio", "reglages.json");

export const DEFAUTS = {
  elevenlabs: { cle: "", voixParDefaut: "", modeleVoix: "eleven_v3", modeleTranscription: "scribe_v2" },
  transcription: { moteur: "local", modeleLocal: "small", langue: "fr" },
  separation: { moteur: "local" },
  bruitages: { moteur: "earshot" },
  openverse: { usageCommercial: true },
};
export type Reglages = typeof DEFAUTS;

export const lireReglages = async (): Promise<Reglages> => {
  let data: Partial<Record<keyof Reglages, Record<string, unknown>>> = {};
  try {
    data = JSON.parse(await fs.readFile(FICHIER, "utf8"));
  } catch {
    data = {};
  }
  const res = structuredClone(DEFAUTS) as Reglages;
  for (const k of Object.keys(DEFAUTS) as (keyof Reglages)[]) Object.assign(res[k], data[k] ?? {});
  return res;
};

export const ecrireReglages = async (maj: Partial<Record<keyof Reglages, Record<string, unknown>>>) => {
  const actuel = await lireReglages();
  for (const k of Object.keys(maj) as (keyof Reglages)[]) Object.assign(actuel[k], maj[k]);
  await fs.mkdir(path.dirname(FICHIER), { recursive: true });
  await fs.writeFile(FICHIER, JSON.stringify(actuel, null, 2) + "\n", { mode: 0o600 });
  return actuel;
};

export const masquer = (cle: string) => (cle.length > 10 ? `${cle.slice(0, 4)}…${cle.slice(-4)}` : cle ? "…" : "");
