import { NextResponse } from "next/server";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";
export const maxDuration = 1800;

// Le son des médias, calculé par ffmpeg sur le serveur (rien n'est chargé en entier dans le navigateur) :
// GET ?onde=<source> : la forme d'onde (100 points par seconde), gardée en cache.
// POST { action: "nettoyer", source, force: "leger" | "fort" } : une voix propre (bruit de fond retiré, graves parasites
//   coupés, voix compressée et mise à niveau). Pour une vidéo, l'image est recopiée telle quelle (rapide).

const RACINE = process.cwd();
const PUBLIC = path.join(RACINE, "public");
const CACHE = path.join(RACINE, ".studio", "ondes");
const sourceValide = (s: unknown): s is string => typeof s === "string" && s.length < 400 && !/^[\\/]/.test(s) && !s.split(/[\\/]/).includes("..") && /^[^\u0000-\u001f<>:"|?*\\]+$/u.test(s);

/** Lit tout le son en 2000 échantillons par seconde (mono, 16 bits) et garde le pic de chaque centième de seconde. */
const calculerOnde = (fichier: string) =>
  new Promise<{ pics: number[]; parSeconde: number; duree: number }>((resolve, reject) => {
    const p = spawn("ffmpeg", ["-v", "error", "-i", fichier, "-vn", "-ac", "1", "-ar", "2000", "-f", "s16le", "-"], { windowsHide: true });
    const morceaux: Buffer[] = [];
    p.stdout.on("data", (c: Buffer) => morceaux.push(c));
    p.on("error", reject);
    p.on("close", () => {
      const b = Buffer.concat(morceaux);
      const n = Math.floor(b.length / 2);
      const pas = 20; // 2000 / 100
      const pics: number[] = [];
      for (let i = 0; i < n; i += pas) {
        let m = 0;
        for (let k = i; k < Math.min(n, i + pas); k++) m = Math.max(m, Math.abs(b.readInt16LE(k * 2)));
        pics.push(Math.round((m / 32768) * 1000) / 1000);
      }
      resolve({ pics, parSeconde: 100, duree: n / 2000 });
    });
  });

export async function GET(req: Request) {
  const source = new URL(req.url).searchParams.get("onde");
  if (!sourceValide(source)) return NextResponse.json({ erreur: "source invalide" }, { status: 400 });
  const fichier = path.join(PUBLIC, source);
  let st;
  try {
    st = await fs.stat(fichier);
  } catch {
    return NextResponse.json({ erreur: "introuvable" }, { status: 404 });
  }
  const cle = createHash("sha1").update(`${source}|${st.size}|${st.mtimeMs}`).digest("hex").slice(0, 16);
  const cache = path.join(CACHE, `${cle}.json`);
  try {
    return new NextResponse(await fs.readFile(cache, "utf8"), { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=3600" } });
  } catch {
    /* pas encore calculée */
  }
  try {
    const o = await calculerOnde(fichier);
    await fs.mkdir(CACHE, { recursive: true });
    const texte = JSON.stringify(o);
    await fs.writeFile(cache, texte);
    return new NextResponse(texte, { headers: { "Content-Type": "application/json" } });
  } catch {
    return NextResponse.json({ erreur: "son illisible" }, { status: 500 });
  }
}

const FILTRES = {
  // passe-haut (souffle, ventilation), réduction de bruit, compression douce, niveau des réseaux
  leger: "highpass=f=80,afftdn=nr=10:nf=-30,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120:makeup=2,loudnorm=I=-16:TP=-1.5:LRA=9",
  fort: "highpass=f=100,lowpass=f=12000,afftdn=nr=20:nf=-25:tn=1,deesser=i=0.3,acompressor=threshold=-22dB:ratio=3.5:attack=5:release=90:makeup=3,loudnorm=I=-16:TP=-1.5:LRA=7",
};

export async function POST(req: Request) {
  const c = await req.json();
  if (c.action !== "nettoyer" || !sourceValide(c.source)) return NextResponse.json({ ok: false, erreur: "Requête invalide" }, { status: 400 });
  const force = c.force === "fort" ? "fort" : "leger";
  const source = c.source as string;
  const entree = path.join(PUBLIC, source);
  try {
    await fs.access(entree);
  } catch {
    return NextResponse.json({ ok: false, erreur: `Fichier introuvable : ${source}` }, { status: 404 });
  }
  const video = /\.(mp4|mov|m4v|mkv|webm)$/i.test(source);
  const dossier = path.dirname(source).startsWith("medias") ? path.dirname(source) : "medias/voix-nettoyees";
  const base = path.basename(source).replace(/\.[^.]+$/, "").replace(/ \(voix (propre|très propre)\)$/, "");
  const nom = `${base} (voix ${force === "fort" ? "très propre" : "propre"})${video ? ".mp4" : ".wav"}`;
  const sortieRel = `${dossier}/${nom}`.replace(/\\/g, "/");
  const sortie = path.join(PUBLIC, sortieRel);
  await fs.mkdir(path.dirname(sortie), { recursive: true });
  const args = video
    ? ["-v", "error", "-y", "-i", entree, "-map", "0:v:0", "-map", "0:a:0", "-c:v", "copy", "-af", FILTRES[force], "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", sortie]
    : ["-v", "error", "-y", "-i", entree, "-af", FILTRES[force], "-ar", "48000", sortie];
  const r = await new Promise<{ code: number; texte: string }>((resolve) =>
    execFile("ffmpeg", args, { windowsHide: true, timeout: 30 * 60 * 1000, signal: req.signal }, (err, _o, e) => resolve({ code: err ? 1 : 0, texte: String(e || err?.message || "") })),
  );
  if (r.code !== 0) {
    await fs.rm(sortie, { force: true });
    return NextResponse.json({ ok: false, erreur: r.texte.includes("Stream map") ? "Ce fichier n'a pas de son." : r.texte.slice(-400) });
  }
  return NextResponse.json({ ok: true, fichier: sortieRel });
}
