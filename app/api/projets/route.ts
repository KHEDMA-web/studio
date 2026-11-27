import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { FICHIERS, PROJETS, ecrireAtomique, genreDe, idValide, instantane, lireVersion, listerVersions, version } from "../../../lib/projets";

export const dynamic = "force-dynamic";

// Gestion des projets, tous genres confondus (montage, publication, modèle).
// GET ?versions=<id> : les versions gardées du projet. GET ?corbeille=1 : les projets supprimés.
// POST { action: "renommer", id, nom } | { action: "dupliquer", id } | { action: "supprimer", id }
//      | { action: "restaurer-corbeille", nom } | { action: "restaurer-version", id, version }
// Supprimer ne détruit rien : le dossier part dans projects/.corbeille, d'où on peut le ressortir.

const CORBEILLE = path.join(PROJETS, ".corbeille");

const slug = (nom: string) =>
  nom.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "projet";

export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  const id = u.get("versions");
  if (id) {
    if (!idValide(id)) return NextResponse.json({ erreur: "id invalide" }, { status: 400 });
    return NextResponse.json(await listerVersions(id));
  }
  if (u.get("corbeille")) {
    const res = [];
    for (const nom of await fs.readdir(CORBEILLE).catch(() => [] as string[])) {
      const dossier = path.join(CORBEILLE, nom);
      for (const f of Object.values(FICHIERS)) {
        try {
          const d = JSON.parse(await fs.readFile(path.join(dossier, f), "utf8"));
          const st = await fs.stat(dossier);
          res.push({ nom, titre: d.nom ?? nom, date: st.mtimeMs });
          break;
        } catch {
          /* fichier suivant */
        }
      }
    }
    return NextResponse.json(res.sort((a, b) => b.date - a.date));
  }
  return NextResponse.json({ erreur: "Requête invalide" }, { status: 400 });
}

export async function POST(req: Request) {
  const c = await req.json();

  if (c.action === "restaurer-corbeille") {
    const nom = String(c.nom ?? "");
    if (!/^[\w-]+$/.test(nom)) return NextResponse.json({ ok: false, erreur: "Requête invalide" }, { status: 400 });
    const id = nom.replace(/--\d{8}-\d{6}$/, "");
    const cible = path.join(PROJETS, id);
    if (await fs.access(cible).then(() => true, () => false)) return NextResponse.json({ ok: false, erreur: "Un projet porte déjà ce nom : renomme ou supprime-le d'abord." });
    await fs.rename(path.join(CORBEILLE, nom), cible);
    return NextResponse.json({ ok: true, id });
  }

  const id = c.id;
  if (!idValide(id)) return NextResponse.json({ ok: false, erreur: "id invalide" }, { status: 400 });
  const genre = await genreDe(id);
  if (!genre) return NextResponse.json({ ok: false, erreur: "Projet introuvable" }, { status: 404 });
  const fichier = path.join(PROJETS, id, FICHIERS[genre]);
  const brut = await fs.readFile(fichier, "utf8");

  if (c.action === "renommer") {
    const nom = String(c.nom ?? "").trim().slice(0, 120);
    if (!nom) return NextResponse.json({ ok: false, erreur: "Nom vide" }, { status: 400 });
    const d = JSON.parse(brut);
    d.nom = nom;
    const contenu = genre === "modele" ? `${JSON.stringify(d, null, 2)}\n` : `${JSON.stringify(d, null, 1)}\n`;
    await ecrireAtomique(fichier, contenu);
    return NextResponse.json({ ok: true, version: version(contenu) });
  }

  if (c.action === "dupliquer") {
    const d = JSON.parse(brut);
    const nom = `${d.nom ?? id} (copie)`;
    const nouvelId = `${slug(nom)}-${Date.now().toString(36).slice(-4)}`;
    d.id = nouvelId;
    d.nom = nom;
    await ecrireAtomique(path.join(PROJETS, nouvelId, FICHIERS[genre]), genre === "modele" ? `${JSON.stringify(d, null, 2)}\n` : `${JSON.stringify(d, null, 1)}\n`);
    // les fichiers annexes (mots.json…) suivent ; pas l'historique ni le cache
    for (const f of await fs.readdir(path.join(PROJETS, id))) {
      if (f.startsWith(".") || f === FICHIERS[genre]) continue;
      const st = await fs.stat(path.join(PROJETS, id, f));
      if (st.isFile()) await fs.copyFile(path.join(PROJETS, id, f), path.join(PROJETS, nouvelId, f));
    }
    return NextResponse.json({ ok: true, id: nouvelId, genre });
  }

  if (c.action === "supprimer") {
    await fs.mkdir(CORBEILLE, { recursive: true });
    const d = new Date();
    const p2 = (n: number) => String(n).padStart(2, "0");
    const date = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
    await fs.rename(path.join(PROJETS, id), path.join(CORBEILLE, `${id}--${date}`));
    return NextResponse.json({ ok: true });
  }

  if (c.action === "restaurer-version") {
    let contenu: string;
    try {
      contenu = await lireVersion(id, String(c.version ?? ""));
      JSON.parse(contenu);
    } catch {
      return NextResponse.json({ ok: false, erreur: "Version introuvable ou abîmée" }, { status: 404 });
    }
    // l'état actuel est gardé avant d'être remplacé : on peut revenir en arrière
    await instantane(id, genre, brut, 0, "avant-restauration");
    await ecrireAtomique(fichier, contenu);
    return NextResponse.json({ ok: true, version: version(contenu) });
  }

  return NextResponse.json({ ok: false, erreur: "Action inconnue" }, { status: 400 });
}
