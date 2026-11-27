"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

// Chat commun à tout le Studio (montage, stories, posts).
// Un clic sur un élément ajoute une puce [Élément] au message ; « … par X » s'applique tout de suite,
// le reste part à Claude Code (abonnement), qui modifie le fichier du projet.

export type AdaptateurChat<D, R> = {
  etiquette: (r: R, doc: D) => string;
  chemin: (r: R) => string;
  valeur: (doc: D, r: R) => string;
  /** Remplacement direct sans IA ; null si la demande n'est pas un simple remplacement pour cet élément. */
  rapide: (doc: D, r: R, v: string) => D | null;
  /** Valeur lisible après un remplacement rapide (ex. le nom exact de la transition) */
  affiche?: (doc: D, r: R) => string;
  /** Réglage chiffré sans IA (« [Clip 2] à 2 s ») : le document modifié et ce qui a changé, ou null. */
  rapideTexte?: (doc: D, r: R, message: string) => { doc: D; quoi: string } | null;
};

type Message = { de: "moi" | "studio"; texte: string; erreur?: boolean };

/** Reconnaît une demande de remplacement simple : « … par Réserver maintenant », « … en "Nouveau" ». */
export const remplacementSimple = (texte: string) => {
  const m = /(?:\bpar|\ben|:)\s+(.+)$/i.exec(texte.replace(/\[[^\]]+\]/g, "").trim());
  if (!m) return null;
  const v = m[1].trim().replace(/^[«"“'\s]+|[»"”'\s.]+$/g, "");
  return v || null;
};

export function ChatStudio<D, R>({ genre, id, doc, setDoc, enregistrer, recharger, puce, suggestion, adaptateur, accueil, exemple, historique, setHistorique, hauteur = 260, remplir = false, surOccupe }: {
  genre: "publication" | "montage" | "modele";
  id: string;
  doc: D;
  setDoc: (d: D) => void;
  enregistrer: (d?: D) => Promise<boolean>;
  recharger: () => Promise<void>;
  /** puce reçue d'un clic dans l'aperçu (n change à chaque clic) */
  puce: { ref: R; n: number } | null;
  /** élément sélectionné ailleurs (timeline) : proposé en puce cliquable */
  suggestion?: R | null;
  adaptateur: AdaptateurChat<D, R>;
  accueil: string;
  exemple: string;
  historique: D[];
  setHistorique: (f: (h: D[]) => D[]) => void;
  hauteur?: number;
  /** le chat prend toute la hauteur qu'on lui donne (éditeur plein écran) au lieu de la hauteur ci-dessus */
  remplir?: boolean;
  /** prévient la page quand Claude travaille, pour bloquer les modifications pendant ce temps */
  surOccupe?: (occupe: boolean) => void;
}) {
  const [texte, setTexte] = useState("");
  const [messages, setMessages] = useState<Message[]>([{ de: "studio", texte: accueil }]);
  // la conversation est gardée dans ce navigateur, par projet : elle survit au rechargement de la page
  const cleFil = `studio-chat-${genre}-${id}`;
  const filCharge = useRef<string | null>(null);
  useEffect(() => {
    let l: Message[] | null = null;
    try {
      l = JSON.parse(localStorage.getItem(cleFil) ?? "null");
    } catch {
      l = null;
    }
    setMessages(Array.isArray(l) && l.length ? l : [{ de: "studio", texte: accueil }]);
    filCharge.current = cleFil;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleFil]);
  useEffect(() => {
    if (filCharge.current !== cleFil) return;
    try {
      localStorage.setItem(cleFil, JSON.stringify(messages.filter((m) => m.texte !== "Claude s'en occupe…").slice(-60)));
    } catch {
      /* stockage plein ou indisponible : la conversation reste à l'écran */
    }
  }, [messages, cleFil]);
  const [connues, setConnues] = useState<Record<string, R>>({});
  const [occupe, setOccupe] = useState(false);
  const [nouvelle, setNouvelle] = useState(false); // la prochaine demande ouvre une nouvelle conversation
  const zone = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    surOccupe?.(occupe);
  }, [occupe, surOccupe]);
  const fil = useRef<HTMLDivElement>(null);
  useEffect(() => {
    fil.current?.scrollTo({ top: fil.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  /** Pose l'étiquette dans la phrase, là où est le curseur : « remplace | par X » → « remplace [Clip 1] par X ».
   *  On peut en poser autant qu'on veut, elles comptent toutes à l'envoi. */
  const citer = (ref: R) => {
    const lab = adaptateur.etiquette(ref, doc);
    setConnues((c) => ({ ...c, [lab]: ref }));
    const z = zone.current;
    if (texte.includes(lab)) {
      z?.focus();
      return;
    }
    const i = z?.selectionStart ?? texte.length;
    const avant = texte.slice(0, i).replace(/\s+$/, "");
    const apres = texte.slice(i).replace(/^\s+/, "");
    curseur.current = (avant ? avant.length + 1 : 0) + lab.length + 1;
    setTexte(`${avant}${avant ? " " : ""}${lab} ${apres}`);
  };
  // on replace le curseur juste après l'étiquette posée, une fois le texte réaffiché
  const curseur = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (curseur.current !== null && zone.current) {
      zone.current.focus();
      zone.current.setSelectionRange(curseur.current, curseur.current);
      curseur.current = null;
    }
  }, [texte]);

  // nouvelle puce reçue depuis l'aperçu : insérée dans le message
  useEffect(() => {
    if (puce) citer(puce.ref);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puce]);

  const envoyer = async () => {
    const msg = texte.trim();
    if (!msg || occupe) return;
    setTexte("");
    setMessages((m) => [...m, { de: "moi", texte: msg }]);
    const refs = Object.entries(connues).filter(([lab]) => msg.includes(lab)).map(([, r]) => r);
    const nouvelleValeur = remplacementSimple(msg);

    // 1. réglage chiffré (« [Clip 2] à 2 s ») : appliqué tout de suite, sans IA
    if (refs.length === 1 && adaptateur.rapideTexte) {
      const r = adaptateur.rapideTexte(doc, refs[0], msg);
      if (r) {
        setHistorique((h) => [...h, doc]);
        setDoc(r.doc);
        const ok = await enregistrer(r.doc);
        setMessages((m) => [...m, ok ? { de: "studio", texte: `Fait : ${adaptateur.etiquette(refs[0], doc)} ${r.quoi}.` } : { de: "studio", texte: "Modifié à l'écran, mais pas enregistré (voir le message en haut de l'éditeur).", erreur: true }]);
        return;
      }
    }

    // 2. remplacement simple : appliqué tout de suite, sans IA
    if (refs.length === 1 && nouvelleValeur) {
      const d = adaptateur.rapide(doc, refs[0], nouvelleValeur);
      if (d) {
        setHistorique((h) => [...h, doc]);
        setDoc(d);
        const ok = await enregistrer(d);
        setMessages((m) => [...m, ok ? { de: "studio", texte: `Fait : ${adaptateur.etiquette(refs[0], doc)} devient « ${adaptateur.affiche?.(d, refs[0]) ?? nouvelleValeur} ».` } : { de: "studio", texte: "Modifié à l'écran, mais pas enregistré (voir le message en haut de l'éditeur).", erreur: true }]);
        return;
      }
    }

    // 3. le reste passe par Claude Code (ton abonnement), qui modifie le fichier du projet
    setOccupe(true);
    if (!(await enregistrer())) {
      setOccupe(false);
      setMessages((m) => [...m, { de: "studio", texte: "Enregistrement impossible : la demande n'a pas été envoyée.", erreur: true }]);
      return;
    }
    setHistorique((h) => [...h, doc]);
    setMessages((m) => [...m, { de: "studio", texte: "Claude s'en occupe…" }]);
    let r: { ok: boolean; reponse: string };
    try {
      r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ genre, id, message: msg, nouvelle, refs: refs.map((x) => ({ etiquette: adaptateur.etiquette(x, doc), chemin: adaptateur.chemin(x), valeur: adaptateur.valeur(doc, x) })) }),
      }).then((x) => x.json());
    } catch {
      r = { ok: false, reponse: "Le Studio ne répond pas (serveur arrêté ?)." };
    }
    setNouvelle(false);
    await recharger();
    if (!r.ok) setHistorique((h) => h.slice(0, -1)); // rien n'a changé : pas d'étape à annuler
    setMessages((m) => [...m.slice(0, -1), { de: "studio", texte: r.reponse, erreur: !r.ok }]);
    setOccupe(false);
  };

  const annuler = async () => {
    const precedent = historique[historique.length - 1];
    if (!precedent) return;
    setHistorique((h) => h.slice(0, -1));
    setDoc(precedent);
    await enregistrer(precedent);
    setMessages((m) => [...m, { de: "studio", texte: "Dernière modification annulée." }]);
  };

  const labSuggestion = suggestion ? adaptateur.etiquette(suggestion, doc) : null;

  return (
    <div className="carte chat" style={{ padding: 14, marginBottom: 0 }}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 8 }}>
        <strong>Chat</strong>
        <button
          className="petit"
          style={{ marginLeft: "auto" }}
          disabled={occupe}
          title="Claude oublie la conversation en cours et repart de zéro"
          onClick={() => {
            setNouvelle(true);
            setMessages([{ de: "studio", texte: accueil }]);
          }}
        >
          Nouvelle conversation
        </button>
        <button style={{ marginLeft: 8, padding: "5px 10px" }} disabled={!historique.length || occupe} onClick={annuler}>Annuler</button>
      </div>
      <div ref={fil} style={{ ...(remplir ? { flex: 1, minHeight: 0 } : { maxHeight: hauteur }), overflowY: "auto", display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
        {messages.map((m, i) => (
          <div key={i} style={{ alignSelf: m.de === "moi" ? "flex-end" : "flex-start", maxWidth: "88%", background: m.de === "moi" ? "#2a2a33" : "transparent", border: m.de === "moi" ? "none" : "1px solid var(--bord)", borderRadius: 10, padding: "8px 10px", fontSize: 14, lineHeight: 1.4, color: m.erreur ? "var(--alerte)" : undefined, whiteSpace: "pre-wrap" }}>
            {m.texte.split(/(\[[^\]]+\])/g).map((s, k) => (s.startsWith("[") ? <span key={k} className="puce">{s.slice(1, -1)}</span> : s))}
          </div>
        ))}
      </div>
      {labSuggestion && !texte.includes(labSuggestion) && (
        <button className="puce-suggeree" onClick={() => citer(suggestion as R)} title="Poser cet élément dans la phrase, là où est le curseur (on peut en poser plusieurs)">
          + citer <span className="puce">{labSuggestion.slice(1, -1)}</span>
        </button>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <textarea
          ref={zone}
          rows={2}
          style={{ minWidth: 0, flex: 1 }}
          placeholder={exemple}
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              envoyer();
            }
          }}
        />
        <button className="principal" disabled={!texte.trim() || occupe} onClick={envoyer}>Envoyer</button>
      </div>
    </div>
  );
}
