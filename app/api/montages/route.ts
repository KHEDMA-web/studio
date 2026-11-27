import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { ProjetMontageSchema, type Mot, type ProjetMontage } from "../../../engine/schema";
import { listerMedias } from "../../../lib/medias";
import { lancerOutil } from "../../../lib/outil";
import { PROJETS, enregistrerProjet, idValide, version } from "../../../lib/projets";

export const dynamic = "force-dynamic";
export const maxDuration = 900;
const PUBLIC = path.join(process.cwd(), "public");

// un chemin de média doit rester dans public/ : chemin relatif, sans « .. », sans caractère interdit par Windows
// (les noms rangés à la main dans medias/ gardent leurs accents, espaces, #, parenthèses…)
const sourceValide = (s: unknown): s is string =>
  typeof s === "string" && s.length < 400 && !/^[\\/]/.test(s) && !s.split(/[\\/]/).includes("..") && /^[^\u0000-\u001f<>:"|?*\\]+$/u.test(s);
const local = (req: Request) => ["localhost", "127.0.0.1", "[::1]"].includes((req.headers.get("host") ?? "").split(":")[0]);

/** Les fichiers dont le projet a besoin et qui n'existent plus (renommés, déplacés, effacés),
 *  avec, pour chacun, les fichiers du même nom trouvés ailleurs dans public/ (pour le retrouver d'un clic). */
async function manquants(id: string) {
  const p = JSON.parse(await fs.readFile(path.join(PROJETS, id, "projet.json"), "utf8")) as ProjetMontage;
  const besoins = new Map<string, string[]>();
  const noter = (chemin: string | undefined, ou: string) => {
    if (!chemin) return;
    besoins.set(chemin, [...(besoins.get(chemin) ?? []), ou]);
  };
  p.clips.forEach((c, i) => noter(c.source, `plan ${i + 1}`));
  (p.incrustations ?? []).forEach((c, i) => noter(c.source, `B-roll ${i + 1}`));
  noter(p.voix?.fichier, "voix");
  noter(p.musique?.fichier, "musique");
  (p.bruitages ?? []).forEach((b) => noter(b.fichier ?? `sfx/${b.son}.wav`, `bruitage ${b.son}`));
  const absents: { chemin: string; ou: string[]; candidats: string[] }[] = [];
  let tous: string[] | null = null;
  for (const [chemin, ou] of besoins) {
    try {
      await fs.access(path.join(PUBLIC, chemin));
      continue;
    } catch {
      /* introuvable */
    }
    tous ??= (await listerMedias()).map((m) => m.chemin);
    const nom = chemin.split("/").pop()!.toLowerCase();
    const tige = nom.replace(/\.[^.]+$/, "");
    const candidats = tous.filter((c) => c.split("/").pop()!.toLowerCase() === nom);
    // sinon, même nom sans l'extension (fichier reconverti : .mov → .mp4)
    if (!candidats.length) candidats.push(...tous.filter((c) => c.split("/").pop()!.toLowerCase().replace(/\.[^.]+$/, "") === tige));
    absents.push({ chemin, ou, candidats: candidats.slice(0, 5) });
  }
  return absents;
}

// GET : liste des projets de montage (ou un seul avec ?id=, sa version dans l'en-tête X-Version).
// ?manquants=<id> : les fichiers dont le projet a besoin et qu'on ne trouve plus.
export async function GET(req: Request) {
  const m = new URL(req.url).searchParams.get("manquants");
  if (m) {
    if (!idValide(m)) return NextResponse.json({ erreur: "id invalide" }, { status: 400 });
    try {
      return NextResponse.json(await manquants(m));
    } catch {
      return NextResponse.json([]);
    }
  }
  const id = new URL(req.url).searchParams.get("id");
  if (id) {
    if (!idValide(id)) return NextResponse.json({ erreur: "id invalide" }, { status: 400 });
    let brut: string;
    try {
      brut = await fs.readFile(path.join(PROJETS, id, "projet.json"), "utf8");
    } catch {
      return NextResponse.json({ erreur: "projet introuvable" }, { status: 404 });
    }
    try {
      return NextResponse.json(JSON.parse(brut), { headers: { "X-Version": version(brut) } });
    } catch {
      return NextResponse.json({ erreur: "projet.json est abîmé : restaure une version (dossier .historique)." }, { status: 500 });
    }
  }
  const liste = [];
  for (const d of (await fs.readdir(PROJETS, { withFileTypes: true })).filter((x) => x.isDirectory() && !x.name.startsWith("."))) {
    try {
      const p = JSON.parse(await fs.readFile(path.join(PROJETS, d.name, "projet.json"), "utf8"));
      const st = await fs.stat(path.join(PROJETS, d.name, "projet.json"));
      liste.push({ id: p.id, nom: p.nom, clips: p.clips?.length ?? 0, modifie: st.mtimeMs });
    } catch {
      /* pas un projet de montage */
    }
  }
  return NextResponse.json(liste.sort((a, b) => b.modifie - a.modifie));
}

// POST : { action: "enregistrer", projet, version?, forcer? }
//        | { action: "transcrire", id, source, moteur?, confirmer? }
//        | { action: "segments", id, source, mode: "plans" | "silences" }
export async function POST(req: Request) {
  const corps = await req.json();
  const action = corps.action ?? "enregistrer";

  if (action === "enregistrer") {
    const r = ProjetMontageSchema.safeParse(corps.projet);
    if (!r.success) return NextResponse.json({ ok: false, erreur: r.error.issues.map((i) => `${i.path.join(".")} : ${i.message}`).join("\n") }, { status: 400 });
    if (!idValide(r.data.id)) return NextResponse.json({ ok: false, erreur: "id invalide (lettres, chiffres, tirets)" }, { status: 400 });
    const res = await enregistrerProjet(r.data.id, "montage", JSON.stringify(r.data, null, 1) + "\n", corps.version ?? null, Boolean(corps.forcer));
    if (!res.ok) return NextResponse.json({ ok: false, conflit: true, erreur: "Le projet a été modifié ailleurs (autre onglet ou chat) depuis que tu l'as ouvert." }, { status: 409 });
    return NextResponse.json(res);
  }

  // les actions suivantes lancent des outils Python : Studio local uniquement
  if (!local(req)) return NextResponse.json({ ok: false, erreur: "Studio local uniquement" }, { status: 403 });
  const { id, source } = corps;
  if (!idValide(id) || !sourceValide(source)) return NextResponse.json({ ok: false, erreur: "Requête invalide" }, { status: 400 });
  let st;
  try {
    st = await fs.stat(path.join(PUBLIC, source));
  } catch {
    return NextResponse.json({ ok: false, erreur: `Fichier introuvable : ${source}` }, { status: 404 });
  }
  const entree = path.join("public", source);
  // les résultats sont gardés par fichier : retranscrire le même rush ne relance pas Whisper
  const cle = createHash("sha1").update(`${source}|${st.size}|${st.mtimeMs}`).digest("hex").slice(0, 12);
  const cache = path.join("projects", id, ".cache");
  await fs.mkdir(path.join(process.cwd(), cache), { recursive: true });

  if (action === "transcrire") {
    const moteur = typeof corps.moteur === "string" && /^[a-z]+$/.test(corps.moteur) ? corps.moteur : "";
    const sortie = path.join(cache, `mots-${cle}${moteur ? `-${moteur}` : ""}.json`);
    try {
      const mots = JSON.parse(await fs.readFile(path.join(process.cwd(), sortie), "utf8")) as Mot[];
      return NextResponse.json({ ok: true, mots, cache: true });
    } catch {
      /* pas encore transcrit */
    }
    const args = [entree, "-o", sortie];
    if (moteur) args.push("--moteur", moteur);
    if (corps.confirmer) args.push("--confirmer");
    const r = await lancerOutil("transcrire", args, { signal: req.signal });
    if (r.arrete) return NextResponse.json({ ok: false, arrete: true, erreur: "Arrêté." });
    if (r.code !== 0) return NextResponse.json({ ok: false, code: r.code, json: r.json, erreur: r.texte.slice(-1200) });
    const mots = JSON.parse(await fs.readFile(path.join(process.cwd(), sortie), "utf8")) as Mot[];
    return NextResponse.json({ ok: true, mots });
  }

  if (action === "segments") {
    const mode = corps.mode === "silences" ? "silences" : "plans";
    const sortie = path.join(cache, `${mode}-${cle}.json`);
    try {
      const segments = JSON.parse(await fs.readFile(path.join(process.cwd(), sortie), "utf8"));
      return NextResponse.json({ ok: true, segments, cache: true });
    } catch {
      /* pas encore calculé */
    }
    const r = await lancerOutil("montage", [mode, entree, "-o", sortie], { signal: req.signal });
    if (r.arrete) return NextResponse.json({ ok: false, arrete: true, erreur: "Arrêté." });
    if (r.code !== 0) return NextResponse.json({ ok: false, erreur: r.texte.slice(-1200) });
    const segments = JSON.parse(await fs.readFile(path.join(process.cwd(), sortie), "utf8")) as { debut: number; fin: number }[];
    return NextResponse.json({ ok: true, segments });
  }

  return NextResponse.json({ ok: false, erreur: "Action inconnue" }, { status: 400 });
}
