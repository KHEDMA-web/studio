// Garde du Studio : ses routes /api lancent des outils, écrivent des fichiers et peuvent dépenser des crédits.
// Elles ne répondent qu'aux pages du Studio lui-même, ouvertes sur cette machine.
// - hôte localhost / 127.0.0.1 : bloque l'accès depuis le réseau et les attaques par « DNS rebinding » ;
// - Sec-Fetch-Site et Origin : bloque les requêtes envoyées par un autre site ouvert dans le navigateur ;
// - corps en JSON (ou fichier brut pour l'envoi) : un autre site ne peut pas forger ce type de requête sans être vu.
// Les commandes lancées sur la machine elle-même (curl, scripts) n'envoient pas ces en-têtes et restent acceptées.
// Partagée entre proxy.ts et la route d'envoi de fichiers, qui échappe au proxy (il limiterait le corps à 10 Mo).

const HOTES = new Set(["localhost", "127.0.0.1", "[::1]"]);

const nomHote = (hote: string) => {
  try {
    return new URL(`http://${hote}`).hostname;
  } catch {
    return "";
  }
};

/** Renvoie la raison du refus, ou null si la requête vient bien du Studio. */
export const refusGarde = (req: Request, typesAcceptes: string[] = ["application/json"]): string | null => {
  const hote = req.headers.get("host") ?? "";
  if (!HOTES.has(nomHote(hote))) return "Studio local uniquement : ouvre-le depuis http://localhost.";

  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return "Requête venant d'un autre site : refusée.";

  const origine = req.headers.get("origin");
  if (origine) {
    let o = "";
    try {
      o = new URL(origine).host;
    } catch {
      o = "";
    }
    if (o !== hote) return "Requête venant d'un autre site : refusée.";
  }

  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const type = (req.headers.get("content-type") ?? "").toLowerCase();
    if (!typesAcceptes.some((t) => type.startsWith(t))) return "Format de requête non accepté.";
  }
  return null;
};
