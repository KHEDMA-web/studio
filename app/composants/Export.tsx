"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Tache } from "../../lib/taches";

// Suivi d'un export en tâche de fond : lancement, barre de progression, arrêt, fichiers produits.
// Si la page est rechargée pendant un export, le suivi reprend tout seul.

export function useExport(genre: "montage" | "publication" | "modele", cible: string | null) {
  const [tache, setTache] = useState<Tache | null>(null);
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);

  const suivre = useCallback((id: string) => {
    if (minuteur.current) clearTimeout(minuteur.current);
    const tour = async () => {
      try {
        const t = (await fetch(`/api/exports?id=${id}`).then((r) => r.json())) as Tache;
        if (!t?.id) return;
        setTache(t);
        if (t.etat === "en-cours") minuteur.current = setTimeout(tour, 1000);
      } catch {
        minuteur.current = setTimeout(tour, 3000);
      }
    };
    tour();
  }, []);

  // reprise d'un export déjà en cours pour ce projet
  useEffect(() => {
    setTache(null);
    if (!cible) return;
    fetch("/api/exports")
      .then((r) => r.json())
      .then((liste: Tache[]) => {
        const t = liste.find((x) => x.genre === genre && x.cible === cible && x.etat === "en-cours");
        if (t) {
          setTache(t);
          suivre(t.id);
        }
      })
      .catch(() => {});
    return () => {
      if (minuteur.current) clearTimeout(minuteur.current);
    };
  }, [genre, cible, suivre]);

  const lancer = useCallback(
    async (options: { whatsapp?: boolean; imagesSeules?: boolean } = {}) => {
      if (!cible) return;
      const t = (await fetch("/api/exports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "lancer", genre, id: cible, ...options }) }).then((r) => r.json())) as Tache;
      if (t?.id) {
        setTache(t);
        suivre(t.id);
      }
    },
    [genre, cible, suivre],
  );

  const annuler = useCallback(async () => {
    if (!tache) return;
    const t = await fetch("/api/exports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "annuler", tache: tache.id }) }).then((r) => r.json());
    if (t?.id) setTache(t);
  }, [tache]);

  return { tache, lancer, annuler, fermer: () => setTache(null), enCours: tache?.etat === "en-cours" };
}

const ETAPES: Record<string, string> = {
  démarrage: "Démarrage",
  préparation: "Préparation",
  rendu: "Rendu des images",
  encodage: "Encodage",
  son: "Réglage du volume",
  image: "Images",
  "version WhatsApp": "Version WhatsApp",
};

export function BarreExport({ tache, annuler, fermer }: { tache: Tache; annuler: () => void; fermer: () => void }) {
  const pct = Math.round(tache.progression * 100);
  return (
    <div className={`barre-export ${tache.etat}`}>
      {tache.etat === "en-cours" && (
        <>
          <div className="barre-export-ligne">
            <strong>Export : {ETAPES[tache.etape] ?? tache.etape}</strong>
            <span>{pct} %{tache.reste ? ` · encore ≈ ${tache.reste.replace(/(\d+)m/g, "$1 min").replace(/(\d+)s/g, "$1 s")}` : ""}</span>
            <button className="petit danger" onClick={annuler}>Arrêter</button>
          </div>
          <div className="jauge"><div style={{ width: `${pct}%` }} /></div>
        </>
      )}
      {tache.etat === "fini" && (
        <div className="barre-export-ligne">
          <strong>Export terminé</strong>
          <span className="fichiers">
            {tache.fichiers.map((f) => (
              <a key={f} href={`${f}?v=${tache.fin}`} target="_blank" rel="noreferrer">{f.split("/").pop()}</a>
            ))}
          </span>
          <button className="petit" onClick={fermer}>×</button>
        </div>
      )}
      {tache.etat === "annule" && (
        <div className="barre-export-ligne">
          <strong>Export arrêté</strong>
          <button className="petit" onClick={fermer}>×</button>
        </div>
      )}
      {tache.etat === "erreur" && (
        <div className="barre-export-ligne">
          <strong>Export impossible</strong>
          <span className="erreur-texte">{tache.erreur}</span>
          <button className="petit" onClick={fermer}>×</button>
        </div>
      )}
    </div>
  );
}
