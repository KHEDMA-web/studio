import { NextResponse } from "next/server";
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { DOSSIER_MEDIAS, RACINE_PUBLIC, listerMedias, sousDossierValide, typeDe } from "../../../lib/medias";

export const dynamic = "force-dynamic";

// GET sans paramètre : photos pour les gabarits (stories, posts).
// GET ?tout=1 : tous les médias utilisables au montage (dossier medias/ d'abord), avec leur type.
// POST { action: "ouvrir", dossier? } : ouvre le dossier des médias dans l'Explorateur.
export async function GET(req: Request) {
  const tout = new URL(req.url).searchParams.get("tout");
  const liste = await listerMedias();
  if (!tout) {
    // les photos : celles du dossier medias/, puis les exemples
    const res = liste.filter((m) => m.type === "image" && m.groupe !== "sfx").map((m) => m.chemin);
    try {
      for (const f of await fs.readdir(path.join(RACINE_PUBLIC, "echantillons"))) if (typeDe(f) === "image" && !res.includes(`echantillons/${f}`)) res.push(`echantillons/${f}`);
    } catch {
      /* pas d'exemples */
    }
    return NextResponse.json(res);
  }
  return NextResponse.json(liste);
}

export async function POST(req: Request) {
  const c = await req.json();
  if (c.action === "ouvrir") {
    const sous = typeof c.dossier === "string" ? c.dossier.replace(/^medias\/?/, "") : "";
    if (sous && !sousDossierValide(sous)) return NextResponse.json({ ok: false, erreur: "Dossier invalide" }, { status: 400 });
    const dossier = path.join(DOSSIER_MEDIAS, sous);
    await fs.mkdir(dossier, { recursive: true });
    const [cmd, args] = process.platform === "win32" ? ["explorer.exe", [dossier]] : process.platform === "darwin" ? ["open", [dossier]] : ["xdg-open", [dossier]];
    try {
      spawn(cmd, args as string[], { detached: true, stdio: "ignore", windowsHide: false }).unref();
    } catch {
      return NextResponse.json({ ok: false, erreur: `Ouvre-le à la main : ${dossier}` });
    }
    return NextResponse.json({ ok: true, dossier });
  }
  return NextResponse.json({ ok: false, erreur: "Action inconnue" }, { status: 400 });
}
