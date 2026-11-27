import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";
export const maxDuration = 3600;

// Versions légères des rushs lourds (proxys) : une copie 960 px, avec une image clé toutes les demi-secondes,
// qui sert à l'aperçu de l'éditeur. L'export utilise toujours l'original. Rangées dans public/medias/.proxies
// (dossier caché : il n'apparaît pas dans la liste des médias).
// GET ?sources=a,b : les proxys déjà prêts. POST { sources, forcer? } : prépare ceux qui manquent (rushs > 1080p,
// ou tous avec forcer).

const PUBLIC = path.join(process.cwd(), "public");
const DOSSIER = path.join(PUBLIC, "medias", ".proxies");
const sourceValide = (s: unknown): s is string => typeof s === "string" && s.length < 400 && !/^[\\/]/.test(s) && !s.split(/[\\/]/).includes("..") && /^[^\u0000-\u001f<>:"|?*\\]+$/u.test(s);

const nomProxy = async (source: string) => {
  const st = await fs.stat(path.join(PUBLIC, source));
  return `${createHash("sha1").update(`${source}|${st.size}|${st.mtimeMs}`).digest("hex").slice(0, 16)}.mp4`;
};

const executer = (cmd: string, args: string[], timeout = 30 * 60 * 1000) =>
  new Promise<{ code: number; sortie: string }>((resolve) =>
    execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => resolve({ code: err ? 1 : 0, sortie: `${stdout}${stderr}` })),
  );

/** Largeur et hauteur de la vidéo (ffprobe). */
const dimensions = async (fichier: string) => {
  const r = await executer("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", fichier], 30000);
  const [w, h] = r.sortie.trim().split(",").map(Number);
  return { w: w || 0, h: h || 0 };
};

const pret = async (source: string) => {
  try {
    const nom = await nomProxy(source);
    await fs.access(path.join(DOSSIER, nom));
    return `medias/.proxies/${nom}`;
  } catch {
    return null;
  }
};

export async function GET(req: Request) {
  const sources = (new URL(req.url).searchParams.get("sources") ?? "").split("|").filter(sourceValide);
  const res: Record<string, string> = {};
  for (const s of sources) {
    const p = await pret(s);
    if (p) res[s] = p;
  }
  return NextResponse.json(res);
}

// un seul calcul à la fois : deux proxys en parallèle étoufferaient le processeur pendant le montage
const g = globalThis as unknown as { __studioProxies?: Promise<unknown> };

export async function POST(req: Request) {
  const c = await req.json();
  const sources = (Array.isArray(c.sources) ? c.sources : []).filter(sourceValide) as string[];
  await fs.mkdir(DOSSIER, { recursive: true });
  const res: Record<string, string> = {};
  const crees: string[] = [];
  for (const s of sources) {
    const deja = await pret(s).catch(() => null);
    if (deja) {
      res[s] = deja;
      continue;
    }
    const fichier = path.join(PUBLIC, s);
    try {
      await fs.access(fichier);
    } catch {
      continue;
    }
    const { w, h } = await dimensions(fichier);
    // inutile pour une vidéo déjà légère (1080p ou moins), sauf si on le demande
    if (!c.forcer && Math.max(w, h) <= 1920) continue;
    const nom = await nomProxy(s);
    const tmp = path.join(DOSSIER, `.${nom}.tmp.mp4`);
    const tache = (g.__studioProxies ?? Promise.resolve()).then(() =>
      executer("ffmpeg", [
        "-v", "error", "-y", "-i", fichier,
        "-vf", "scale='if(gt(iw,ih),960,-2)':'if(gt(iw,ih),-2,960)'",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-g", "15", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", tmp,
      ]),
    );
    g.__studioProxies = tache.catch(() => null);
    const r = await tache;
    if (r.code === 0) {
      await fs.rename(tmp, path.join(DOSSIER, nom));
      res[s] = `medias/.proxies/${nom}`;
      crees.push(s);
    } else {
      await fs.rm(tmp, { force: true });
    }
  }
  return NextResponse.json({ ok: true, proxies: res, crees });
}
