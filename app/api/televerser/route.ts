import { NextResponse } from "next/server";
import { createWriteStream, promises as fs } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { refusGarde } from "../../../lib/garde";
import { DOSSIER_MEDIAS, cheminLibre, nomPropre, sousDossierValide, typeDe } from "../../../lib/medias";

export const dynamic = "force-dynamic";
export const maxDuration = 3600;

// Dépose un fichier dans public/medias (ou un de ses sous-dossiers) et renvoie son chemin.
// Le fichier arrive brut (application/octet-stream), son nom dans l'en-tête x-nom : il est écrit
// sur le disque au fil de l'eau, sans tenir en mémoire. Aucune limite de taille.
export async function POST(req: Request) {
  const refus = refusGarde(req, ["application/octet-stream"]);
  if (refus) return NextResponse.json({ ok: false, erreur: refus }, { status: 403 });

  let nom = "";
  try {
    nom = nomPropre(decodeURIComponent(req.headers.get("x-nom") ?? ""));
  } catch {
    return NextResponse.json({ ok: false, erreur: "Nom de fichier illisible" }, { status: 400 });
  }
  if (!typeDe(nom)) return NextResponse.json({ ok: false, erreur: `« ${nom} » : ce type de fichier n'est pas utilisable au montage (vidéo, photo ou son).` }, { status: 400 });
  const sous = decodeURIComponent(req.headers.get("x-dossier") ?? "");
  if (sous && !sousDossierValide(sous)) return NextResponse.json({ ok: false, erreur: "Dossier invalide" }, { status: 400 });
  if (!req.body) return NextResponse.json({ ok: false, erreur: "Aucun fichier" }, { status: 400 });

  const dossier = path.join(DOSSIER_MEDIAS, sous);
  await fs.mkdir(dossier, { recursive: true });
  const final = await cheminLibre(dossier, nom);
  const temporaire = path.join(dossier, `.${final}.envoi`);
  try {
    await pipeline(Readable.fromWeb(req.body as import("node:stream/web").ReadableStream), createWriteStream(temporaire));
    await fs.rename(temporaire, path.join(dossier, final));
  } catch {
    await fs.rm(temporaire, { force: true });
    return NextResponse.json({ ok: false, erreur: "Envoi interrompu : le fichier n'a pas été gardé." }, { status: 500 });
  }
  const rel = ["medias", ...sous.split(/[\\/]/).filter(Boolean), final].join("/");
  return NextResponse.json({ ok: true, public: rel, disque: path.join("public", ...rel.split("/")) });
}
