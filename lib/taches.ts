import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";
import path from "node:path";
import { ENV_PYTHON, PYTHON, RACINE } from "./outil";

// Exports en tâche de fond : l'export tourne à côté du serveur, la page suit son avancement et peut l'arrêter.
// Plus de limite de 15 minutes : une vidéo longue va au bout.

export type EtatTache = "en-cours" | "fini" | "erreur" | "annule";
export type Tache = {
  id: string;
  genre: "montage" | "publication" | "modele";
  cible: string; // id du projet
  etat: EtatTache;
  progression: number; // 0..1
  etape: string;
  reste: string | null;
  fichiers: string[]; // chemins publics (/exports/…)
  erreur: string | null;
  debut: number;
  fin: number | null;
};

type Interne = Tache & { proc: ChildProcess | null; journal: string[] };

// gardé sur globalThis : le rechargement à chaud du serveur de développement ne perd pas les tâches en cours
const g = globalThis as unknown as { __studioTaches?: Map<string, Interne> };
const TACHES = (g.__studioTaches ??= new Map<string, Interne>());

const publique = (t: Interne): Tache => {
  const { proc: _proc, journal: _journal, ...reste } = t;
  void _proc;
  void _journal;
  return reste;
};

const versPublic = (f: string) => "/" + path.relative(path.join(RACINE, "public"), path.resolve(RACINE, f)).split(path.sep).join("/");

export const listerTaches = () => [...TACHES.values()].sort((a, b) => b.debut - a.debut).slice(0, 20).map(publique);
export const lireTache = (id: string) => {
  const t = TACHES.get(id);
  return t ? publique(t) : null;
};

export const lancerExport = (o: { genre: "montage" | "publication" | "modele"; cible: string; whatsapp?: boolean; imagesSeules?: boolean; composition?: string }): Tache => {
  // un seul export à la fois pour un même projet
  const deja = [...TACHES.values()].find((t) => t.genre === o.genre && t.cible === o.cible && t.etat === "en-cours");
  if (deja) return publique(deja);

  // chaque export garde sa date : le précédent n'est plus écrasé (public/exports/<projet>/<projet>-2026-11-27-1642.mp4)
  const d = new Date();
  const p2 = (n: number) => String(n).padStart(2, "0");
  const date = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  const video = `public/exports/${o.cible}/${o.cible}-${date}.mp4`;
  const args =
    o.genre === "montage"
      ? ["montage", "--projet", `projects/${o.cible}/projet.json`, "-o", video, ...(o.whatsapp ? ["--whatsapp"] : [])]
      : o.genre === "modele"
        ? [o.composition ?? "barbacane-keynote", "--modele", `projects/${o.cible}/modele.json`, "-o", video, ...(o.whatsapp ? ["--whatsapp"] : [])]
        : ["publication", "--publication", `projects/${o.cible}/publication.json`, "-o", `public/exports/${o.cible}/${date}`, ...(o.imagesSeules ? ["--images-seules"] : [])];
  const t: Interne = {
    id: `${o.cible}-${Date.now().toString(36)}`,
    genre: o.genre,
    cible: o.cible,
    etat: "en-cours",
    progression: 0,
    etape: "démarrage",
    reste: null,
    fichiers: [],
    erreur: null,
    debut: Date.now(),
    fin: null,
    proc: null,
    journal: [],
  };
  TACHES.set(t.id, t);

  // groupe de processus à part (hors Windows) pour pouvoir arrêter aussi le rendu Remotion lancé par Python
  const proc = spawn(PYTHON, [path.join(RACINE, "outils", "exporter.py"), ...args, "--progression"], {
    cwd: RACINE,
    detached: process.platform !== "win32",
    windowsHide: true,
    env: ENV_PYTHON,
  });
  t.proc = proc;
  createInterface({ input: proc.stdout! }).on("line", (ligne) => {
    try {
      const j = JSON.parse(ligne);
      if (typeof j.progression === "number") {
        t.progression = j.progression;
        t.etape = j.etape ?? t.etape;
        t.reste = j.reste ?? null;
      } else if (j.ok) {
        t.fichiers = (j.fichiers ?? [j.fichier]).filter(Boolean).map(versPublic);
        if (o.whatsapp && o.genre !== "publication") t.fichiers.push(versPublic(video.replace(/\.mp4$/, "_whatsapp.mp4")));
      }
    } catch {
      t.journal = [...t.journal, ligne].slice(-40);
    }
  });
  createInterface({ input: proc.stderr! }).on("line", (ligne) => {
    t.journal = [...t.journal, ligne].slice(-40);
  });
  proc.on("error", (e) => {
    t.etat = "erreur";
    t.erreur = `Python introuvable (${e.message}). Installe Python 3.10+ ou règle STUDIO_PYTHON.`;
    t.fin = Date.now();
  });
  proc.on("close", (code) => {
    t.proc = null;
    t.fin = Date.now();
    if (t.etat === "annule") return;
    if (code === 0 && t.fichiers.length) {
      t.etat = "fini";
      t.progression = 1;
      t.etape = "terminé";
    } else {
      t.etat = "erreur";
      t.erreur = t.journal.filter((l) => !l.startsWith("Traceback") && !l.startsWith("  ")).slice(-8).join("\n") || `L'export s'est arrêté (code ${code}).`;
    }
  });
  return publique(t);
};

export const annulerTache = (id: string) => {
  const t = TACHES.get(id);
  if (!t || t.etat !== "en-cours") return t ? publique(t) : null;
  t.etat = "annule";
  t.etape = "annulé";
  const pid = t.proc?.pid;
  if (pid) {
    try {
      // Windows : taskkill arrête aussi les processus enfants (rendu Remotion, ffmpeg)
      if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true });
      else process.kill(-pid, "SIGTERM");
    } catch {
      t.proc?.kill();
    }
  }
  return publique(t);
};
