"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Entete } from "./Entete";
import { FORMATS_VIDEO, projetVierge } from "./montage/operations";
import { poids } from "../lib/client";

type Sortie = { fichier: string; url: string; type: "video" | "image"; taille: number; date: number };
type Entree = { id: string; nom: string; genre: "montage" | "publication" | "modele"; sorte: string; modifie: number; sorties: Sortie[]; apercu?: { url: string; type: "video" | "image"; t: number } | null; infos?: string };
type Modele = { id: string; nom: string; duree: number; vignette: string | null };


const quand = (ms: number) => new Date(ms).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "2-digit" });
const quandPrecis = (ms: number) => new Date(ms).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
type Supprime = { nom: string; titre: string; date: number };

// Les trois façons de fabriquer une vidéo. Seul le montage est branché au moteur
// aujourd'hui : les deux autres attendent les titres animés (voir NOTICE / README).
const TYPES = [
  {
    id: "montage" as const,
    nom: "Montage vidéo",
    quoi: "Tes rushs : plans, coupes, transitions, colorimétrie, sous-titres au mot, voix et musique.",
    pret: true,
  },
  {
    id: "mixte" as const,
    nom: "Les deux",
    quoi: "Tes rushs plus des titres animés par-dessus : intertitres, bas de casse, mentions.",
    pret: true,
  },
  {
    id: "motion" as const,
    nom: "Motion design",
    quoi: "Sans rushs : la vidéo est faite de titres animés, sur fond noir ou sur une image.",
    pret: true,
  },
];

export default function Accueil() {
  const router = useRouter();
  const [entrees, setEntrees] = useState<Entree[] | null>(null);
  const [filtre, setFiltre] = useState<"tout" | "exportes" | "en-cours">("tout");
  const [creation, setCreation] = useState<{ type: string; nom: string; format: string; modele: string | null } | null>(null);
  const [modeles, setModeles] = useState<Modele[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [corbeille, setCorbeille] = useState<Supprime[]>([]);
  const [renomme, setRenomme] = useState<{ id: string; nom: string } | null>(null);
  const [aSupprimer, setASupprimer] = useState<Entree | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [recherche, setRecherche] = useState("");
  const [tri, setTri] = useState<"recent" | "nom">("recent");

  const charger = () => {
    fetch("/api/projets?corbeille=1").then((r) => r.json()).then(setCorbeille).catch(() => setCorbeille([]));
    return fetch("/api/bibliotheque").then((r) => r.json()).then(setEntrees).catch(() => setEntrees([]));
  };
  const action = async (corps: Record<string, unknown>) => {
    const r = await fetch("/api/projets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) })
      .then((x) => x.json())
      .catch(() => ({ ok: false, erreur: "le Studio ne répond pas" }));
    if (!r.ok) setInfo(`Impossible : ${r.erreur}`);
    await charger();
    return r;
  };
  useEffect(() => {
    // « + Nouveau » de l'éditeur arrive ici : un seul endroit pour créer un projet
    if (new URLSearchParams(location.search).get("nouveau")) {
      setCreation({ type: "montage", nom: "", format: "vertical", modele: null });
      history.replaceState(null, "", "/");
    }
    charger();
    fetch("/api/modeles").then((r) => r.json()).then(setModeles).catch(() => setModeles([]));
  }, []);

  const creer = async () => {
    if (!creation?.nom.trim()) return;
    // à partir d'un modèle : on copie le modèle entier dans un nouveau projet
    if (creation.modele) {
      const r = await fetch("/api/modeles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "creer", modele: creation.modele, nom: creation.nom.trim() }),
      }).then((x) => x.json());
      if (!r.ok) {
        setErreur(`Création impossible : ${r.erreur ?? "le Studio ne répond pas"}`);
        return;
      }
      router.push(`/modele?id=${r.id}`);
      return;
    }
    const p = projetVierge(creation.nom.trim(), creation.type as "montage" | "mixte" | "motion");
    const f = FORMATS_VIDEO.find((x) => x.id === creation.format) ?? FORMATS_VIDEO[0];
    p.format = { ...p.format, largeur: f.largeur, hauteur: f.hauteur };
    const r = await fetch("/api/montages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "enregistrer", projet: p }),
    }).then((x) => x.json());
    if (!r.ok) {
      setErreur(`Création impossible : ${r.erreur ?? "le Studio ne répond pas"}`);
      return;
    }
    router.push(`/montage?id=${p.id}`);
  };

  if (!entrees) return <main className="page large"><Entete titre="Studio" /><p className="aide">Chargement…</p></main>;

  const sansAccents = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const q = sansAccents(recherche.trim());
  const vues = entrees
    .filter((e) => (filtre === "exportes" ? e.sorties.length : filtre === "en-cours" ? !e.sorties.length : true))
    .filter((e) => !q || sansAccents(`${e.nom} ${e.sorte} ${e.id}`).includes(q))
    .sort((a, b) => (tri === "nom" ? a.nom.localeCompare(b.nom, "fr") : 0));
  const nbExportes = entrees.filter((e) => e.sorties.length).length;

  return (
    <main className="page large">
      <Entete titre="Studio" />

      {creation ? (
        <div className="carte">
          <h2>Nouveau projet</h2>
          <p className="aide">Qu&apos;est-ce que tu fabriques ?</p>
          <div className="types">
            {TYPES.map((t) => (
              <button
                key={t.id}
                className={`type${creation.type === t.id ? " actif" : ""}${t.pret ? "" : " pas-pret"}`}
                onClick={() => t.pret && setCreation({ ...creation, type: t.id, modele: null })}
                disabled={!t.pret}
                title={t.pret ? t.quoi : "Pas encore branché au moteur"}
              >
                <strong>{t.nom}</strong>
                <span>{t.quoi}</span>
              </button>
            ))}
          </div>
          {creation.type === "motion" && modeles.length > 0 && (
            <>
              <p className="aide" style={{ marginTop: 14, marginBottom: 6 }}>Partir de zéro, ou d&apos;un modèle déjà chorégraphié ?</p>
              <div className="modeles">
                <button className={`modele${creation.modele === null ? " actif" : ""}`} onClick={() => setCreation({ ...creation, modele: null })}>
                  <div className="modele-vignette vide">titres seuls</div>
                  <strong>Vierge</strong>
                  <span>un titre sur fond noir, à toi de bâtir</span>
                </button>
                {modeles.map((m) => (
                  <button key={m.id} className={`modele${creation.modele === m.id ? " actif" : ""}`} onClick={() => setCreation({ ...creation, modele: m.id, nom: creation.nom || m.nom })}>
                    {m.vignette ? <img className="modele-vignette" src={m.vignette} alt="" /> : <div className="modele-vignette vide">modèle</div>}
                    <strong>{m.nom}</strong>
                    <span>{m.duree.toFixed(0)} s · tout est déjà calé, tu changes les textes</span>
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="ligne" style={{ marginTop: 14 }}>
            <input type="text" autoFocus placeholder="Nom du projet" value={creation.nom} onChange={(e) => setCreation({ ...creation, nom: e.target.value })} onKeyDown={(e) => e.key === "Enter" && creer()} />
            <select value={creation.format} onChange={(e) => setCreation({ ...creation, format: e.target.value })}>
              {FORMATS_VIDEO.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
            </select>
            <button className="principal" disabled={!creation.nom.trim()} onClick={creer}>Créer et ouvrir</button>
            <button onClick={() => { setCreation(null); setErreur(null); }}>Annuler</button>
          </div>
          {erreur && <p className="aide petite" style={{ color: "var(--alerte)" }}>{erreur}</p>}
        </div>
      ) : (
        <div className="ligne">
          <button className="principal" onClick={() => setCreation({ type: "montage", nom: "", format: "vertical", modele: null })}>+ Nouveau projet</button>
          <Link className="bouton-lien" href="/publications">Nouvelle story ou post</Link>
          {(["tout", "exportes", "en-cours"] as const).map((f) => (
            <button key={f} className={`petit${filtre === f ? " actif" : ""}`} onClick={() => setFiltre(f)}>
              {{ tout: `Tout (${entrees.length})`, exportes: `Exportés (${nbExportes})`, "en-cours": `Pas encore exportés (${entrees.length - nbExportes})` }[f]}
            </button>
          ))}
          <input
            type="search"
            className="biblio-recherche"
            placeholder="Chercher un projet…"
            aria-label="Chercher un projet"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setRecherche("");
              if (e.key === "Enter" && vues.length === 1) router.push(vues[0].genre === "modele" ? `/modele?id=${vues[0].id}` : vues[0].genre === "montage" ? `/montage?id=${vues[0].id}` : `/publications?id=${vues[0].id}`);
            }}
          />
          <select aria-label="Trier" value={tri} onChange={(e) => setTri(e.target.value as "recent" | "nom")} style={{ padding: "5px 8px" }}>
            <option value="recent">Plus récents</option>
            <option value="nom">Par nom</option>
          </select>
          <button className="petit" onClick={charger}>Rafraîchir</button>
        </div>
      )}

      {info && (
        <p className="message bandeau" role="status">
          {info}
          <button className="petit" style={{ marginLeft: 10 }} onClick={() => setInfo(null)} aria-label="Fermer le message">×</button>
        </p>
      )}
      {aSupprimer && (
        <div className="confirmer" role="alertdialog">
          Mettre « {aSupprimer.nom} » à la corbeille ? Ses fichiers exportés restent dans la bibliothèque, et le projet se restaure d&apos;un clic depuis la corbeille, en bas de la page.
          <div className="ligne" style={{ marginTop: 8, marginBottom: 0 }}>
            <button className="principal" onClick={async () => { const e = aSupprimer; setASupprimer(null); const r = await action({ action: "supprimer", id: e.id }); if (r.ok) setInfo(`« ${e.nom} » est dans la corbeille.`); }}>Mettre à la corbeille</button>
            <button onClick={() => setASupprimer(null)}>Annuler</button>
          </div>
        </div>
      )}

      {vues.length === 0 && !creation && (
        <p className="aide">{q ? `Aucun projet ne contient « ${recherche.trim()} ».` : "Rien encore. Clique « Nouveau projet » pour commencer un montage."}</p>
      )}

      <div className="biblio">
        {vues.map((e) => {
          const premiere = e.sorties[0];
          const lien = e.genre === "modele" ? `/modele?id=${e.id}` : e.genre === "montage" ? `/montage?id=${e.id}` : `/publications?id=${e.id}`;
          const supprime = e.sorte === "Projet supprimé";
          return (
            <div key={`${e.genre}-${e.id}`} className="carte biblio-item">
              <Link href={supprime ? "#" : lien} className="biblio-lien" aria-label={`Ouvrir ${e.nom}`}>
              <div className="biblio-vignette">
                {premiere ? (
                  premiere.type === "video" ? (
                    <video src={`${premiere.url}#t=0.5`} preload="metadata" muted playsInline />
                  ) : (
                    <img src={premiere.url} alt="" />
                  )
                ) : e.apercu ? (
                  <>
                    {e.apercu.type === "video" ? (
                      <video src={`${e.apercu.url}#t=${e.apercu.t.toFixed(2)}`} preload="metadata" muted playsInline />
                    ) : (
                      <img src={e.apercu.url} alt="" loading="lazy" />
                    )}
                    <span className="biblio-pastille">pas encore exporté</span>
                  </>
                ) : (
                  <div className="biblio-vide">pas encore exporté</div>
                )}
              </div>
              </Link>
              <div className="biblio-corps">
                {renomme?.id === e.id ? (
                  <form
                    className="ligne"
                    style={{ marginBottom: 0 }}
                    onSubmit={async (ev) => { ev.preventDefault(); const n = renomme.nom.trim(); setRenomme(null); if (n && n !== e.nom) await action({ action: "renommer", id: e.id, nom: n }); }}
                  >
                    <input type="text" autoFocus aria-label="Nouveau nom" value={renomme.nom} style={{ minWidth: 0 }} onChange={(ev) => setRenomme({ id: e.id, nom: ev.target.value })} onKeyDown={(ev) => ev.key === "Escape" && setRenomme(null)} />
                    <button className="petit principal" type="submit">OK</button>
                  </form>
                ) : (
                  <Link href={supprime ? "#" : lien} className="biblio-titre"><strong>{e.nom}</strong></Link>
                )}
                <span className="biblio-sorte">{e.sorte}</span>
                <p className="aide petite" style={{ margin: 0 }}>
                  {premiere ? `${e.sorties.length > 1 ? `${e.sorties.length} fichiers · ` : ""}${poids(premiere.taille)} · ${quand(premiere.date)}` : `Modifié le ${quand(e.modifie)}`}
                  {e.infos ? <><br />{e.infos}</> : null}
                </p>
                {e.sorties.length > 0 && (
                  <div className="ligne" style={{ marginBottom: 0, marginTop: 6 }}>
                    {e.sorties.slice(0, 6).map((s, k) => (
                      <a key={s.fichier} className="petit bouton-lien" href={s.url} download title={`${s.fichier} · ${poids(s.taille)} · ${quandPrecis(s.date)}`}>
                        {s.fichier.includes("_whatsapp") ? "WhatsApp" : s.type === "video" ? (k === 0 ? "Télécharger" : quandPrecis(s.date)) : s.fichier.split("/").pop()}
                      </a>
                    ))}
                    {e.sorties.length > 6 && <span className="aide petite" style={{ margin: 0 }}>+ {e.sorties.length - 6} plus anciens (dossier public/exports/{e.id})</span>}
                  </div>
                )}
                {!supprime && (
                  <div className="ligne biblio-actions">
                    <button className="petit" onClick={() => setRenomme({ id: e.id, nom: e.nom })}>Renommer</button>
                    <button className="petit" onClick={async () => { const r = await action({ action: "dupliquer", id: e.id }); if (r.ok) setInfo(`Copie créée : « ${e.nom} (copie) ».`); }}>Dupliquer</button>
                    <button className="petit danger" onClick={() => setASupprimer(e)}>Supprimer</button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {corbeille.length > 0 && (
        <details className="corbeille">
          <summary>Corbeille ({corbeille.length})</summary>
          <p className="aide petite">Les projets supprimés attendent ici (dossier projects/.corbeille). Pour les effacer pour de bon, vide ce dossier à la main.</p>
          {corbeille.map((c) => (
            <div key={c.nom} className="ligne">
              <span>{c.titre}</span>
              <span className="aide petite" style={{ margin: 0 }}>supprimé le {quandPrecis(c.date)}</span>
              <button className="petit" onClick={async () => { const r = await action({ action: "restaurer-corbeille", nom: c.nom }); if (r.ok) setInfo(`« ${c.titre} » est revenu dans la bibliothèque.`); }}>Restaurer</button>
            </div>
          ))}
        </details>
      )}
    </main>
  );
}
