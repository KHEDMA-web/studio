"use client";
import dynamic from "next/dynamic";
import type { PlayerRef } from "@remotion/player";
import { useCallback, useEffect, useRef, useState } from "react";
import { Entete } from "../Entete";
import { BarreExport, useExport } from "../composants/Export";
import { ChatStudio, type AdaptateurChat } from "../composants/ChatStudio";
import type { Template } from "../../engine/schema";

const Apercu = dynamic(() => import("./Apercu"), { ssr: false });

// Un modèle se remplit, il ne se monte pas : on change les textes, les minutages et les sons,
// la chorégraphie (caméra, morphs, ressorts) reste celle du modèle.

type Titre = { id: string; debut: number; fin: number | null; surtitre: string; texte: string; accentDebut?: number };
type Pastille = { id: string; debut: number; fin: number; icone: string; texte: string };

const round = (v: number) => Math.round(v * 100) / 100;

// Ce que le chat peut désigner dans un modèle : un titre ou une pastille, rien d'autre.
type RefModele = { type: "titre" | "pastille"; index: number };

const lire = (d: Template, r: RefModele) => {
  const p = d.pistes as unknown as { titres: Titre[]; pastilles: Pastille[] };
  return (r.type === "titre" ? p.titres : p.pastilles)?.[r.index] as (Titre & Pastille) | undefined;
};

const ADAPTATEUR: AdaptateurChat<Template, RefModele> = {
  etiquette: (r, d) => {
    const x = lire(d, r);
    const court = (x?.texte ?? "").replace(/\*/g, "").replace(/\s+/g, " ").trim().slice(0, 20);
    return `[${r.type === "titre" ? "Titre" : "Pastille"} ${r.index + 1}${court ? ` « ${court} »` : ""}]`;
  },
  chemin: (r) => `pistes.${r.type === "titre" ? "titres" : "pastilles"}[${r.index}]`,
  valeur: (d, r) => JSON.stringify(lire(d, r) ?? null),
  // « … par X » change le texte tout de suite, sans déranger Claude
  rapide: (d, r, v) => {
    const cle = r.type === "titre" ? "titres" : "pastilles";
    const liste = (d.pistes as unknown as Record<string, { texte: string }[]>)[cle];
    if (!liste?.[r.index]) return null;
    return { ...d, pistes: { ...d.pistes, [cle]: liste.map((x, k) => (k === r.index ? { ...x, texte: v } : x)) } } as Template;
  },
  affiche: (d, r) => lire(d, r)?.texte ?? "",
};

export default function PageModele() {
  const [projet, setProjet] = useState<Template | null>(null);
  const courant = useRef<Template | null>(null);
  const [etat, setEtat] = useState<string>("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [frame, setFrame] = useState(0);
  const joueur = useRef<PlayerRef | null>(null);
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [id, setId] = useState<string | null>(null);
  const [historique, setHistorique] = useState<Template[]>([]);
  const [choisi, setChoisi] = useState<RefModele | null>(null);
  const [claudeTravaille, setClaudeTravaille] = useState(false);
  const verrou = useRef(false);
  const surClaude = useCallback((b: boolean) => {
    verrou.current = b;
    setClaudeTravaille(b);
  }, []);

  useEffect(() => {
    const x = new URLSearchParams(location.search).get("id");
    setId(x);
    if (!x) {
      setErreur("Aucun projet demandé. Passe par la bibliothèque.");
      return;
    }
    fetch(`/api/modeles?id=${x}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("projet introuvable"))))
      .then((p) => {
        courant.current = p;
        setProjet(p);
      })
      .catch((e) => setErreur(String(e.message ?? e)));
  }, []);

  const enregistrer = useCallback(async (p?: Template) => {
    const a = p ?? courant.current;
    if (!a) return false;
    setEtat("Enregistrement…");
    const r = await fetch("/api/modeles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "enregistrer", projet: a }),
    })
      .then((x) => x.json())
      .catch(() => ({ erreur: "le Studio ne répond pas" }));
    setEtat(r.ok ? "Enregistré" : `Non enregistré : ${r.erreur}`);
    return Boolean(r.ok);
  }, []);

  /** Toute modification passe ici : historique (Ctrl+Z), puis enregistrement peu après. */
  const dernierGeste = useRef(0);
  const [futur, setFutur] = useState<Template[]>([]);
  const modifier = useCallback((fn: (p: Template) => Template) => {
    const p = courant.current;
    if (!p || verrou.current) return;
    const n = fn(p);
    if (n === p) return;
    // une frappe continue (même champ, moins d'une seconde) ne fait qu'une étape d'annulation
    const maintenant = Date.now();
    if (maintenant - dernierGeste.current > 1000) setHistorique((h) => [...h.slice(-99), p]);
    dernierGeste.current = maintenant;
    setFutur([]);
    courant.current = n;
    setProjet(n);
    setEtat("Modifié");
    if (minuteur.current) clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => {
      minuteur.current = null;
      enregistrer();
    }, 700);
  }, [enregistrer]);

  // Ctrl+Z / Ctrl+Maj+Z / Ctrl+Y (hors champs de saisie : là, c'est l'annulation du navigateur)
  const pile = useRef({ historique, futur });
  pile.current = { historique, futur };
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      const c = e.target as HTMLElement;
      if (!(e.ctrlKey || e.metaKey) || ["INPUT", "TEXTAREA", "SELECT"].includes(c.tagName) || verrou.current) return;
      const k = e.key.toLowerCase();
      const p = courant.current;
      if (!p) return;
      const { historique: h, futur: f } = pile.current;
      if (k === "z" && !e.shiftKey && h.length) {
        e.preventDefault();
        const prec = h[h.length - 1];
        setHistorique(h.slice(0, -1));
        setFutur([...f, p]);
        courant.current = prec;
        setProjet(prec);
        enregistrer(prec);
      } else if ((k === "y" || (k === "z" && e.shiftKey)) && f.length) {
        e.preventDefault();
        const suiv = f[f.length - 1];
        setFutur(f.slice(0, -1));
        setHistorique([...h, p]);
        courant.current = suiv;
        setProjet(suiv);
        enregistrer(suiv);
      }
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [enregistrer]);

  // fermeture de l'onglet avec une modification pas encore partie : on l'envoie quand même
  useEffect(() => {
    const avant = (e: BeforeUnloadEvent) => {
      if (!minuteur.current || !courant.current) return;
      const corps = JSON.stringify({ action: "enregistrer", projet: courant.current });
      if (corps.length < 60000) fetch("/api/modeles", { method: "POST", headers: { "Content-Type": "application/json" }, body: corps, keepalive: true }).catch(() => {});
      else e.preventDefault();
    };
    window.addEventListener("beforeunload", avant);
    return () => window.removeEventListener("beforeunload", avant);
  }, []);

  const recharger = useCallback(async () => {
    if (!id) return;
    const r = await fetch(`/api/modeles?id=${id}`);
    if (!r.ok) return;
    const p = await r.json();
    courant.current = p;
    setProjet(p);
  }, [id]);

  const exp = useExport("modele", id);

  if (erreur) return <main className="page large"><Entete titre="Modèle" /><p className="aide">{erreur}</p></main>;
  if (!projet) return <main className="page large"><Entete titre="Modèle" /><p className="aide">Chargement…</p></main>;

  const pistes = projet.pistes as unknown as { titres: Titre[]; pastilles: Pastille[] };
  const t = frame / projet.format.fps;

  const majTitre = (i: number, m: Partial<Titre>) =>
    modifier((p) => {
      const ps = p.pistes as unknown as { titres: Titre[] };
      return { ...p, pistes: { ...p.pistes, titres: ps.titres.map((x, k) => (k === i ? { ...x, ...m } : x)) } } as Template;
    });
  const majPastille = (i: number, m: Partial<Pastille>) =>
    modifier((p) => {
      const ps = p.pistes as unknown as { pastilles: Pastille[] };
      return { ...p, pistes: { ...p.pistes, pastilles: ps.pastilles.map((x, k) => (k === i ? { ...x, ...m } : x)) } } as Template;
    });

  const allerA = (s: number) => joueur.current?.seekTo(Math.max(0, Math.round(s * projet.format.fps)));

  return (
    <main className="page large">
      <Entete titre={projet.nom} />

      <div className="barre-projet">
        <span className="badge" title={etat}>{etat || "À jour"}</span>
        <span className="aide petite" style={{ margin: 0 }}>
          Modèle « {String((projet as unknown as { modele?: string }).modele ?? projet.id)} » · {projet.format.duree.toFixed(1).replace(".", ",")} s ·{" "}
          {projet.format.largeur}×{projet.format.hauteur}
        </span>
        <label
          style={{ marginLeft: "auto", display: "flex", gap: 6, alignItems: "center" }}
          title="Verrouillé, le chat ne change que les textes et les minutages. Déverrouillé, il peut aussi toucher à la caméra, aux morphs, aux écrans et aux sons du modèle."
        >
          <input type="checkbox" checked={Boolean(projet.libre)} onChange={(e) => modifier((p) => ({ ...p, libre: e.target.checked }))} />
          {projet.libre ? "chat libre" : "chorégraphie verrouillée"}
        </label>
        <button className="principal" disabled={exp.enCours} onClick={async () => { if (await enregistrer()) await exp.lancer({}); }}>
          {exp.enCours ? "Export en cours…" : "Exporter la vidéo"}
        </button>
      </div>

      {exp.tache && <BarreExport tache={exp.tache} annuler={exp.annuler} fermer={exp.fermer} />}

      <div className="moteur">
        <div className="moteur-apercu">
          <Apercu projet={projet} joueur={joueur} surImage={setFrame} surLecture={() => {}} />
          <p className="aide petite" style={{ marginTop: 8 }}>
            Curseur à {t.toFixed(1).replace(".", ",")} s. La chorégraphie (caméra, morphs, écrans) appartient au modèle :
            ici tu changes ce qui se lit et ce qui s&apos;entend.
          </p>
        </div>

        <div className={`moteur-liste${claudeTravaille ? " verrouille" : ""}`}>
          <section>
            <h3>Titres ({pistes.titres?.length ?? 0})</h3>
            {(pistes.titres ?? []).map((x, i) => (
              <div key={x.id} className="carte" style={{ padding: 12, marginBottom: 10 }}>
                <div className="ligne" style={{ marginBottom: 6 }}>
                  <button className="petit" onClick={() => allerA(Math.max(0, x.debut))} title="Placer le curseur ici">
                    {Math.max(0, x.debut).toFixed(1).replace(".", ",")} s ↦
                  </button>
                  <input
                    type="text"
                    value={x.surtitre}
                    placeholder="surtitre"
                    onFocus={() => setChoisi({ type: "titre", index: i })}
                    onChange={(e) => majTitre(i, { surtitre: e.target.value })}
                    style={{ minWidth: 0, flex: 1 }}
                  />
                </div>
                <textarea rows={2} value={x.texte} onFocus={() => setChoisi({ type: "titre", index: i })} onChange={(e) => majTitre(i, { texte: e.target.value })} style={{ width: "100%", minWidth: 0 }} />
                <div className="ligne" style={{ marginTop: 6, marginBottom: 0 }}>
                  <label>Début</label>
                  <input type="number" step={0.05} value={x.debut} onChange={(e) => majTitre(i, { debut: round(Number(e.target.value)) })} style={{ minWidth: 90 }} />
                  <label>Fin</label>
                  <input type="number" step={0.05} value={x.fin ?? 0} onChange={(e) => majTitre(i, { fin: round(Number(e.target.value)) })} style={{ minWidth: 90 }} />
                </div>
              </div>
            ))}
          </section>

          <section>
            <h3>Pastilles ({pistes.pastilles?.length ?? 0})</h3>
            {(pistes.pastilles ?? []).map((x, i) => (
              <div key={x.id} className="ligne">
                <button className="petit" onClick={() => allerA(x.debut)} title="Placer le curseur ici">{x.debut.toFixed(1).replace(".", ",")} s ↦</button>
                <input type="text" value={x.icone} onChange={(e) => majPastille(i, { icone: e.target.value })} style={{ minWidth: 48, width: 48, flex: "none" }} />
                <input type="text" value={x.texte} onFocus={() => setChoisi({ type: "pastille", index: i })} onChange={(e) => majPastille(i, { texte: e.target.value })} style={{ minWidth: 0, flex: 1 }} />
              </div>
            ))}
          </section>

          <p className="aide petite">
            Les images, la voix et la musique du modèle sont dans <code>public/templates/</code>. Remplace un fichier par
            un autre du même nom pour changer le contenu sans toucher au minutage.
          </p>
        </div>

        <div className="colonne-chat">
          <ChatStudio
            genre="modele"
            id={id ?? ""}
            doc={projet}
            setDoc={(p) => {
              courant.current = p;
              setProjet(p);
            }}
            enregistrer={enregistrer}
            recharger={recharger}
            puce={null}
            suggestion={choisi}
            adaptateur={ADAPTATEUR}
            historique={historique}
            setHistorique={setHistorique}
            hauteur={300}
            surOccupe={surClaude}
            accueil={projet.libre
              ? "Chorégraphie déverrouillée : je peux aussi toucher à la caméra, aux morphs, aux écrans, aux sons. Vas-y doucement, ces pistes sont calées à l'image près — et garde un œil sur l'aperçu."
              : "Clique dans un titre ou une pastille, puis écris ta demande. Ex. : le [Titre 2] en « 30 idées pour votre *bar.* », ou : décale la [Pastille 1] une seconde plus tôt. La chorégraphie du modèle (caméra, écrans, sons) ne bouge pas."}
            exemple="Ex. : remplace le [Titre 1] par Bonjour et bienvenue"
          />
        </div>
      </div>
    </main>
  );
}
