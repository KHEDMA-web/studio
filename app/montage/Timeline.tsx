"use client";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as PE } from "react";
import { dureeProjet, placerClips, type ClipPlace } from "../../engine/montage/calcul";
import type { PisteAudio, ProjetMontage } from "../../engine/schema";
import { memeRef, temps, type RefM } from "../../lib/elements-montage";
import { deplacerClip, etirerPlan, glisserContenu, glisserPlan, roller, round } from "./operations";
import { dureeMedia, useDuree, useOnde, useVignettes } from "./medias";

// Les outils de la timeline, comme dans un logiciel de montage pro (mêmes touches que Premiere).
export type Outil = "selection" | "lame" | "roll" | "slip" | "slide" | "vitesse";
const OUTILS: { id: Outil; icone: string; nom: string; touche: string; aide: string }[] = [
  { id: "selection", icone: "↖", nom: "Sélection", touche: "V", aide: "Choisir, déplacer un plan, tirer ses bords pour le raccourcir" },
  { id: "lame", icone: "✂", nom: "Lame", touche: "C", aide: "Chaque clic dans un plan le coupe à cet endroit" },
  { id: "roll", icone: "⇹", nom: "Raccord", touche: "N", aide: "Tirer un bord déplace la coupe entre deux plans : l'un s'allonge, l'autre raccourcit, le film garde sa durée" },
  { id: "slip", icone: "⇔", nom: "Contenu", touche: "Y", aide: "Glisser dans un plan change le passage du rush montré, sans bouger le plan" },
  { id: "slide", icone: "⇄", nom: "Glissement", touche: "U", aide: "Glisser un plan le déplace entre ses voisins, qui s'ajustent" },
  { id: "vitesse", icone: "⏱", nom: "Vitesse", touche: "R", aide: "Tirer un bord accélère ou ralentit le plan : il garde le même passage du rush" },
];
// durées des rushs, connues au fil des gestes (pour ne jamais dépasser la fin d'un fichier)
const dureesConnues = new Map<string, number>();
const connaitre = (sources: (string | undefined)[]) =>
  sources.forEach((s) => s && !dureesConnues.has(s) && dureeMedia(s).then((d) => d > 0 && dureesConnues.set(s, d)));
const durees = (s: string) => dureesConnues.get(s);

// Timeline : règle, clips (avec transitions), titres animés, mots des sous-titres, voix, musique, bruitages.
// Glisser un clip le déplace, ses bords le raccourcissent ; glisser la voix, la musique ou un bruitage le décale.

export type Modifier = (fn: (p: ProjetMontage) => ProjetMontage, cle?: string) => void;

const ETIQ = 92;
// hauteurs des pistes : les six tiennent ensemble sur un écran de portable (1366 × 768)
const H = { regle: 22, video: 54, broll: 26, titres: 24, mots: 24, voix: 32, musique: 30, bruitages: 24 };
const PAS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60];
// bornes du zoom, en pixels par seconde : du film entier au détail de l'image
const PPS_MIN = 8;
const PPS_MAX = 600;

/** Suit le pointeur jusqu'au relâchement ; `bouge` vaut faux pour un simple clic. */
/** Rend un élément de la timeline atteignable au clavier : Tab le choisit (comme un clic). */
const focalisable = (nom: string, choisir: () => void) => ({
  tabIndex: 0,
  role: "button" as const,
  "aria-label": nom,
  onFocus: choisir,
  onKeyDown: (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      choisir();
    }
  },
});

const suivre = (e: PE, surMouvement: (dx: number) => void, surFin: (dx: number, bouge: boolean) => void) => {
  e.preventDefault();
  e.stopPropagation();
  const x0 = e.clientX;
  let bouge = false;
  const move = (ev: PointerEvent) => {
    const dx = ev.clientX - x0;
    if (!bouge && Math.abs(dx) < 4) return;
    bouge = true;
    surMouvement(dx);
  };
  const up = (ev: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    surFin(ev.clientX - x0, bouge);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
};

export function Timeline({ projet, frame, enLecture, selection, choisir: choisirSimple, groupe = [], basculerGroupe, etendreGroupe, allerA, basculerLecture, modifier, couper, supprimer, ajouterTitre, sons }: {
  groupe?: RefM[];
  basculerGroupe?: (r: RefM) => void;
  etendreGroupe?: (r: RefM) => void;
  projet: ProjetMontage;
  frame: number;
  enLecture: boolean;
  selection: RefM | null;
  choisir: (r: RefM | null) => void;
  allerA: (t: number) => void;
  basculerLecture: () => void;
  modifier: Modifier;
  couper: (instant?: number) => void;
  supprimer: () => void;
  ajouterTitre: () => void;
  sons: Record<string, number>; // durée des bruitages connus, par fichier
}) {
  const fps = projet.format.fps;
  const places = useMemo(() => placerClips(projet.clips), [projet.clips]);
  const ondeVoix = useOnde(projet.voix?.fichier);
  const ondeMusique = useOnde(projet.musique?.fichier);
  const dureeFilm = dureeProjet(projet);
  // la timeline montre aussi ce qui dépasse la fin du film (voix ou musique plus longues), en grisé
  const finPiste = (p: PisteAudio | undefined, o: { duree: number } | null | undefined) =>
    p ? (p.debut ?? 0) + (p.duree ?? Math.max(0, (o?.duree ?? 0) - (p.entree ?? 0))) : 0;
  const duree = Math.max(dureeFilm, finPiste(projet.voix, ondeVoix), finPiste(projet.musique, ondeMusique), 1);
  const [pps, setPps] = useState(90); // pixels par seconde
  const [outil, setOutil] = useState<Outil>("selection");
  const decoupe = outil === "lame";
  const [aimant, setAimant] = useState(true); // colle aux bords des plans, au curseur et au début
  const defile = useRef<HTMLDivElement>(null);
  const t = frame / fps;
  const largeur = duree * pps + 240;

  // où placer la vue après le changement de zoom : appliqué une fois la nouvelle largeur posée
  const scrollVoulu = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (scrollVoulu.current !== null && defile.current) {
      defile.current.scrollLeft = scrollVoulu.current;
      scrollVoulu.current = null;
    }
  }, [pps]);

  /** Zoome en gardant fixe le point visé : l'instant sous la souris ne bouge pas,
   *  et sans souris c'est le milieu de la vue qui reste en place. Comme dans un vrai éditeur. */
  const zoomer = useCallback((facteur: number, ancreClientX?: number) => {
    const n = Math.max(PPS_MIN, Math.min(PPS_MAX, pps * facteur));
    if (n === pps) return;
    const d = defile.current;
    if (d) {
      const r = d.getBoundingClientRect();
      const x = ancreClientX != null ? ancreClientX - r.left : d.clientWidth / 2;
      const instant = (d.scrollLeft + x) / pps;
      scrollVoulu.current = Math.max(0, instant * n - x);
    }
    setPps(n);
  }, [pps]);

  /** Tout le film d'un coup dans la largeur disponible. */
  const ajuster = useCallback(() => {
    const d = defile.current;
    if (!d) return;
    scrollVoulu.current = 0;
    setPps(Math.max(PPS_MIN, Math.min(PPS_MAX, (d.clientWidth - 24) / duree)));
  }, [duree]);

  // molette : Ctrl (ou ⌘) pour zoomer sur le point visé, Maj pour défiler à l'horizontale
  useEffect(() => {
    const d = defile.current;
    if (!d) return;
    const roue = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        zoomer(Math.pow(0.9985, e.deltaY), e.clientX);
      } else if (e.shiftKey && e.deltaX === 0) {
        e.preventDefault();
        d.scrollLeft += e.deltaY;
      }
    };
    d.addEventListener("wheel", roue, { passive: false });
    return () => d.removeEventListener("wheel", roue);
  }, [zoomer]);

  // clavier : + et - zooment autour du curseur de lecture (hors champs de saisie)
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      const c = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(c.tagName) || c.isContentEditable || e.ctrlKey || e.metaKey) return;
      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        zoomer(1.3);
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        zoomer(1 / 1.3);
      } else if (e.key.toLowerCase() === "c") {
        e.preventDefault();
        setOutil((o) => (o === "lame" ? "selection" : "lame"));
      } else if (!e.shiftKey && !e.altKey && OUTILS.some((o) => o.touche.toLowerCase() === e.key.toLowerCase())) {
        e.preventDefault();
        setOutil(OUTILS.find((o) => o.touche.toLowerCase() === e.key.toLowerCase())!.id);
      } else if (e.key === "Escape") {
        setOutil("selection");
      }
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [zoomer]);

  // en lecture, la vue suit le curseur
  useEffect(() => {
    const d = defile.current;
    if (!d || !enLecture) return;
    const x = t * pps;
    if (x > d.scrollLeft + d.clientWidth - 60 || x < d.scrollLeft) d.scrollLeft = Math.max(0, x - 120);
  }, [t, pps, enLecture]);

  const xVersT = (clientX: number) => {
    const d = defile.current!;
    const r = d.getBoundingClientRect();
    return Math.max(0, (clientX - r.left + d.scrollLeft) / pps);
  };
  // points où ça colle : début, bords de chaque plan, fin du film, curseur de lecture
  const pointsAimant = useMemo(() => {
    const l = [0, dureeFilm];
    for (const p of places) {
      l.push(p.debut);
      l.push(p.debut + p.duree);
    }
    return l;
  }, [places, dureeFilm]);
  /** Colle sur le point remarquable le plus proche (8 px). Alt pendant le glisser désactive. */
  const aimanter = (v: number, actif: boolean) => {
    if (!actif) return v;
    let meilleur = v;
    let ecart = 8 / pps;
    for (const p of [...pointsAimant, t]) {
      const e = Math.abs(p - v);
      if (e < ecart) {
        ecart = e;
        meilleur = p;
      }
    }
    return meilleur;
  };

  // touches tenues pendant le dernier clic : Ctrl (ou ⌘) ajoute au groupe, Maj étend la sélection
  const touches = useRef({ ctrl: false, maj: false });
  /** Choisir un élément en tenant compte de Ctrl / Maj (sélection multiple, comme dans un explorateur de fichiers). */
  const choisir = (r: RefM | null) => {
    const m = touches.current;
    touches.current = { ctrl: false, maj: false };
    if (r && m.ctrl && basculerGroupe) basculerGroupe(r);
    else if (r && m.maj && etendreGroupe) etendreGroupe(r);
    else choisirSimple(r);
  };

  // outil Découper : une fois armé, chaque clic dans un plan le coupe à cet endroit (la lame d'un vrai éditeur)
  const clicDecoupe = (e: PE) => {
    touches.current = { ctrl: e.ctrlKey || e.metaKey, maj: e.shiftKey };
    if (!decoupe) return;
    if (!(e.target as HTMLElement).closest(".tl-clip")) return;
    e.preventDefault();
    e.stopPropagation();
    couper(xVersT(e.clientX));
  };
  const glisserCurseur = (e: PE) => {
    e.preventDefault();
    allerA(xVersT(e.clientX));
    const move = (ev: PointerEvent) => allerA(xVersT(ev.clientX));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  // clic dans le vide d'une piste : on désélectionne et on place le curseur
  const fond = (e: PE) => {
    if (e.target !== e.currentTarget) return;
    choisir(null);
    glisserCurseur(e);
  };

  const pas = PAS.find((p) => p * pps >= 64) ?? 60;
  const graduations = [];
  for (let s = 0; s <= duree + 2; s += pas) graduations.push(round(s));

  const mots = projet.sousTitres?.mots ?? [];
  const sel = (r: RefM) => memeRef(selection, r) || groupe.some((g) => memeRef(g, r));

  return (
    <div className="carte timeline" style={{ padding: 0 }}>
      <div className="tl-barre">
        <button className="principal bouton-lecture" onClick={basculerLecture} title={enLecture ? "Pause (Espace)" : "Lecture (Espace)"} aria-label={enLecture ? "Pause" : "Lecture"}>{enLecture ? "❚❚" : "▶"}<span className="libelle">{enLecture ? " Pause" : " Lecture"}</span></button>
        <span className="tl-temps">{temps(t)}.{String(Math.floor((t % 1) * 100)).padStart(2, "0")} / {temps(dureeFilm)}.{String(Math.floor((dureeFilm % 1) * 100)).padStart(2, "0")}</span>
        <button onClick={() => couper()} title="Couper le plan sous le curseur (S)" aria-label="Couper au curseur">⌇<span className="libelle"> Couper</span></button>
        <div className="tl-outils" role="radiogroup" aria-label="Outil de la timeline">
          {OUTILS.map((o) => (
            <button
              key={o.id}
              role="radio"
              aria-checked={outil === o.id}
              className={outil === o.id ? "actif" : ""}
              onClick={() => setOutil(o.id)}
              title={`${o.nom} (${o.touche}) : ${o.aide}`}
              aria-label={o.nom}
            >
              {o.icone}
            </button>
          ))}
        </div>
        <button
          className={aimant ? "actif" : ""}
          onClick={() => setAimant((a) => !a)}
          title="Aimant : colle aux bords des plans, au curseur et au début. Alt pendant le glisser pour l'ignorer."
          aria-pressed={aimant}
        >
          🧲<span className="libelle"> Aimant</span>
        </button>
        <button onClick={supprimer} disabled={!selection || !["clip", "bruitage", "mot", "transition", "titre", "incrustation"].includes(selection.type)} title={groupe.length > 1 ? `Supprimer les ${groupe.length} éléments choisis (Suppr)` : "Supprimer l'élément choisi (Suppr)"} aria-label="Supprimer l'élément choisi">🗑<span className="libelle"> Supprimer</span></button>
        <button onClick={ajouterTitre} title="Ajouter un titre animé au curseur (T)" aria-label="Ajouter un titre au curseur">+ T<span className="libelle">itre</span></button>
        <details className="raccourcis">
          <summary title="Raccourcis clavier" aria-label="Raccourcis clavier">⌨ ?</summary>
          <ul>
            <li><kbd>Espace</kbd> lecture / pause · <kbd>K</kbd> pause · <kbd>L</kbd> lecture · <kbd>J</kbd> recule d&apos;une seconde</li>
            <li><kbd>←</kbd> <kbd>→</kbd> image par image (<kbd>Maj</kbd> : une seconde) · <kbd>Début</kbd> <kbd>Fin</kbd></li>
            <li><kbd>S</kbd> couper au curseur · outils : <kbd>V</kbd> sélection, <kbd>C</kbd> lame, <kbd>N</kbd> raccord (roll), <kbd>Y</kbd> contenu (slip), <kbd>U</kbd> glissement (slide), <kbd>R</kbd> vitesse</li>
            <li>Visionneuse : <kbd>,</kbd> insérer au curseur · <kbd>.</kbd> écraser au curseur (rien ne se décale)</li>
            <li><kbd>Q</kbd> retire le début du plan jusqu&apos;au curseur · <kbd>W</kbd> retire la fin</li>
            <li><kbd>T</kbd> titre au curseur · <kbd>Suppr</kbd> supprimer l&apos;élément choisi</li>
            <li><kbd>Ctrl+Z</kbd> annuler · <kbd>Ctrl+Maj+Z</kbd> ou <kbd>Ctrl+Y</kbd> rétablir</li>
            <li><kbd>+</kbd> <kbd>−</kbd> zoom · <kbd>Ctrl</kbd>+molette : zoom · <kbd>Maj</kbd>+molette : défiler</li>
            <li><kbd>Tab</kbd> passe d&apos;un élément de la timeline à l&apos;autre · <kbd>Alt</kbd> en glissant : sans aimant</li>
            <li>Glisse des fichiers sur la timeline : ils vont dans le dossier medias et au montage.</li>
          </ul>
        </details>
        <div className="tl-zoom">
          <button className="petit" onClick={() => zoomer(1 / 1.3)} disabled={pps <= PPS_MIN} title="Dézoomer (−)">−</button>
          <input
            type="range"
            min={PPS_MIN}
            max={PPS_MAX}
            step={1}
            value={Math.round(pps)}
            onChange={(e) => zoomer(Number(e.target.value) / pps)}
            title="Zoom de la timeline"
            aria-label="Zoom de la timeline"
          />
          <button className="petit" onClick={() => zoomer(1.3)} disabled={pps >= PPS_MAX} title="Zoomer (+)">+</button>
          <button className="petit" onClick={ajuster} title="Voir tout le film d'un coup">Ajuster</button>
        </div>
      </div>
      <div className="tl-corps">
        <div className="tl-etiquettes" style={{ width: ETIQ }}>
          <div style={{ height: H.regle }} />
          <div style={{ height: H.video }}>Vidéo</div>
          <div style={{ height: H.broll }} title="Plans posés par-dessus : plans de coupe, images dans l'image">B-roll</div>
          <div style={{ height: H.titres }}>
            Titres
            <button className="tl-m" onClick={(e) => { e.stopPropagation(); ajouterTitre(); }} title="Ajouter un titre au curseur (T)" aria-label="Ajouter un titre au curseur">+</button>
          </div>
          <div style={{ height: H.mots }} className={`cliquable${sel({ type: "sous-titres" }) ? " actif" : ""}`} onClick={() => choisir({ type: "sous-titres" })} {...focalisable("Réglages des sous-titres", () => choisir({ type: "sous-titres" }))} onFocus={undefined}>Sous-titres</div>
          <div style={{ height: H.voix }} className={`cliquable${sel({ type: "voix" }) ? " actif" : ""}`} onClick={() => choisir({ type: "voix" })} {...focalisable("Réglages de la voix", () => choisir({ type: "voix" }))} onFocus={undefined}>
            Voix
            {projet.voix && <BoutonMuet piste={projet.voix} type="voix" modifier={modifier} />}
          </div>
          <div style={{ height: H.musique }} className={`cliquable${sel({ type: "musique" }) ? " actif" : ""}`} onClick={() => choisir({ type: "musique" })} {...focalisable("Réglages de la musique", () => choisir({ type: "musique" }))} onFocus={undefined}>
            Musique
            {projet.musique && <BoutonMuet piste={projet.musique} type="musique" modifier={modifier} />}
          </div>
          <div style={{ height: H.bruitages }}>Bruitages</div>
        </div>
        <div className="tl-defile" ref={defile}>
          <div className={`tl-contenu outil-${outil}${decoupe ? " decoupe" : ""}`} style={{ width: largeur }} onPointerDownCapture={clicDecoupe}>
            {/* règle */}
            <div className="tl-regle" style={{ height: H.regle }} onPointerDown={glisserCurseur}>
              {graduations.map((s) => (
                <div key={s} className="tl-grad" style={{ left: s * pps }}>
                  <span>{pas < 1 ? s.toFixed(pas < 0.5 ? 2 : 1).replace(".", ",") : temps(s)}</span>
                </div>
              ))}
            </div>

            {/* vidéo */}
            <div className="tl-piste" style={{ height: H.video }} onPointerDown={fond}>
              {places.map((c) => (
                <BlocClip key={c.id} c={c} projet={projet} places={places} pps={pps} choisi={sel({ type: "clip", index: c.index })} choisir={choisir} modifier={modifier} outil={outil} />
              ))}
              {places.slice(0, -1).map((c, i) => {
                const suivant = places[i + 1];
                const tr = suivant.transitionEntree;
                const choisi = sel({ type: "transition", index: i });
                return tr ? (
                  <div
                    key={`tr-${c.id}`}
                    {...focalisable(`Transition ${i + 1} vers ${i + 2} : ${tr.type}`, () => choisir({ type: "transition", index: i }))}
                    className={`tl-transition${choisi ? " choisi" : ""}`}
                    style={{ left: suivant.debut * pps, width: Math.max(14, tr.duree * pps) }}
                    title={`Transition ${i + 1}→${i + 2} : ${tr.type}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      choisir({ type: "transition", index: i });
                    }}
                  >
                    <span>{tr.type}</span>
                  </div>
                ) : (
                  <div
                    key={`tr-${c.id}`}
                    {...focalisable(`Coupe franche ${i + 1} vers ${i + 2}`, () => choisir({ type: "transition", index: i }))}
                    className={`tl-coupe${choisi ? " choisi" : ""}`}
                    style={{ left: c.fin * pps - 9 }}
                    title={`Coupe franche ${i + 1}→${i + 2} : clique pour mettre une transition`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      choisir({ type: "transition", index: i });
                    }}
                  >
                    +
                  </div>
                );
              })}
              {!places.length && <div className="tl-vide">Ajoute des vidéos ou des photos depuis l&apos;onglet Médias.</div>}
            </div>

            {/* B-roll : posés par-dessus la piste vidéo, on les glisse, les bords les raccourcissent */}
            <div className="tl-piste" style={{ height: H.broll }} onPointerDown={fond}>
              {(projet.incrustations ?? []).map((x, i) => (
                <BlocIncrustation key={x.id} x={x} i={i} pps={pps} choisi={sel({ type: "incrustation", index: i })} choisir={choisir} modifier={modifier} aimanter={aimanter} aimant={aimant} />
              ))}
              {!(projet.incrustations ?? []).length && <div className="tl-vide">B-roll : onglet Médias, « + B-roll » sur une vidéo ou une photo (posée au curseur).</div>}
            </div>

            {/* titres animés : on les glisse, les bords les rallongent */}
            <div className="tl-piste" style={{ height: H.titres }} onPointerDown={fond}>
              {(projet.titres ?? []).map((x, i) => (
                <div
                  key={x.id}
                  {...focalisable(`Titre ${x.texte.replace(/\s+/g, " ").slice(0, 30)}`, () => choisir({ type: "titre", index: i }))}
                  className={`tl-titre${sel({ type: "titre", index: i }) ? " choisi" : ""}`}
                  style={{ left: x.debut * pps, width: Math.max(26, (x.fin - x.debut) * pps) }}
                  title={`${x.texte.replace(/\s+/g, " ").slice(0, 40)} — ${x.debut.toFixed(1)} à ${x.fin.toFixed(1)} s`}
                  onPointerDown={(e) => {
                    choisir({ type: "titre", index: i });
                    const d0 = x.debut;
                    const f0 = x.fin;
                    const colle = aimant && !e.altKey;
                    const cle = `titre-${x.id}-${Date.now()}`;
                    suivre(
                      e,
                      (dx) =>
                        modifier((p) => {
                          const d = Math.max(0, aimanter(d0 + dx / pps, colle));
                          return { ...p, titres: (p.titres ?? []).map((y, k) => (k === i ? { ...y, debut: round(d), fin: round(d + (f0 - d0)) } : y)) };
                        }, cle),
                      () => {},
                    );
                  }}
                >
                  <span>{x.texte.replace(/[*]/g, "").replace(/\s+/g, " ").trim() || "Titre"}</span>
                  <div
                    className="tl-bord gauche"
                    title="Début du titre"
                    onPointerDown={(e) => {
                      const d0 = x.debut;
                      const colle = aimant && !e.altKey;
                      const cle = `titre-g-${x.id}-${Date.now()}`;
                      suivre(e, (dx) => modifier((p) => ({ ...p, titres: (p.titres ?? []).map((y, k) => (k === i ? { ...y, debut: round(Math.max(0, Math.min(y.fin - 0.2, aimanter(d0 + dx / pps, colle)))) } : y)) }), cle), () => {});
                    }}
                  />
                  <div
                    className="tl-bord droite"
                    title="Fin du titre"
                    onPointerDown={(e) => {
                      const f0 = x.fin;
                      const colle = aimant && !e.altKey;
                      const cle = `titre-d-${x.id}-${Date.now()}`;
                      suivre(e, (dx) => modifier((p) => ({ ...p, titres: (p.titres ?? []).map((y, k) => (k === i ? { ...y, fin: round(Math.max(y.debut + 0.2, aimanter(f0 + dx / pps, colle))) } : y)) }), cle), () => {});
                    }}
                  />
                </div>
              ))}
            </div>

            {/* sous-titres */}
            <div className="tl-piste" style={{ height: H.mots }} onPointerDown={fond}>
              {mots.map((m, i) => (
                <div
                  key={i}
                  {...focalisable(`Mot ${m.texte} à ${m.debut.toFixed(1)} s`, () => choisir({ type: "mot", index: i }))}
                  className={`tl-mot${sel({ type: "mot", index: i }) ? " choisi" : ""}${t >= m.debut && t < m.fin ? " dit" : ""}`}
                  style={{ left: m.debut * pps, width: Math.max(3, (m.fin - m.debut) * pps - 1) }}
                  title={`${m.texte} (${m.debut.toFixed(2)} → ${m.fin.toFixed(2)} s)`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    choisir({ type: "mot", index: i });
                    allerA(m.debut + 0.01);
                  }}
                >
                  {m.texte}
                </div>
              ))}
              {!mots.length && <div className="tl-vide">Pas de sous-titres : clique « Sous-titres » à gauche pour transcrire la voix.</div>}
            </div>

            <BlocAudio piste={projet.voix} type="voix" aimanter={aimanter} aimant={aimant} onde={ondeVoix} pps={pps} hauteur={H.voix} choisi={sel({ type: "voix" })} choisir={choisir} modifier={modifier} fond={fond} />
            <BlocAudio piste={projet.musique} type="musique" aimanter={aimanter} aimant={aimant} onde={ondeMusique} pps={pps} hauteur={H.musique} choisi={sel({ type: "musique" })} choisir={choisir} modifier={modifier} fond={fond} />

            {/* bruitages */}
            <div className="tl-piste" style={{ height: H.bruitages }} onPointerDown={fond}>
              {(projet.bruitages ?? []).map((b, i) => (
                <div
                  key={b.id}
                  {...focalisable(`Bruitage ${b.son} à ${b.t.toFixed(1)} s`, () => choisir({ type: "bruitage", index: i }))}
                  className={`tl-bruitage${sel({ type: "bruitage", index: i }) ? " choisi" : ""}`}
                  style={{ left: b.t * pps, width: Math.max(30, (sons[b.fichier ?? `sfx/${b.son}.wav`] ?? 0.4) * pps) }}
                  title={`${b.son} à ${b.t.toFixed(2)} s`}
                  onPointerDown={(e) => {
                    choisir({ type: "bruitage", index: i });
                    const t0 = b.t;
                    const colle = aimant && !e.altKey;
                    const cle = `bruitage-${b.id}-${Date.now()}`;
                    suivre(e, (dx) => modifier((p) => ({ ...p, bruitages: (p.bruitages ?? []).map((x, k) => (k === i ? { ...x, t: round(Math.max(0, aimanter(t0 + dx / pps, colle))) } : x)) }), cle), () => {});
                  }}
                >
                  {b.son}
                </div>
              ))}
            </div>

            <div className="tl-hors-film" style={{ left: dureeFilm * pps }} title="Après la fin du film : non exporté" />
            {(projet.reperes ?? []).map((r, i) => (
              <div
                key={`rep-${i}-${r.t}`}
                className="tl-repere"
                style={{ left: r.t * pps, ["--c" as string]: r.couleur ?? "#ffcc4d" }}
                title={`${r.nom || `Repère ${i + 1}`} · ${temps(r.t)}\nClic : y aller · double-clic : renommer · clic droit : retirer`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  allerA(r.t);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  const nom = window.prompt("Nom du repère", r.nom ?? "");
                  if (nom !== null) modifier((p) => ({ ...p, reperes: (p.reperes ?? []).map((x, k) => (k === i ? { ...x, nom: nom.trim() || undefined } : x)) }), `repere-nom-${Date.now()}`);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  modifier((p) => ({ ...p, reperes: (p.reperes ?? []).filter((_, k) => k !== i) }), `repere-suppr-${Date.now()}`);
                }}
              >
                {r.nom && <span>{r.nom}</span>}
              </div>
            ))}
            <div className="tl-curseur" style={{ left: t * pps }} />
          </div>
        </div>
      </div>
    </div>
  );
}

function BlocClip({ c, projet, places, pps, choisi, choisir, modifier, outil }: {
  outil: Outil;
  c: ClipPlace;
  projet: ProjetMontage;
  places: ClipPlace[];
  pps: number;
  choisi: boolean;
  choisir: (r: RefM | null) => void;
  modifier: Modifier;
}) {
  const [dx, setDx] = useState<number | null>(null);
  const [info, setInfo] = useState<string | null>(null); // ce que fait le geste en cours (« +0,40 s », « ×1,50 »…)
  const dureeSource = useDuree(c.type === "video" ? c.source : null);
  const largeur = (c.fin - c.debut) * pps;
  const hauteurVignette = H.video - 20;
  const lVignette = Math.max(24, (hauteurVignette * projet.format.largeur) / projet.format.hauteur);
  // les vignettes couvrent tout le plan : au-delà de 24 images, chacune s'étire (une vidéo longue ne paraît plus coupée)
  const n = Math.min(24, Math.max(1, Math.ceil(largeur / lVignette)));
  const instants = useMemo(
    () => Array.from({ length: n }, (_, k) => (c.entree ?? 0) + ((k + 0.5) / n) * c.duree * (c.vitesse ?? 1)),
    [n, c.entree, c.duree, c.vitesse],
  );
  const images = useVignettes(c.source, c.type, instants);
  // son du rush : on voit où il parle, où il se tait (là où couper)
  const ondeClip = useOnde(c.type === "video" ? c.source : null);
  const toileSon = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = toileSon.current;
    if (!cv || !ondeClip) return;
    const W = (cv.width = Math.max(1, Math.min(4000, Math.round(c.duree * 60))));
    const Hc = (cv.height = 18);
    const ctx = cv.getContext("2d")!;
    ctx.clearRect(0, 0, W, Hc);
    ctx.fillStyle = (c.volume ?? 1) > 0 ? "rgba(124,196,255,0.85)" : "rgba(160,160,170,0.35)";
    const a = (c.entree ?? 0) * ondeClip.parSeconde;
    const b = ((c.entree ?? 0) + c.duree * (c.vitesse ?? 1)) * ondeClip.parSeconde;
    for (let x = 0; x < W; x++) {
      const k = Math.min(ondeClip.pics.length - 1, Math.floor(a + (x / W) * (b - a)));
      const h = Math.min(1, (ondeClip.pics[k] ?? 0) * 1.4) * Hc;
      ctx.fillRect(x, Hc - h, 1, Math.max(1, h));
    }
  }, [ondeClip, c.entree, c.duree, c.vitesse, c.volume]);
  const i = c.index;

  const majClip = (fn: (x: ProjetMontage["clips"][number]) => ProjetMontage["clips"][number], cle: string) =>
    modifier((p) => ({ ...p, clips: p.clips.map((x, k) => (k === i ? fn(x) : x)) }), cle);

  const sec = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(2).replace(".", ",")} s`;
  /** Un geste d'outil : toutes les étapes partent du projet d'avant le geste (une seule étape d'annulation). */
  const geste = (e: PE, nom: string, applique: (p0: ProjetMontage, dt: number) => ProjetMontage, texte: (dt: number, p: ProjetMontage) => string) => {
    choisir({ type: "clip", index: i });
    connaitre([projet.clips[i - 1]?.source, projet.clips[i]?.source, projet.clips[i + 1]?.source]);
    const p0 = projet;
    const cle = `${nom}-${c.id}-${Date.now()}`;
    suivre(
      e,
      (dxp) => {
        const dt = dxp / pps;
        const n = applique(p0, dt);
        setInfo(texte(dt, n));
        modifier(() => n, cle);
      },
      () => setInfo(null),
    );
  };

  const bord = (cote: "gauche" | "droite") => (e: PE) => {
    if (outil === "roll") {
      // la coupe de gauche est celle avec le plan précédent
      const k = cote === "droite" ? i : i - 1;
      if (k < 0 || k >= projet.clips.length - 1) return;
      return geste(e, "roll", (p0, dt) => roller(p0, k, dt, durees), (_dt, n) => `Raccord ${sec(n.clips[k].duree - projet.clips[k].duree)}`);
    }
    if (outil === "vitesse") {
      const d0 = projet.clips[i].duree;
      return geste(e, "etirer", (p0, dt) => etirerPlan(p0, i, Math.max(0.2, d0 + (cote === "droite" ? dt : -dt))), (_dt, n) => `Vitesse ×${(n.clips[i].vitesse ?? 1).toFixed(2).replace(".", ",")} · ${n.clips[i].duree.toFixed(2).replace(".", ",")} s`);
    }
    choisir({ type: "clip", index: i });
    const clip0 = projet.clips[i];
    const v = clip0.vitesse ?? 1;
    const maxDuree = c.type === "video" && dureeSource ? (dureeSource - (clip0.entree ?? 0)) / v : 600;
    const cle = `bord-${clip0.id}-${Date.now()}`;
    suivre(
      e,
      (dxp) => {
        const dt = dxp / pps;
        if (cote === "droite") majClip((x) => ({ ...x, duree: round(Math.min(maxDuree, Math.max(0.2, clip0.duree + dt))) }), cle);
        else {
          // bord gauche : on retire (ou rend) du début du plan
          const minDt = c.type === "video" ? -(clip0.entree ?? 0) / v : -clip0.duree * 4;
          const d = Math.min(clip0.duree - 0.2, Math.max(minDt, dt));
          majClip((x) => ({ ...x, duree: round(clip0.duree - d), ...(c.type === "video" ? { entree: round((clip0.entree ?? 0) + d * v) } : {}) }), cle);
        }
      },
      () => {},
    );
  };

  const corps = (e: PE) => {
    if (outil === "slip" && c.type === "video") {
      // le contenu suit la main : glisser vers la droite montre un passage plus tôt dans le rush
      const v = c.vitesse ?? 1;
      return geste(e, "slip", (p0, dt) => glisserContenu(p0, i, -dt * v, durees), (_dt, n) => `Passage du rush à ${(n.clips[i].entree ?? 0).toFixed(2).replace(".", ",")} s`);
    }
    if (outil === "slide" && i > 0 && i < projet.clips.length - 1) {
      return geste(e, "slide", (p0, dt) => glisserPlan(p0, i, dt, durees), (_dt, n) => `Glissement ${sec(n.clips[i - 1].duree - projet.clips[i - 1].duree)}`);
    }
    choisir({ type: "clip", index: i });
    suivre(
      e,
      (d) => setDx(d),
      (d, bouge) => {
        setDx(null);
        if (!bouge) return;
        // nouvelle place : selon le centre du clip déplacé par rapport aux centres des autres
        const centre = (c.debut + c.fin) / 2 + d / pps;
        const vers = places.filter((x) => x.index !== i && (x.debut + x.fin) / 2 < centre).length;
        if (vers !== i) {
          modifier((p) => deplacerClip(p, i, vers), `deplacer-${Date.now()}`);
          choisir({ type: "clip", index: vers });
        }
      },
    );
  };

  return (
    <div
      {...focalisable(`Plan ${i + 1} : ${c.source.split("/").pop()}, ${c.duree.toFixed(1)} s`, () => choisir({ type: "clip", index: i }))}
      className={`tl-clip${choisi ? " choisi" : ""}${dx !== null ? " glisse" : ""}`}
      style={{ left: c.debut * pps, width: largeur, transform: dx !== null ? `translateX(${dx}px)` : undefined }}
      onPointerDown={corps}
      title={`${c.source} · ${c.duree.toFixed(2)} s`}
    >
      <div className="tl-vignettes">
        {images.map((src, k) => (
          <div key={k} style={{ backgroundImage: src ? `url("${src}")` : undefined }} />
        ))}
      </div>
      {c.type === "video" && <canvas ref={toileSon} className="tl-onde-clip" aria-hidden="true" />}
      {(c.sonAvant ?? 0) > 0 && <span className="tl-debord avant" style={{ width: (c.sonAvant ?? 0) * pps }} title={`Son ${c.sonAvant} s avant l'image (J-cut)`} />}
      {(c.sonApres ?? 0) > 0 && <span className="tl-debord apres" style={{ width: (c.sonApres ?? 0) * pps }} title={`Son ${c.sonApres} s après l'image (L-cut)`} />}
      {(c.cles ?? []).map((k, n) => (
        <span key={n} className="tl-cle" style={{ left: k.t * pps }} title={`Image clé à ${k.t.toFixed(2)} s : zoom ${(k.zoom ?? 1).toFixed(2)}`} aria-hidden="true" />
      ))}
      <div className="tl-clip-nom">
        {i + 1} · {c.source.split("/").pop()} <em>{c.duree.toFixed(1).replace(".", ",")} s{(c.vitesse ?? 1) !== 1 ? ` · ×${(c.vitesse ?? 1).toFixed(2).replace(".", ",").replace(/,?0+$/, "")}` : ""}</em>
      </div>
      {info && <span className="tl-info" role="status">{info}</span>}
      <div className="tl-bord gauche" onPointerDown={bord("gauche")} />
      <div className="tl-bord droite" onPointerDown={bord("droite")} />
    </div>
  );
}

/** Un B-roll sur sa piste : glisser le déplace ; bord gauche = couper le début, bord droit = la fin. */
function BlocIncrustation({ x, i, pps, choisi, choisir, modifier, aimanter, aimant }: {
  x: NonNullable<ProjetMontage["incrustations"]>[number];
  i: number;
  pps: number;
  choisi: boolean;
  choisir: (r: RefM | null) => void;
  modifier: Modifier;
  aimanter: (v: number, actif: boolean) => number;
  aimant: boolean;
}) {
  const dureeSource = useDuree(x.type === "video" ? x.source : null);
  const [image] = useVignettes(x.source, x.type, [(x.entree ?? 0) + Math.min(0.5, x.duree / 2)]);
  const maj = (fn: (y: typeof x) => typeof x, cle: string) =>
    modifier((p) => ({ ...p, incrustations: (p.incrustations ?? []).map((y, k) => (k === i ? fn(y) : y)) }), cle);
  const v = x.vitesse ?? 1;
  const maxDuree = x.type === "video" && dureeSource ? (dureeSource - (x.entree ?? 0)) / v : 600;
  return (
    <div
      {...focalisable(`B-roll ${i + 1} : ${x.source.split("/").pop()}`, () => choisir({ type: "incrustation", index: i }))}
      className={`tl-broll${choisi ? " choisi" : ""}`}
      style={{ left: x.debut * pps, width: Math.max(20, x.duree * pps) }}
      title={`${x.source} · ${x.debut.toFixed(1)} à ${(x.debut + x.duree).toFixed(1)} s`}
      onPointerDown={(e) => {
        choisir({ type: "incrustation", index: i });
        const d0 = x.debut;
        const colle = aimant && !e.altKey;
        const cle = `broll-${x.id}-${Date.now()}`;
        suivre(e, (dx) => maj((y) => ({ ...y, debut: round(Math.max(0, aimanter(d0 + dx / pps, colle))) }), cle), () => {});
      }}
    >
      {image && <span className="tl-broll-image" style={{ backgroundImage: `url("${image}")` }} />}
      <span>{i + 1} · {x.source.split("/").pop()}</span>
      <div
        className="tl-bord gauche"
        title="Couper le début"
        onPointerDown={(e) => {
          const d0 = x.debut;
          const e0 = x.entree ?? 0;
          const l0 = x.duree;
          const colle = aimant && !e.altKey;
          const cle = `broll-g-${x.id}-${Date.now()}`;
          suivre(e, (dx) => maj((y) => {
            const debut = Math.max(0, aimanter(d0 + dx / pps, colle));
            // on ne peut pas reculer avant le début du fichier
            const pris = Math.max(x.type === "video" ? -e0 / v : -d0, Math.min(l0 - 0.2, debut - d0));
            return { ...y, debut: round(d0 + pris), duree: round(l0 - pris), ...(x.type === "video" ? { entree: round(e0 + pris * v) } : {}) };
          }, cle), () => {});
        }}
      />
      <div
        className="tl-bord droite"
        title="Couper la fin"
        onPointerDown={(e) => {
          const d0 = x.debut;
          const l0 = x.duree;
          const colle = aimant && !e.altKey;
          const cle = `broll-d-${x.id}-${Date.now()}`;
          suivre(e, (dx) => maj((y) => ({ ...y, duree: round(Math.min(maxDuree, Math.max(0.2, aimanter(d0 + l0 + dx / pps, colle) - d0))) }), cle), () => {});
        }}
      />
    </div>
  );
}

/** Bouton M : coupe la piste à l'écoute et au rendu, sans la retirer du projet. */
function BoutonMuet({ piste, type, modifier }: { piste: PisteAudio; type: "voix" | "musique"; modifier: Modifier }) {
  return (
    <button
      className={`tl-m${piste.muet ? " actif" : ""}`}
      aria-pressed={Boolean(piste.muet)}
      title={piste.muet ? `Réactiver la ${type}` : `Couper la ${type} (elle reste dans le projet)`}
      onClick={(e) => {
        e.stopPropagation();
        modifier((p) => (p[type] ? { ...p, [type]: { ...p[type]!, muet: !p[type]!.muet } } : p), `muet-${type}-${Date.now()}`);
      }}
    >
      M
    </button>
  );
}

function BlocAudio({ piste, type, onde, pps, hauteur, choisi, choisir, modifier, fond, aimanter, aimant }: {
  piste: PisteAudio | undefined;
  type: "voix" | "musique";
  onde: ReturnType<typeof useOnde>;
  pps: number;
  hauteur: number;
  choisi: boolean;
  choisir: (r: RefM | null) => void;
  modifier: Modifier;
  fond: (e: PE) => void;
  aimanter: (v: number, actif: boolean) => number;
  aimant: boolean;
}) {
  const toile = useRef<HTMLCanvasElement>(null);
  const dureeFichier = onde?.duree ?? 4;
  // entree : où on démarre dans le fichier ; duree : combien on en garde (ex. 10 s d'une voix de 14 s)
  const entree = piste?.entree ?? 0;
  const dureeJouee = piste?.duree ?? Math.max(0.1, dureeFichier - entree);
  const largeur = dureeJouee * pps;
  const volume = piste?.volume ?? 1;
  useEffect(() => {
    const c = toile.current;
    if (!c || !onde) return;
    // 120 points par seconde de son gardé : indépendant du zoom, donc pas de redessin quand on zoome
    const W = Math.min(16000, Math.max(1, Math.round(dureeJouee * 120)));
    c.width = W;
    c.height = hauteur - 8;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, W, c.height);
    ctx.fillStyle = type === "voix" ? "#7cc4ff" : "#c79bff";
    const mid = c.height / 2;
    // on ne dessine que la tranche gardée du fichier
    const k0 = Math.floor((entree / dureeFichier) * onde.pics.length);
    const k1 = Math.max(k0 + 1, Math.round(((entree + dureeJouee) / dureeFichier) * onde.pics.length));
    for (let x = 0; x < W; x++) {
      const k = Math.min(onde.pics.length - 1, k0 + Math.floor((x / W) * (k1 - k0)));
      const a = Math.min(1, onde.pics[k] * volume) * mid;
      ctx.fillRect(x, mid - a, 1, Math.max(1, a * 2));
    }
  }, [onde, hauteur, type, volume, entree, dureeJouee, dureeFichier]);

  /** Bords : à droite on coupe la fin, à gauche on coupe le début (et la piste reste en place). */
  const rogner = (e: PE, cote: "gauche" | "droite") => {
    if (!piste) return;
    const d0 = piste.debut ?? 0;
    const e0 = entree;
    const l0 = dureeJouee;
    const colle = aimant && !e.altKey;
    const cle = `rogne-${type}-${Date.now()}`;
    suivre(
      e,
      (dx) => {
        const delta = dx / pps;
        modifier((p) => {
          const a = p[type];
          if (!a) return p;
          if (cote === "droite") {
            const fin = aimanter(d0 + l0 + delta, colle);
            const n = Math.max(0.1, Math.min(dureeFichier - e0, fin - d0));
            return { ...p, [type]: { ...a, duree: round(n) } };
          }
          const debutColle = aimanter(d0 + delta, colle);
          const ne = Math.max(0, Math.min(e0 + l0 - 0.1, e0 + (debutColle - d0)));
          const pris = ne - e0;
          return { ...p, [type]: { ...a, entree: round(ne), debut: round(Math.max(0, d0 + pris)), duree: round(l0 - pris) } };
        }, cle);
      },
      () => {},
    );
  };

  return (
    <div className="tl-piste" style={{ height: hauteur }} onPointerDown={fond}>
      {piste ? (
        <div
          {...focalisable(`${type === "voix" ? "Voix" : "Musique"} : ${piste.fichier.split("/").pop()}`, () => choisir({ type }))}
          className={`tl-audio ${type}${choisi ? " choisi" : ""}${piste.muet ? " muet" : ""}`}
          style={{ left: (piste.debut ?? 0) * pps, width: largeur }}
          title={`${piste.fichier} — ${dureeJouee.toFixed(1).replace(".", ",")} s sur ${dureeFichier.toFixed(1).replace(".", ",")} s. Glisse pour décaler, tire les bords pour raccourcir.`}
          onPointerDown={(e) => {
            choisir({ type });
            const d0 = piste.debut ?? 0;
            const colle = aimant && !e.altKey;
            const cle = `${type}-${Date.now()}`;
            suivre(e, (dx) => modifier((p) => (p[type] ? { ...p, [type]: { ...p[type]!, debut: round(Math.max(0, aimanter(d0 + dx / pps, colle))) } } : p), cle), () => {});
          }}
        >
          <canvas ref={toile} style={{ width: "100%", height: hauteur - 8 }} aria-hidden="true" />
          <span>{piste.fichier.split("/").pop()}</span>
          {(piste.niveaux ?? []).map((n, k) => (
            <span key={k} className="tl-cle niveau" style={{ left: (n.t - (piste.debut ?? 0)) * pps, top: `${(1 - Math.min(1.5, n.v) / 1.5) * 100}%` }} title={`Niveau ${Math.round(n.v * 100)} % à ${n.t.toFixed(2)} s`} aria-hidden="true" />
          ))}
          <div className="tl-bord gauche" title="Couper le début" onPointerDown={(e) => rogner(e, "gauche")} />
          <div className="tl-bord droite" title="Couper la fin" onPointerDown={(e) => rogner(e, "droite")} />
        </div>
      ) : (
        <div className="tl-vide">Pas de {type} : clique « {type === "voix" ? "Voix" : "Musique"} » à gauche, ou passe par l&apos;onglet Médias.</div>
      )}
    </div>
  );
}
