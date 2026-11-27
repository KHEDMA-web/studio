import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { ENV_PYTHON, PYTHON } from "../../../lib/outil";

export const dynamic = "force-dynamic";

// Ce qui est vraiment installé sur la machine : les pages Réglages et Son grisent les moteurs absents
// (avant, choisir WhisperX ou Demucs non installés menait droit à une erreur) et signalent
// les modèles Whisper pas encore téléchargés (le premier usage télécharge 0,15 à 3 Go sans prévenir).

type Installes = {
  python: boolean;
  modules: Record<string, boolean>;
  whisper: Record<string, boolean>; // modèle faster-whisper déjà téléchargé ?
  ffmpeg: boolean;
};

const MODULES = ["faster_whisper", "whisperx", "demucs", "auto_editor", "scenedetect", "earshot"];
const MODELES = ["base", "small", "medium", "large-v3"];

const g = globalThis as unknown as { __studioInstalles?: { t: number; v: Installes } };

const verifier = () =>
  new Promise<Installes>((resolve) => {
    const code = `import importlib.util, json, shutil; print(json.dumps({"modules": {m: importlib.util.find_spec(m) is not None for m in ${JSON.stringify(MODULES)}}, "ffmpeg": shutil.which("ffmpeg") is not None}))`;
    execFile(PYTHON, ["-c", code], { env: ENV_PYTHON, timeout: 20000, windowsHide: true }, async (err, stdout) => {
      let modules: Record<string, boolean> = Object.fromEntries(MODULES.map((m) => [m, false]));
      let ffmpeg = false;
      let python = false;
      if (!err) {
        try {
          const j = JSON.parse(stdout.trim().split("\n").pop() ?? "{}");
          modules = j.modules;
          ffmpeg = j.ffmpeg;
          python = true;
        } catch {
          /* sortie illisible : on considère que rien n'est là */
        }
      }
      const cache = process.env.HF_HUB_CACHE ?? path.join(process.env.HF_HOME ?? path.join(os.homedir(), ".cache", "huggingface"), "hub");
      const presents = await fs.readdir(cache).catch(() => [] as string[]);
      const whisper = Object.fromEntries(MODELES.map((m) => [m, presents.includes(`models--Systran--faster-whisper-${m}`)]));
      resolve({ python, modules, whisper, ffmpeg });
    });
  });

export async function GET(req: Request) {
  const forcer = new URL(req.url).searchParams.get("forcer");
  if (!forcer && g.__studioInstalles && Date.now() - g.__studioInstalles.t < 5 * 60 * 1000) return NextResponse.json(g.__studioInstalles.v);
  const v = await verifier();
  g.__studioInstalles = { t: Date.now(), v };
  return NextResponse.json(v);
}
