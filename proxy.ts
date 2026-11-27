import { NextResponse, type NextRequest } from "next/server";
import { refusGarde } from "./lib/garde";

// Garde des routes /api (détail dans lib/garde.ts).
// /api/televerser n'y passe pas : le proxy recopie le corps de chaque requête en mémoire et le coupe à 10 Mo,
// ce qui cassait l'envoi des rushs. Cette route applique la même garde elle-même.

const refuser = (raison: string) => NextResponse.json({ ok: false, erreur: raison, reponse: raison }, { status: 403 });

export function proxy(req: NextRequest) {
  const raison = refusGarde(req);
  return raison ? refuser(raison) : NextResponse.next();
}

export const config = { matcher: ["/api/((?!televerser).*)"] };
