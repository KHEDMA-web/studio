import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";
export const maxDuration = 1800;

// Fabrique de nouveaux médias à partir d'un rush, avec ffmpeg, rangés à côté de l'original dans public/medias :
// POST { action: "figer", source, t }             → l'image du rush à l'instant t (PNG) : un arrêt sur image.
// POST { action: "inverser", source, entree, duree } → le passage lu à l'envers (MP4, son inversé aussi).

const PUBLIC = path.join(process.cwd(), "public");
const sourceValide = (s: unknown): s is string => typeof s === "string" && s.length < 400 && !/^[\\/]/.test(s) && !s.split(/[\\/]/).includes("..") && /^[^\u0000-\u001f<>:"|?*\\]+$/u.test(s);
const nombre = (x: unknown, min: number, max: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : null);

const ffmpeg = (args: string[], signal: AbortSignal) =>
  new Promise<{ code: number; texte: string }>((resolve) =>
    execFile("ffmpeg", args, { windowsHide: true, timeout: 30 * 60 * 1000, signal }, (err, _o, e) => resolve({ code: err ? 1 : 0, texte: String(e || err?.message || "") })),
  );

const dossierDe = (source: string) => (path.dirname(source).startsWith("medias") ? path.dirname(source) : "medias/plans-fabriques").replace(/\\/g, "/");
const base = (source: string) => path.basename(source).replace(/\.[^.]+$/, "");
const horodatage = (t: number) => t.toFixed(2).replace(".", ",");

export async function POST(req: Request) {
  const c = await req.json().catch(() => ({}));
  if (!sourceValide(c.source)) return NextResponse.json({ ok: false, erreur: "Requête invalide" }, { status: 400 });
  const source = c.source as string;
  const entree = path.join(PUBLIC, source);
  try {
    await fs.access(entree);
  } catch {
    return NextResponse.json({ ok: false, erreur: `Fichier introuvable : ${source}` }, { status: 404 });
  }

  if (c.action === "figer") {
    const t = nombre(c.t, 0, 24 * 3600);
    if (t === null) return NextResponse.json({ ok: false, erreur: "Instant invalide" }, { status: 400 });
    const rel = `${dossierDe(source)}/${base(source)} (image ${horodatage(t)} s).png`;
    const sortie = path.join(PUBLIC, rel);
    await fs.mkdir(path.dirname(sortie), { recursive: true });
    // -ss avant -i : recherche rapide, puis image exacte
    const r = await ffmpeg(["-v", "error", "-y", "-ss", String(t), "-i", entree, "-frames:v", "1", sortie], req.signal);
    if (r.code !== 0) return NextResponse.json({ ok: false, erreur: r.texte.slice(-300) });
    return NextResponse.json({ ok: true, fichier: rel });
  }

  if (c.action === "inverser") {
    const debut = nombre(c.entree, 0, 24 * 3600) ?? 0;
    const duree = nombre(c.duree, 0.1, 120);
    if (duree === null) return NextResponse.json({ ok: false, erreur: "Durée invalide (120 s au plus)" }, { status: 400 });
    const rel = `${dossierDe(source)}/${base(source)} (envers ${horodatage(debut)}-${horodatage(debut + duree)} s).mp4`;
    const sortie = path.join(PUBLIC, rel);
    await fs.mkdir(path.dirname(sortie), { recursive: true });
    const commun = ["-v", "error", "-y", "-ss", String(debut), "-t", String(duree), "-i", entree];
    const video = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart"];
    let r = await ffmpeg([...commun, "-vf", "reverse", "-af", "areverse", ...video, "-c:a", "aac", "-b:a", "192k", sortie], req.signal);
    // rush sans piste son : on inverse l'image seule
    if (r.code !== 0 && !req.signal.aborted) {
      r = await ffmpeg([...commun, "-vf", "reverse", "-an", ...video, sortie], req.signal);
    }
    if (r.code !== 0) {
      await fs.rm(sortie, { force: true });
      return NextResponse.json({ ok: false, erreur: r.texte.slice(-300) });
    }
    return NextResponse.json({ ok: true, fichier: rel });
  }

  return NextResponse.json({ ok: false, erreur: "Action inconnue" }, { status: 400 });
}
