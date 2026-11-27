// Préchauffage : en mode développement, Next ne compile une page qu'à sa première visite
// (« Compiling… » plusieurs secondes). Juste après le démarrage du Studio, on visite nous-mêmes
// chaque page en arrière-plan : quand Anis clique, elle est déjà prête.
// Le démarrage n'attend pas ce préchauffage (register rend la main tout de suite).

const PAGES = ["/", "/montage", "/publications", "/modele", "/audio", "/moteur", "/reglages", "/api/montages", "/api/medias?tout=1", "/api/bibliotheque", "/api/installes"];

export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "development") return;
  const port = process.env.PORT || "3333";
  setTimeout(async () => {
    for (const p of PAGES) {
      try {
        await fetch(`http://127.0.0.1:${port}${p}`, { headers: { "x-prechauffage": "1" } });
      } catch {
        /* serveur pas encore prêt ou page en erreur : la vraie visite la compilera */
      }
    }
  }, 1500);
}
