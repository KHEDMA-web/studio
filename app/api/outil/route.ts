import { NextResponse } from "next/server";
import { lancerOutil, OUTILS, type NomOutil } from "../../../lib/outil";

export const dynamic = "force-dynamic";
export const maxDuration = 900;

// Pont entre l'interface et les outils Python (liste blanche dans lib/outil.ts).
// Le Studio est prévu pour tourner en local : on refuse les appels qui ne viennent pas de la machine.
export async function POST(req: Request) {
  const hote = (req.headers.get("host") ?? "").split(":")[0];
  if (!["localhost", "127.0.0.1", "[::1]"].includes(hote)) return NextResponse.json({ ok: false, erreur: "Studio local uniquement" }, { status: 403 });
  const { outil, args } = (await req.json()) as { outil: NomOutil; args: unknown[] };
  if (!(outil in OUTILS) || !Array.isArray(args) || !args.every((a) => typeof a === "string")) {
    return NextResponse.json({ ok: false, erreur: "Requête invalide" }, { status: 400 });
  }
  const r = await lancerOutil(outil, args as string[]);
  return NextResponse.json(r);
}
