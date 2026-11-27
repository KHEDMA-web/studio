import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { PublicationSchema } from "../../../engine/schema";
import { enregistrerProjet } from "../../../lib/projets";

export const dynamic = "force-dynamic";
const PROJETS = path.join(process.cwd(), "projects");

// GET : liste des publications (ou une seule avec ?id=). POST : enregistre une publication validée.
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (id) {
    if (!/^[\w-]+$/.test(id)) return NextResponse.json({ erreur: "id invalide" }, { status: 400 });
    try {
      const brut = await fs.readFile(path.join(PROJETS, id, "publication.json"), "utf8");
      return NextResponse.json(JSON.parse(brut));
    } catch {
      return NextResponse.json({ erreur: "publication introuvable" }, { status: 404 });
    }
  }
  const dossiers = await fs.readdir(PROJETS, { withFileTypes: true });
  const liste = [];
  for (const d of dossiers.filter((x) => x.isDirectory() && !x.name.startsWith("."))) {
    try {
      const p = JSON.parse(await fs.readFile(path.join(PROJETS, d.name, "publication.json"), "utf8"));
      liste.push({ id: p.id, nom: p.nom, type: p.type, format: p.format, charte: p.charte });
    } catch {
      /* pas une publication */
    }
  }
  return NextResponse.json(liste);
}

export async function POST(req: Request) {
  const r = PublicationSchema.safeParse(await req.json());
  if (!r.success) return NextResponse.json({ ok: false, erreur: r.error.issues.map((i) => `${i.path.join(".")} : ${i.message}`).join("\n") }, { status: 400 });
  if (!/^[\w-]+$/.test(r.data.id)) return NextResponse.json({ ok: false, erreur: "id invalide (lettres, chiffres, tirets)" }, { status: 400 });
  await enregistrerProjet(r.data.id, "publication", JSON.stringify(r.data, null, 1) + "\n");
  return NextResponse.json({ ok: true, chemin: `projects/${r.data.id}/publication.json` });
}
