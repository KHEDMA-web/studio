"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Tache } from "../../lib/taches";

// Suivi des exports en tâche de fond : lancement, file d'attente (un rendu à la fois), progression, arrêt, fichiers.
// Si la page est rechargée pendant un export, le suivi reprend tout seul.

const actif = (t: Tache) => t.etat === "en-cours" || t.etat === "en-attente";

export function useExport(genre: "montage" | "publication" | "modele", cible: string | null) {
  const [taches, setTaches] = useState<Tache[]>([]);
  const ids = useRef<string[]>([]);
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);

  const tour = useCallback(async () => {
    if (minuteur.current) clearTimeout(minuteur.current);
    if (!ids.current.length) return;
    try {
      const liste = (await fetch("/api/exports").then((r) => r.json())) as Tache[];
      const suivies = ids.current.map((id) => liste.find((t) => t.id === id)).filter((t): t is Tache => Boolean(t));
      setTaches(suivies);
      if (suivies.some(actif)) minuteur.current = setTimeout(tour, 1000);
    } catch {
      minuteur.current = setTimeout(tour, 3000);
    }
  }, []);

  // reprise des exports déjà en cours ou en attente pour ce projet
  useEffect(() => {
    setTaches([]);
    ids.current = [];
    if (!cible) return;
    fetch("/api/exports")
      .then((r) => r.json())
      .then((liste: Tache[]) => {
        const t = liste.filter((x) => x.genre === genre && x.cible === cible && actif(x));
        if (t.length) {
          ids.current = t.map((x) => x.id);
          setTaches(t);
          tour();
        }
      })
      .catch(() => {});
    return () => {
      if (minuteur.current) clearTimeout(minuteur.current);
    };
  }, [genre, cible, tour]);

  const lancer = useCallback(
    async (options: { whatsapp?: boolean; imagesSeules?: boolean; formats?: (string | null)[] } = {}) => {
      if (!cible) return;
      const { formats = [null], ...reste } = options;
      const nouvelles: Tache[] = [];
      for (const format of formats) {
        const t = (await fetch("/api/exports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "lancer", genre, id: cible, ...reste, ...(format ? { format } : {}) }) }).then((r) => r.json())) as Tache;
        if (t?.id) nouvelles.push(t);
      }
      // les exports terminés restent affichés jusqu'à ce qu'on les ferme ; les nouveaux s'ajoutent
      ids.current = [...ids.current.filter((id) => !nouvelles.some((n) => n.id === id)), ...nouvelles.map((n) => n.id)];
      setTaches((ts) => [...ts.filter((x) => !nouvelles.some((n) => n.id === x.id)), ...nouvelles]);
      tour();
    },
    [genre, cible, tour],
  );

  const annuler = useCallback(async (id?: string) => {
    const cibles = id ? [id] : taches.filter(actif).map((t) => t.id);
    for (const c of cibles) await fetch("/api/exports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "annuler", tache: c }) });
    tour();
  }, [taches, tour]);

  const fermer = useCallback((id?: string) => {
    ids.current = id ? ids.current.filter((x) => x !== id) : [];
    setTaches((ts) => (id ? ts.filter((t) => t.id !== id) : []));
  }, []);

  const tache = taches.find(actif) ?? taches[taches.length - 1] ?? null;
  return { tache, taches, lancer, annuler: () => annuler(tache?.id), annulerUn: annuler, fermer: () => fermer(tache?.id), fermerUn: fermer, enCours: taches.some(actif) };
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

const NOMS_FORMATS: Record<string, string> = { "1080x1920": "9:16", "1080x1350": "4:5", "1080x1080": "1:1", "1920x1080": "16:9" };

export function BarreExport({ tache, annuler, fermer }: { tache: Tache; annuler: () => void; fermer: () => void }) {
  const pct = Math.round(tache.progression * 100);
  const quoi = tache.format ? ` ${NOMS_FORMATS[tache.format] ?? tache.format}` : "";
  return (
    <div className={`barre-export ${tache.etat}`}>
      {tache.etat === "en-attente" && (
        <div className="barre-export-ligne">
          <strong>Export{quoi} en attente</strong>
          <span>{tache.place > 1 ? `${tache.place}ᵉ dans la file` : "démarre dès que le rendu en cours finit"}</span>
          <button className="petit" onClick={annuler}>Retirer</button>
        </div>
      )}
      {tache.etat === "en-cours" && (
        <>
          <div className="barre-export-ligne">
            <strong>Export{quoi} : {ETAPES[tache.etape] ?? tache.etape}</strong>
            <span>{pct} %{tache.reste ? ` · encore ≈ ${tache.reste.replace(/(\d+)m/g, "$1 min").replace(/(\d+)s/g, "$1 s")}` : ""}</span>
            <button className="petit danger" onClick={annuler}>Arrêter</button>
          </div>
          <div className="jauge"><div style={{ width: `${pct}%` }} /></div>
        </>
      )}
      {tache.etat === "fini" && (
        <div className="barre-export-ligne">
          <strong>Export{quoi} terminé</strong>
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
          <strong>Export{quoi} arrêté</strong>
          <button className="petit" onClick={fermer}>×</button>
        </div>
      )}
      {tache.etat === "erreur" && (
        <div className="barre-export-ligne">
          <strong>Export{quoi} impossible</strong>
          <span className="erreur-texte">{tache.erreur}</span>
          <button className="petit" onClick={fermer}>×</button>
        </div>
      )}
    </div>
  );
}

/** Tous les exports suivis par la page, empilés. */
export function BarresExport({ exp }: { exp: ReturnType<typeof useExport> }) {
  return (
    <>
      {exp.taches.map((t) => (
        <BarreExport key={t.id} tache={t} annuler={() => exp.annulerUn(t.id)} fermer={() => exp.fermerUn(t.id)} />
      ))}
    </>
  );
}
