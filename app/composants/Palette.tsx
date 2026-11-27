"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { lireCommandes, type Commande } from "../../lib/commandes";
import { LIENS } from "../Entete";

// Palette de commandes : Ctrl+K (ou ⌘K) n'importe où. On tape quelques lettres, Entrée, c'est fait.
// Elle montre les commandes de la page ouverte, les pages du Studio et tous les projets.

type Projet = { id: string; nom: string; genre: "montage" | "publication" | "modele"; sorte: string };

const sansAccents = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Score de correspondance floue : toutes les lettres dans l'ordre, bonus aux débuts de mots et aux suites. */
const score = (texte: string, q: string) => {
  if (!q) return 1;
  const t = sansAccents(texte);
  if (t.includes(q)) return 100 - t.indexOf(q) + (t.startsWith(q) ? 50 : 0);
  let i = 0;
  let s = 0;
  let suite = 0;
  for (const c of q) {
    const k = t.indexOf(c, i);
    if (k < 0) return 0;
    suite = k === i ? suite + 1 : 0;
    s += 1 + suite * 2 + (k === 0 || t[k - 1] === " " ? 3 : 0);
    i = k + 1;
  }
  return s;
};

export function Palette() {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [q, setQ] = useState("");
  const [actif, setActif] = useState(0);
  const [projets, setProjets] = useState<Projet[]>([]);
  const [commandesPage, setCommandesPage] = useState<Commande[]>([]);
  const champ = useRef<HTMLInputElement>(null);
  const liste = useRef<HTMLDivElement>(null);

  const ouvrir = () => {
    setQ("");
    setActif(0);
    setCommandesPage(lireCommandes());
    setOuvert(true);
    setTimeout(() => champ.current?.focus(), 0);
    fetch("/api/bibliotheque")
      .then((r) => r.json())
      .then((l: Projet[]) => setProjets(l.filter((p) => p.sorte !== "Projet supprimé")))
      .catch(() => {});
  };
  const ouvrirRef = useRef(ouvrir);
  useEffect(() => {
    ouvrirRef.current = ouvrir;
  });

  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOuvert((o) => {
          if (!o) ouvrirRef.current();
          return !o;
        });
      }
    };
    const surDemande = () => ouvrirRef.current();
    window.addEventListener("keydown", touche);
    window.addEventListener("studio-palette", surDemande);
    return () => {
      window.removeEventListener("keydown", touche);
      window.removeEventListener("studio-palette", surDemande);
    };
  }, []);

  const toutes = useMemo<Commande[]>(() => {
    const creer: Commande[] = [
      { id: "nouveau", nom: "Nouveau projet vidéo", groupe: "Studio", motsCles: "créer", action: () => router.push("/?nouveau=1") },
      { id: "nouvelle-pub", nom: "Nouvelle story ou post", groupe: "Studio", motsCles: "créer publication", action: () => router.push("/publications") },
    ];
    const pages: Commande[] = LIENS.map((l) => ({ id: `page-${l.href}`, nom: `Aller à : ${l.nom}`, groupe: "Studio", action: () => router.push(l.href) }));
    const ouvrirProjet: Commande[] = projets.map((p) => ({
      id: `projet-${p.genre}-${p.id}`,
      nom: p.nom,
      groupe: "Projets",
      motsCles: `${p.sorte} ouvrir`,
      raccourci: p.sorte,
      action: () => router.push(p.genre === "modele" ? `/modele?id=${p.id}` : p.genre === "montage" ? `/montage?id=${p.id}` : `/publications?id=${p.id}`),
    }));
    return [...commandesPage, ...creer, ...pages, ...ouvrirProjet];
  }, [commandesPage, projets, router]);

  const nq = sansAccents(q.trim());
  const resultats = useMemo(
    () =>
      toutes
        .map((c, ordre) => ({ c, s: Math.max(score(c.nom, nq), score(`${c.groupe} ${c.motsCles ?? ""}`, nq) * 0.6), ordre }))
        .filter((x) => x.s > 0)
        .sort((a, b) => (nq ? b.s - a.s : 0) || a.ordre - b.ordre)
        .slice(0, 60)
        .map((x) => x.c),
    [toutes, nq],
  );

  useEffect(() => {
    liste.current?.querySelector<HTMLElement>(`[data-k="${actif}"]`)?.scrollIntoView({ block: "nearest" });
  }, [actif]);

  if (!ouvert) return null;
  const lancer = (c: Commande | undefined) => {
    if (!c) return;
    setOuvert(false);
    setTimeout(c.action, 0);
  };
  return (
    <div className="palette-fond" onPointerDown={(e) => e.target === e.currentTarget && setOuvert(false)}>
      <div className="palette" role="dialog" aria-label="Palette de commandes">
        <input
          ref={champ}
          className="palette-champ"
          placeholder="Une commande, une page, un projet…"
          value={q}
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-liste"
          aria-activedescendant={resultats[actif] ? `pal-${actif}` : undefined}
          onChange={(e) => {
            setQ(e.target.value);
            setActif(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOuvert(false);
            else if (e.key === "ArrowDown") {
              e.preventDefault();
              setActif((a) => Math.min(resultats.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActif((a) => Math.max(0, a - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              lancer(resultats[actif]);
            }
          }}
        />
        <div className="palette-liste" ref={liste} id="palette-liste" role="listbox">
          {resultats.length === 0 && <p className="aide petite" style={{ padding: "10px 14px" }}>Rien ne correspond.</p>}
          {resultats.map((c, k) => (
            <div key={c.id}>
              {!nq && (k === 0 || resultats[k - 1].groupe !== c.groupe) && <div className="palette-groupe">{c.groupe}</div>}
              <div
                id={`pal-${k}`}
                data-k={k}
                role="option"
                aria-selected={k === actif}
                className={`palette-item${k === actif ? " actif" : ""}`}
                onPointerMove={() => setActif(k)}
                onClick={() => lancer(c)}
              >
                <span>{c.nom}</span>
                {c.raccourci && <kbd>{c.raccourci}</kbd>}
              </div>
            </div>
          ))}
        </div>
        <div className="palette-pied">↑↓ choisir · Entrée lancer · Échap fermer · Ctrl+K partout</div>
      </div>
    </div>
  );
}
