import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { TemplateSchema } from "../../../engine/schema";
import { enregistrerProjet } from "../../../lib/projets";

export const dynamic = "force-dynamic";

// Les modèles de motion design (dossier templates/) et les projets fabriqués à partir d'eux.
// Un projet-modèle est une copie complète du template, dans projects/<id>/modele.json :
// on peut donc changer ses textes sans jamais abîmer le modèle d'origine.

const racine = () => process.cwd();
const sur = (id: string) => /^[\w-]+$/.test(id);

type Modele = { id: string; nom: string; duree: number; format: { largeur: number; hauteur: number; fps: number }; vignette: string | null };

async function listerModeles(): Promise<Modele[]> {
  const dossier = path.join(racine(), "templates");
  let noms: string[] = [];
  try {
    noms = (await fs.readdir(dossier, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return [];
  }
  const res: Modele[] = [];
  for (const nom of noms) {
    try {
      const t = JSON.parse(await fs.readFile(path.join(dossier, nom, "template.json"), "utf8"));
      let vignette: string | null = null;
      try {
        await fs.access(path.join(racine(), "public", "templates", nom, "vignette.jpg"));
        vignette = `/templates/${nom}/vignette.jpg`;
      } catch {
        /* pas de vignette */
      }
      res.push({ id: t.id ?? nom, nom: t.nom ?? nom, duree: t.format?.duree ?? 0, format: t.format, vignette });
    } catch {
      /* modèle abîmé : on l'ignore */
    }
  }
  return res;
}

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json(await listerModeles());
  if (!sur(id)) return NextResponse.json({ erreur: "identifiant invalide" }, { status: 400 });
  try {
    const brut = await fs.readFile(path.join(racine(), "projects", id, "modele.json"), "utf8");
    return NextResponse.json(JSON.parse(brut));
  } catch {
    return NextResponse.json({ erreur: "projet inconnu" }, { status: 404 });
  }
}

export async function POST(req: Request) {
  const c = await req.json();

  if (c.action === "creer") {
    const modele = String(c.modele ?? "");
    const nom = String(c.nom ?? "").trim();
    if (!sur(modele) || !nom) return NextResponse.json({ erreur: "Requête invalide" }, { status: 400 });
    let t: Record<string, unknown>;
    try {
      t = JSON.parse(await fs.readFile(path.join(racine(), "templates", modele, "template.json"), "utf8"));
    } catch {
      return NextResponse.json({ erreur: "modèle inconnu" }, { status: 404 });
    }
    const slug = nom.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "modele";
    const id = `${slug}-${Date.now().toString(36).slice(-4)}`;
    const projet = { ...t, id, nom, modele };
    const dossier = path.join(racine(), "projects", id);
    await fs.mkdir(dossier, { recursive: true });
    await fs.writeFile(path.join(dossier, "modele.json"), `${JSON.stringify(projet, null, 2)}\n`, "utf8");
    return NextResponse.json({ ok: true, id });
  }

  if (c.action === "enregistrer") {
    const p = c.projet;
    if (!p || typeof p.id !== "string" || !sur(p.id)) return NextResponse.json({ erreur: "Requête invalide" }, { status: 400 });
    const dossier = path.join(racine(), "projects", p.id);
    try {
      await fs.access(path.join(dossier, "modele.json"));
    } catch {
      return NextResponse.json({ erreur: "projet inconnu" }, { status: 404 });
    }
    // même contrôle que pour le chat : un modèle abîmé ne doit jamais être écrit
    const v = TemplateSchema.safeParse(p);
    if (!v.success) return NextResponse.json({ ok: false, erreur: v.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} : ${i.message}`).join(" ; ") }, { status: 400 });
    await enregistrerProjet(p.id, "modele", `${JSON.stringify(p, null, 2)}\n`);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ erreur: "action inconnue" }, { status: 400 });
}
