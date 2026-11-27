import { NextResponse } from "next/server";
import { ecrireReglages, lireReglages, masquer } from "../../../lib/reglages";

export const dynamic = "force-dynamic";

// La clé n'est jamais renvoyée en clair au navigateur.
export async function GET() {
  const r = await lireReglages();
  return NextResponse.json({ ...r, elevenlabs: { ...r.elevenlabs, cle: masquer(r.elevenlabs.cle), cleDefinie: Boolean(r.elevenlabs.cle) } });
}

export async function POST(req: Request) {
  const corps = await req.json();
  if (corps?.elevenlabs && (corps.elevenlabs.cle === undefined || corps.elevenlabs.cle === null)) delete corps.elevenlabs.cle;
  if (typeof corps?.elevenlabs?.cle === "string") corps.elevenlabs.cle = corps.elevenlabs.cle.trim();
  const r = await ecrireReglages(corps ?? {});
  return NextResponse.json({ ok: true, elevenlabs: { ...r.elevenlabs, cle: masquer(r.elevenlabs.cle), cleDefinie: Boolean(r.elevenlabs.cle) } });
}
