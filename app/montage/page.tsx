"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { PlayerRef } from "@remotion/player";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Entete, LIENS } from "../Entete";
import { afficheM, cheminM, etiquetteM, lireRefM, memeRef, rapideM, rapideTexteM, valeurM, type RefM } from "../../lib/elements-montage";
import { televerser } from "../../lib/client";
import { dureeProjet, etatPiste, placerClips } from "../../engine/montage/calcul";
import type { ProjetMontage } from "../../engine/schema";
import { ChatStudio, type AdaptateurChat } from "../composants/ChatStudio";
import { BarresExport, useExport } from "../composants/Export";
import { Timeline, type Modifier } from "./Timeline";
import { Inspecteur, type Media, type Onglet, type Son } from "./Inspecteur";
import { EspaceCouleur, sansEtalonnage, type CibleCouleur } from "./Couleur";
import { Visionneuse, type ActionVisionneuse, type ChoixVisionneuse } from "./Visionneuse";
import { collerGroupe, copierGroupe, ecraserAuCurseur, styleTitreCharte, supprimerGroupe, type PressePapiers } from "./operations";
import { nomEtape } from "../../lib/etapes";
import { trouverCharte } from "../../engine/publications/chartes";
import { useCommandes } from "../../lib/commandes";
import { ajouterClip, insererAuCurseur, couperAuCurseur, motsDesPlans, nouvelId, remplacerParSegments, rognerAuCurseur, round, suivreVoix, supprimerClip } from "./operations";
import { dureeMedia } from "./medias";
import { CalqueZones, PLATEFORMES, alerteSousTitres, estVertical, type Plateforme } from "./ZonesSures";

const Apercu = dynamic(() => import("./Apercu"), { ssr: false });

// Mise en page : une seule barre en haut, puis une grille.
// - vidéo verticale (le cas courant) : l'aperçu prend toute la hauteur à gauche ; à droite, le panneau
//   (réglages, médias, moteur, chat) au-dessus de la timeline ;
// - vidéo large : l'aperçu et le panneau en haut, la timeline sur toute la largeur en bas.
// hauteur minimale du panneau au-dessus de la timeline
const MIN_PANNEAU = 180;
// largeur qu'il faut à la ligne « Zones · plateforme · pub » pour tenir sur une ligne
const LARGEUR_MIN_COLONNE = 220;
// largeur minimale du panneau de droite : l'image prend tout le reste
const MIN_INSPECTEUR = 440;
const POIGNEE = 11;
// colonne du chat, à droite sur toute la hauteur (on peut la masquer pour gagner de la place)
const LARGEUR_CHAT = 330;
const ECART = 12;

const ADAPTATEUR: AdaptateurChat<ProjetMontage, RefM> = {
  etiquette: (r, p) => etiquetteM(r, p),
  chemin: cheminM,
  valeur: valeurM,
  rapide: rapideM,
  affiche: afficheM,
  rapideTexte: rapideTexteM,
};

type Etat = { t: string; err?: boolean } | null;
type Version = { nom: string; date: number; taille: number; motif: string };
const TYPE_FICHIER = (nom: string) => (/\.(mp4|mov|webm|m4v|mkv)$/i.test(nom) ? "video" : /\.(jpe?g|png|webp|gif|avif)$/i.test(nom) ? "image" : /\.(wav|mp3|m4a|aac|ogg|flac|opus)$/i.test(nom) ? "audio" : null);
const MOTIFS: Record<string, string> = { auto: "enregistrement", "avant-chat": "avant une modification du chat", "avant-restauration": "avant une restauration" };

export default function PageMontage() {
  const [liste, setListe] = useState<{ id: string; nom: string; clips: number }[]>([]);
  const [projet, setProjet] = useState<ProjetMontage | null>(null);
  const [erreurChargement, setErreurChargement] = useState<string | null>(null);
  const courant = useRef<ProjetMontage | null>(null);
  // empreinte du fichier tel qu'on l'a lu ou écrit : le serveur refuse d'écraser une version plus récente
  const version = useRef<string | null>(null);
  const [historique, setHistorique] = useState<ProjetMontage[]>([]);
  const [futur, setFutur] = useState<ProjetMontage[]>([]);
  const dernier = useRef({ cle: "", t: 0 });
  const [selection, setSelection] = useState<RefM | null>(null);
  const [puce, setPuce] = useState<{ ref: RefM; n: number } | null>(null);
  const [medias, setMedias] = useState<Media[]>([]);
  const [sons, setSons] = useState<Son[]>([]);
  const [dureesSons, setDureesSons] = useState<Record<string, number>>({});
  const [frame, setFrame] = useState(0);
  const [enLecture, setEnLecture] = useState(false);
  const [sauvegarde, setSauvegarde] = useState<Etat>(null);
  const [conflit, setConflit] = useState(false);
  // fichiers dont le projet a besoin et qu'on ne trouve plus (renommés ou déplacés dans le dossier medias)
  // versions légères des rushs lourds (4K…) pour l'aperçu ; l'export lit toujours l'original
  const [proxies, setProxies] = useState<Record<string, string>>({});
  const [proxyEnCours, setProxyEnCours] = useState<string[]>([]);
  const sourcesVideo = useMemo(() => {
    const p = projet;
    if (!p) return "";
    return [...new Set([...p.clips, ...(p.incrustations ?? [])].filter((c) => c.type === "video").map((c) => c.source))].sort().join("|");
  }, [projet]);
  useEffect(() => {
    if (!sourcesVideo) return;
    let vivant = true;
    const liste = sourcesVideo.split("|");
    fetch(`/api/proxies?sources=${encodeURIComponent(sourcesVideo)}`).then((r) => r.json()).then(async (pretes: Record<string, string>) => {
      if (!vivant) return;
      setProxies(pretes);
      const aFaire = liste.filter((s) => !pretes[s]);
      if (!aFaire.length) return;
      // le serveur ne fabrique que pour les rushs plus lourds que 1080p (les autres sont déjà légers)
      setProxyEnCours(aFaire);
      const r = await fetch("/api/proxies", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sources: aFaire }) }).then((x) => x.json()).catch(() => null);
      if (!vivant) return;
      setProxyEnCours([]);
      if (r?.proxies) setProxies((m) => ({ ...m, ...r.proxies }));
      if (r?.crees?.length) setMessage({ t: `Version légère prête pour ${r.crees.length} rush${r.crees.length > 1 ? "s" : ""} lourd${r.crees.length > 1 ? "s" : ""} : l'aperçu est plus fluide (l'export garde la pleine qualité).` });
    }).catch(() => {});
    return () => {
      vivant = false;
    };
  }, [sourcesVideo]);
  const [manquants, setManquants] = useState<{ chemin: string; ou: string[]; candidats: string[] }[]>([]);
  const verifierFichiers = useCallback(async () => {
    const p = courant.current;
    if (!p) return;
    const l = await fetch(`/api/montages?manquants=${p.id}`).then((r) => r.json()).catch(() => []);
    setManquants(Array.isArray(l) ? l : []);
  }, []);
  const [occupe, setOccupe] = useState<string | null>(null);
  const arretOutil = useRef<AbortController | null>(null);
  const [envois, setEnvois] = useState<{ nom: string; p: number }[]>([]);
  const [survol, setSurvol] = useState(false);
  const [versions, setVersions] = useState<Version[] | null>(null);
  // pendant que Claude modifie le projet, on bloque les modifications (sinon l'une écraserait l'autre)
  const [claudeTravaille, setClaudeTravaille] = useState(false);
  const verrou = useRef(false);
  const surClaude = useCallback((b: boolean) => {
    verrou.current = b;
    setClaudeTravaille(b);
  }, []);
  const [message, setMessage] = useState<Etat>(null);
  const [confirmation, setConfirmation] = useState<{ texte: string; action: () => void } | null>(null);
  const [onglet, setOnglet] = useState<Onglet>("reglages");
  // visionneuse de rushs : le média ouvert, et le plan qu'elle modifie si on l'a ouverte depuis un plan
  const [visionneuse, setVisionneuse] = useState<{ media: Media; plan?: number; initial?: ChoixVisionneuse } | null>(null);
  // espace de travail : le montage, ou l'étalonnage (roues, courbes, instruments)
  const [espace, setEspace] = useState<"montage" | "couleur">("montage");
  const [cibleCouleur, setCibleCouleur] = useState<CibleCouleur>("film");
  const [avant, setAvant] = useState(false);
  // B maintenu dans l'espace Couleur : l'image sans étalonnage, le temps de comparer
  useEffect(() => {
    if (espace !== "couleur") return;
    const bas = (e: KeyboardEvent) => {
      const c = e.target as HTMLElement;
      if (e.key.toLowerCase() === "b" && !e.repeat && !["INPUT", "TEXTAREA", "SELECT"].includes(c.tagName)) setAvant(true);
    };
    const haut = (e: KeyboardEvent) => e.key.toLowerCase() === "b" && setAvant(false);
    window.addEventListener("keydown", bas);
    window.addEventListener("keyup", haut);
    return () => {
      window.removeEventListener("keydown", bas);
      window.removeEventListener("keyup", haut);
    };
  }, [espace]);
  const [chatVisible, setChatVisible] = useState(true);
  useEffect(() => {
    try {
      setChatVisible(localStorage.getItem("studio-chat-visible") !== "0");
    } catch {
      /* stockage indisponible : chat visible */
    }
  }, []);
  const basculerChat = () =>
    setChatVisible((v) => {
      try {
        localStorage.setItem("studio-chat-visible", v ? "0" : "1");
      } catch {
        /* pas grave */
      }
      return !v;
    });
  const [whatsapp, setWhatsapp] = useState(false);
  // formats d'export cochés : null = celui du projet ; les autres recadrent les plans au centre
  const [formatsExport, setFormatsExport] = useState<(string | null)[]>([null]);
  const menuExport = useRef<HTMLDetailsElement>(null);
  const [zones, setZones] = useState<{ voir: boolean; plateforme: Plateforme; pub: boolean }>({ voir: false, plateforme: "tiktok", pub: false });
  const joueur = useRef<PlayerRef | null>(null);
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enregistrement = useRef<Promise<boolean> | null>(null);

  // ---------------------------------------------------------------- l'éditeur tient dans la fenêtre
  // On mesure la grille : l'aperçu prend toute la hauteur que la mise en page lui donne, et la largeur
  // que lui laisse le panneau. La timeline garde sa hauteur à elle, qu'on règle avec la poignée.
  const [atelier, setAtelier] = useState({ l: 0, h: 0 });
  const observateur = useRef<ResizeObserver | null>(null);
  const refAtelier = useCallback((el: HTMLDivElement | null) => {
    observateur.current?.disconnect();
    observateur.current = null;
    if (!el) return;
    const b = el.getBoundingClientRect();
    setAtelier({ l: Math.round(b.width), h: Math.round(b.height) });
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((e) => setAtelier({ l: Math.round(e[0].contentRect.width), h: Math.round(e[0].contentRect.height) }));
    ro.observe(el);
    observateur.current = ro;
  }, []);
  useEffect(() => () => observateur.current?.disconnect(), []);

  const HAUTEUR_TIMELINE = 284;
  const CLE_HAUTEUR = "studio-hauteur-timeline-3";
  const hauteurTl = useRef(HAUTEUR_TIMELINE);
  const [hauteurTimeline, setHauteurTimeline] = useState(HAUTEUR_TIMELINE);
  const hautGrille = useRef(0);
  hautGrille.current = atelier.h;
  useEffect(() => {
    try {
      const v = Number(localStorage.getItem(CLE_HAUTEUR));
      if (v >= 140 && v <= 1200) {
        hauteurTl.current = v;
        setHauteurTimeline(v);
      }
    } catch {
      /* stockage indisponible : hauteur par défaut */
    }
  }, []);
  /** On tire la poignée : vers le haut la timeline grandit, vers le bas c'est l'image. */
  const tirerTimeline = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const poignee = e.currentTarget;
    const departY = e.clientY;
    const departH = hauteurTl.current;
    poignee.setPointerCapture(e.pointerId);
    poignee.classList.add("tire");
    const bouge = (ev: PointerEvent) => {
      const max = Math.max(140, hautGrille.current - POIGNEE - MIN_PANNEAU - ECART);
      const h = Math.max(140, Math.min(max, departH + (departY - ev.clientY)));
      hauteurTl.current = h;
      setHauteurTimeline(h);
    };
    const fini = () => {
      poignee.classList.remove("tire");
      poignee.removeEventListener("pointermove", bouge);
      poignee.removeEventListener("pointerup", fini);
      poignee.removeEventListener("pointercancel", fini);
      try {
        localStorage.setItem(CLE_HAUTEUR, String(Math.round(hauteurTl.current)));
      } catch {
        /* pas grave */
      }
    };
    poignee.addEventListener("pointermove", bouge);
    poignee.addEventListener("pointerup", fini);
    poignee.addEventListener("pointercancel", fini);
  }, []);

  const fps = projet?.format.fps ?? 30;
  const t = frame / fps;

  // ---------------------------------------------------------------- chargement et enregistrement

  const poser = useCallback((p: ProjetMontage) => {
    courant.current = p;
    setProjet(p);
  }, []);

  const enregistrer = useCallback(async (p?: ProjetMontage, forcer = false): Promise<boolean> => {
    const a = p ?? courant.current;
    if (!a) return false;
    if (minuteur.current) clearTimeout(minuteur.current);
    minuteur.current = null;
    // un enregistrement à la fois : le suivant part avec la version renvoyée par le précédent
    if (enregistrement.current) await enregistrement.current.catch(() => false);
    const tache = (async () => {
      setSauvegarde({ t: "Enregistrement…" });
      try {
        const r = await fetch("/api/montages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "enregistrer", projet: a, version: version.current, forcer }),
        }).then((x) => x.json());
        if (r.conflit) {
          setConflit(true);
          setSauvegarde({ t: "Non enregistré : modifié ailleurs", err: true });
          return false;
        }
        if (r.ok && r.version) version.current = r.version;
        if (r.ok && a === courant.current && !minuteur.current) {
          if (minuteurSecours.current) clearTimeout(minuteurSecours.current);
          try {
            localStorage.removeItem(`studio-secours-${a.id}`);
          } catch {
            /* rien */
          }
        }
        setSauvegarde(r.ok ? { t: "Enregistré" } : { t: `Non enregistré : ${r.erreur}`, err: true });
        return Boolean(r.ok);
      } catch {
        setSauvegarde({ t: "Non enregistré : le Studio ne répond pas", err: true });
        return false;
      }
    })();
    enregistrement.current = tache;
    const ok = await tache;
    if (enregistrement.current === tache) enregistrement.current = null;
    return ok;
  }, []);

  /** Enregistre tout de suite ce qui attend encore (avant de changer de projet, d'exporter…). */
  const vider = useCallback(async () => {
    if (minuteur.current) return enregistrer();
    if (enregistrement.current) return enregistrement.current;
    return true;
  }, [enregistrer]);

  // on ferme l'onglet ou on recharge alors qu'une modification n'est pas encore partie : on l'envoie
  useEffect(() => {
    const avant = (e: BeforeUnloadEvent) => {
      if (!minuteur.current && !enregistrement.current) return;
      const p = courant.current;
      if (p && minuteur.current) {
        const corps = JSON.stringify({ action: "enregistrer", projet: p, version: version.current });
        // un envoi « keepalive » survit à la fermeture, mais pas au-delà de 64 ko
        if (corps.length < 60000) fetch("/api/montages", { method: "POST", headers: { "Content-Type": "application/json" }, body: corps, keepalive: true }).catch(() => {});
        else e.preventDefault();
      } else e.preventDefault();
    };
    window.addEventListener("beforeunload", avant);
    return () => window.removeEventListener("beforeunload", avant);
  }, []);

  const chargerListe = useCallback(() => fetch("/api/montages").then((r) => r.json()).then((l) => {
    setListe(l);
    return l as { id: string }[];
  }), []);
  const chargerMedias = useCallback(async () => {
    const m = (await fetch("/api/medias?tout=1").then((r) => r.json()).catch(() => [])) as Media[];
    setMedias(m);
    const biblio = (await fetch("/sfx/bibliotheque/index.json").then((r) => (r.ok ? r.json() : [])).catch(() => [])) as { id: string; nom: string; fichier: string; duree?: number }[];
    const base: Son[] = m
      .filter((x) => x.type === "audio" && x.groupe === "sfx" && !x.chemin.startsWith("sfx/bibliotheque/"))
      .map((x) => {
        const nom = x.chemin.split("/").pop()!.replace(/\.[^.]+$/, "");
        return { son: nom, nom, fichier: x.chemin.endsWith(".wav") && x.dossier === "sfx" ? undefined : x.chemin };
      });
    const liste = [...biblio.map((b) => ({ son: b.id, nom: b.nom, fichier: b.fichier, duree: b.duree })), ...base];
    setSons(liste);
    const d: Record<string, number> = {};
    await Promise.all(liste.map(async (s) => {
      const f = s.fichier ?? `sfx/${s.son}.wav`;
      d[f] = s.duree ?? (await dureeMedia(f, "audio"));
    }));
    setDureesSons(d);
  }, []);

  // on revient sur la fenêtre (après avoir rangé des fichiers dans le dossier medias) : la liste se met à jour
  useEffect(() => {
    const focus = () => {
      chargerMedias();
      verifierFichiers();
    };
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, [chargerMedias, verifierFichiers]);

  const lire = useCallback(async (id: string) => {
    const r = await fetch(`/api/montages?id=${encodeURIComponent(id)}`);
    if (!r.ok) return { erreur: ((await r.json().catch(() => ({}))) as { erreur?: string }).erreur ?? "projet introuvable" };
    return { projet: (await r.json()) as ProjetMontage, version: r.headers.get("X-Version") };
  }, []);

  const ouvrir = useCallback(async (id: string) => {
    // la modification en attente part d'abord, sur le projet auquel elle appartient
    await vider();
    const r = await lire(id);
    if (!r.projet) {
      setErreurChargement(`Impossible d'ouvrir « ${id} » : ${r.erreur}.`);
      return;
    }
    setErreurChargement(null);
    version.current = r.version;
    poser(r.projet);
    setSecours(null);
    try {
      const s = JSON.parse(localStorage.getItem(`studio-secours-${id}`) ?? "null") as { t: number; projet: ProjetMontage } | null;
      if (s?.projet && JSON.stringify(s.projet) !== JSON.stringify(r.projet)) setSecours(s);
      else localStorage.removeItem(`studio-secours-${id}`);
    } catch {
      /* rien */
    }
    setHistorique([]);
    setFutur([]);
    setSelection(null);
    setFrame(0);
    setSauvegarde(null);
    setConflit(false);
    setVersions(null);
    history.replaceState(null, "", `/montage?id=${id}`);
    setTimeout(() => verifierFichiers(), 0);
  }, [lire, poser, vider]);

  useEffect(() => {
    chargerMedias();
    chargerListe().then((l) => {
      // sans id dans l'adresse : le dernier projet travaillé
      const id = new URLSearchParams(location.search).get("id") ?? l[0]?.id;
      if (id) ouvrir(id);
      else setErreurChargement("Aucun montage pour l'instant.");
    }).catch(() => setErreurChargement("Le Studio ne répond pas."));
  }, [chargerListe, chargerMedias, ouvrir]);

  const recharger = useCallback(async () => {
    const p = courant.current;
    if (!p) return;
    const r = await lire(p.id);
    if (r.projet) {
      version.current = r.version;
      poser(r.projet);
    }
  }, [lire, poser]);

  // nom de chaque étape d'annulation : état d'avant → ce qu'on y a fait ; état rétablissable → ce qui y mène
  const etapes = useRef(new WeakMap<ProjetMontage, { nom: string; t: number }>());
  const refaire = useRef(new WeakMap<ProjetMontage, { nom: string; t: number }>());

  // sauvegarde de secours : chaque modification est gardée dans ce navigateur un quart de seconde plus tard.
  // Si le Studio ou l'ordinateur s'arrête avant l'enregistrement, elle est proposée à la réouverture.
  const minuteurSecours = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ecrireSecours = useCallback((p: ProjetMontage) => {
    if (minuteurSecours.current) clearTimeout(minuteurSecours.current);
    minuteurSecours.current = setTimeout(() => {
      try {
        localStorage.setItem(`studio-secours-${p.id}`, JSON.stringify({ t: Date.now(), projet: p }));
      } catch {
        /* stockage plein ou indisponible : l'enregistrement normal reste là */
      }
    }, 250);
  }, []);
  const [secours, setSecours] = useState<{ t: number; projet: ProjetMontage } | null>(null);

  /** Toute modification passe ici : historique (Ctrl+Z) et enregistrement automatique. */
  const modifier: Modifier = useCallback((fn, cle = "") => {
    const p = courant.current;
    if (!p) return;
    if (verrou.current) {
      setMessage({ t: "Claude modifie le projet : attends sa réponse avant de toucher au montage." });
      return;
    }
    const n = suivreVoix(p, fn(p));
    if (n === p) return;
    const maintenant = Date.now();
    // un geste continu (glisser, curseur) ne crée qu'une étape d'annulation
    if (cle !== dernier.current.cle || maintenant - dernier.current.t > 1200) {
      etapes.current.set(p, { nom: nomEtape(cle), t: maintenant });
      setHistorique((h) => [...h.slice(-99), p]);
    }
    ecrireSecours(n);
    setFutur([]);
    dernier.current = { cle, t: maintenant };
    poser(n);
    setSauvegarde({ t: "Modifié" });
    if (minuteur.current) clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => enregistrer(), 800);
  }, [enregistrer, poser]);

  const menuHistorique = useRef<HTMLDetailsElement>(null);
  const etapeNom = (s: ProjetMontage) => etapes.current.get(s) ?? { nom: "Modification (chat ou autre)", t: 0 };
  const refaireNom = (s: ProjetMontage) => refaire.current.get(s)?.nom ?? "Modification";
  const histoire = useRef({ passe: historique, futur });
  histoire.current = { passe: historique, futur };
  /** Aller directement à une étape de l'historique (k = index dans `historique`) : comme plusieurs Ctrl+Z d'un coup. */
  const allerEtape = useCallback((k: number) => {
    if (verrou.current) return;
    const { passe, futur: f } = histoire.current;
    const cible = passe[k];
    const p = courant.current;
    if (!cible || !p) return;
    // ce qu'on défait passe dans « Rétablir », dans l'ordre
    const defaits = [...passe.slice(k + 1), p];
    defaits.forEach((s, j) => refaire.current.set(s, etapes.current.get(j === 0 ? cible : passe[k + j]) ?? { nom: "Modification", t: 0 }));
    setHistorique(passe.slice(0, k));
    setFutur([...f, ...defaits.reverse()]);
    poser(cible);
    enregistrer(cible);
    dernier.current = { cle: "", t: 0 };
  }, [enregistrer, poser]);
  /** Rétablir d'un coup jusqu'à l'étape k de `futur`. */
  const allerFutur = useCallback((k: number) => {
    if (verrou.current) return;
    const { passe, futur: f } = histoire.current;
    const cible = f[k];
    const p = courant.current;
    if (!cible || !p) return;
    const refaits = [p, ...f.slice(k + 1).reverse()]; // états traversés, du plus ancien au plus récent
    const suivants = [...f.slice(k + 1).reverse(), cible];
    refaits.forEach((s, j) => etapes.current.set(s, refaire.current.get(suivants[j]) ?? { nom: "Modification", t: 0 }));
    setFutur(f.slice(0, k));
    setHistorique([...passe, ...refaits]);
    poser(cible);
    enregistrer(cible);
    dernier.current = { cle: "", t: 0 };
  }, [enregistrer, poser]);
  const annuler = useCallback(() => {
    if (verrou.current) return;
    const { passe } = histoire.current;
    const prec = passe[passe.length - 1];
    const p = courant.current;
    if (!prec || !p) return;
    refaire.current.set(p, etapes.current.get(prec) ?? { nom: "Modification", t: 0 });
    setHistorique(passe.slice(0, -1));
    setFutur((f) => [...f, p]);
    poser(prec);
    enregistrer(prec);
    dernier.current = { cle: "", t: 0 };
  }, [enregistrer, poser]);
  const retablir = useCallback(() => {
    if (verrou.current) return;
    const { futur: f } = histoire.current;
    const suiv = f[f.length - 1];
    const p = courant.current;
    if (!suiv || !p) return;
    etapes.current.set(p, refaire.current.get(suiv) ?? { nom: "Modification", t: 0 });
    setFutur(f.slice(0, -1));
    setHistorique((h) => [...h, p]);
    poser(suiv);
    enregistrer(suiv);
    dernier.current = { cle: "", t: 0 };
  }, [enregistrer, poser]);

  /** Remplace un fichier introuvable par un autre, partout dans le projet (plans, B-roll, voix, musique, bruitages). */
  const relier = (ancien: string, nouveau: string) => {
    modifier((p) => ({
      ...p,
      clips: p.clips.map((c) => (c.source === ancien ? { ...c, source: nouveau } : c)),
      incrustations: p.incrustations?.map((c) => (c.source === ancien ? { ...c, source: nouveau } : c)),
      voix: p.voix?.fichier === ancien ? { ...p.voix, fichier: nouveau } : p.voix,
      musique: p.musique?.fichier === ancien ? { ...p.musique, fichier: nouveau } : p.musique,
      bruitages: p.bruitages?.map((b) => ((b.fichier ?? `sfx/${b.son}.wav`) === ancien ? { ...b, fichier: nouveau } : b)),
    }), `relier-${Date.now()}`);
    setManquants((l) => l.filter((m) => m.chemin !== ancien));
  };

  /** Ce qu'on fait du passage choisi dans la visionneuse. */
  const agirVisionneuse = (action: ActionVisionneuse, c: ChoixVisionneuse) => {
    const v = visionneuse;
    const p = courant.current;
    if (!v || !p) return;
    const m = v.media;
    const longueur = Math.max(0.2, c.sortie - c.entree);
    const video = m.type === "video";
    const nouveauClip = (id: string) => ({ id, source: m.chemin, type: (video ? "video" : "image") as "video" | "image", duree: round(longueur), ...(video ? { entree: round(c.entree) } : { cadrage: { zoomDebut: 1, zoomFin: 1.08 } }) });
    if (action === "plan" && v.plan !== undefined) {
      modifier((q) => ({ ...q, clips: q.clips.map((x, k) => (k === v.plan ? { ...x, entree: round(c.entree), duree: round(longueur / (x.vitesse ?? 1)) } : x)) }), `visio-plan-${Date.now()}`);
      setSelection({ type: "clip", index: v.plan });
      setMessage({ t: `Le plan ${v.plan + 1} prend le passage ${c.entree.toFixed(1)} → ${c.sortie.toFixed(1)} s du rush.` });
    } else if (action === "fin") {
      const id = nouvelId("plan", p.clips.map((x) => x.id));
      modifier((q) => ({ ...q, clips: [...q.clips, nouveauClip(id)] }), `visio-fin-${Date.now()}`);
      setSelection({ type: "clip", index: p.clips.length });
      setMessage({ t: `Passage de ${longueur.toFixed(1).replace(".", ",")} s ajouté à la fin du montage.` });
    } else if (action === "curseur") {
      const id = nouvelId("plan", p.clips.map((x) => x.id));
      const r = insererAuCurseur(p, t, nouveauClip(id));
      modifier(() => r.projet, `visio-curseur-${Date.now()}`);
      setSelection({ type: "clip", index: r.index });
      setMessage({ t: `Passage inséré au curseur (${t.toFixed(1).replace(".", ",")} s) : les plans suivants se sont décalés.` });
    } else if (action === "ecraser") {
      const id = nouvelId("plan", p.clips.map((x) => x.id));
      const r = ecraserAuCurseur(p, t, nouveauClip(id));
      modifier(() => r.projet, `visio-ecraser-${Date.now()}`);
      setSelection({ type: "clip", index: r.index });
      setMessage({ t: `Passage posé au curseur par-dessus le montage (${longueur.toFixed(1).replace(".", ",")} s) : la suite n'a pas bougé.` });
    } else if (action === "broll") {
      const id = nouvelId("br", (p.incrustations ?? []).map((x) => x.id));
      modifier((q) => ({ ...q, incrustations: [...(q.incrustations ?? []), { id, source: m.chemin, type: video ? "video" : "image", debut: round(t), duree: round(longueur), ...(video ? { entree: round(c.entree) } : {}) }] }), `visio-broll-${Date.now()}`);
      setSelection({ type: "incrustation", index: (p.incrustations ?? []).length });
      setMessage({ t: "Posé en B-roll au curseur." });
    } else if (action === "voix" || action === "musique") {
      const plein = c.entree <= 0.01 && c.sortie <= 0.01;
      modifier((q) => ({ ...q, [action]: { ...(q[action] ?? (action === "voix" ? { volume: 1 } : { volume: 0.5, sousVoix: 0.2, fonduSortie: 0.8 })), fichier: m.chemin, entree: plein ? undefined : round(c.entree), duree: plein ? undefined : round(longueur) } }), `visio-${action}-${Date.now()}`);
      setSelection({ type: action });
    }
    setVisionneuse(null);
  };

  // ---------------------------------------------------------------- conflit et versions

  const resoudreConflit = async (garderLaMienne: boolean) => {
    setConflit(false);
    if (garderLaMienne) await enregistrer(undefined, true);
    else {
      const p = courant.current;
      if (p) setHistorique((h) => [...h, p]); // la mienne reste récupérable par Ctrl+Z
      await recharger();
      setSauvegarde({ t: "Version du disque rechargée" });
    }
  };

  const voirVersions = async () => {
    if (versions) return setVersions(null);
    const p = courant.current;
    if (!p) return;
    await vider();
    setVersions(await fetch(`/api/projets?versions=${p.id}`).then((r) => r.json()).catch(() => []));
  };
  const restaurer = async (v: Version) => {
    const p = courant.current;
    if (!p) return;
    await vider();
    const r = await fetch("/api/projets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restaurer-version", id: p.id, version: v.nom }) }).then((x) => x.json());
    if (!r.ok) return setMessage({ t: `Restauration impossible : ${r.erreur}`, err: true });
    setHistorique((h) => [...h, p]);
    setFutur([]);
    await recharger();
    setVersions(null);
    setMessage({ t: `Version du ${new Date(v.date).toLocaleString("fr-FR")} restaurée. Ctrl+Z ramène l'état d'avant.` });
  };

  // choix des zones sûres : gardé dans ce navigateur
  useEffect(() => {
    try {
      const z = JSON.parse(localStorage.getItem("studio-zones") ?? "null");
      if (z && typeof z.plateforme === "string") setZones(z);
    } catch {
      /* stockage indisponible : on garde les valeurs par défaut */
    }
  }, []);
  const majZones = (z: Partial<typeof zones>) =>
    setZones((a) => {
      const n = { ...a, ...z };
      try {
        localStorage.setItem("studio-zones", JSON.stringify(n));
      } catch {
        /* pas grave */
      }
      return n;
    });

  // ---------------------------------------------------------------- lecture

  const allerA = useCallback((s: number) => {
    const f = Math.max(0, Math.round(s * (courant.current?.format.fps ?? 30)));
    joueur.current?.seekTo(f);
    setFrame(f);
  }, []);
  const basculerLecture = useCallback(() => joueur.current?.toggle(), []);
  const surImage = useCallback((f: number) => setFrame(f), []);
  const surLecture = useCallback((v: boolean) => setEnLecture(v), []);

  // sélection multiple : `selection` est l'élément principal (ses réglages s'affichent), `groupe` tout ce qui est choisi
  const [groupe, setGroupe] = useState<RefM[]>([]);
  const choisir = useCallback((r: RefM | null) => {
    setSelection(r);
    setGroupe(r ? [r] : []);
  }, []);
  /** Ctrl+clic : ajoute ou retire l'élément du groupe. */
  const basculerGroupe = useCallback((r: RefM) => {
    setGroupe((g) => (g.some((x) => memeRef(x, r)) ? g.filter((x) => !memeRef(x, r)) : [...g, r]));
    setSelection(r);
  }, []);
  /** Maj+clic : toute la plage entre l'élément principal et celui-ci (même sorte d'élément). */
  const etendreGroupe = useCallback((r: RefM) => {
    setSelection((s) => {
      if (s && s.type === r.type && "index" in s && "index" in r) {
        const [a, b] = [Math.min(s.index, r.index), Math.max(s.index, r.index)];
        setGroupe(Array.from({ length: b - a + 1 }, (_, k) => ({ type: r.type, index: a + k }) as RefM));
      } else setGroupe((g) => [...g.filter((x) => !memeRef(x, r)), r]);
      return r;
    });
  }, []);

  /** Coupe au curseur de lecture, ou à l'instant donné (outil Découper de la timeline). */
  const couper = useCallback((instant?: number) => {
    const p = courant.current;
    if (!p) return;
    const quand = typeof instant === "number" ? instant : t;
    const r = couperAuCurseur(p, quand);
    if (!r) {
      setMessage({ t: "Place le curseur à l'intérieur d'un plan pour le couper." });
      return;
    }
    modifier(() => r.projet, `couper-${Date.now()}`);
    setSelection({ type: "clip", index: r.index });
  }, [t, modifier]);

  /** Q : retire le début du plan jusqu'au curseur. W : retire du curseur à la fin. */
  const rogner = useCallback((cote: "debut" | "fin") => {
    const p = courant.current;
    if (!p) return;
    const r = rognerAuCurseur(p, t, cote);
    if (!r) {
      setMessage({ t: "Place le curseur à l'intérieur d'un plan pour le rogner." });
      return;
    }
    modifier(() => r.projet, `rogner-${Date.now()}`);
    setSelection({ type: "clip", index: r.index });
    allerA(r.aller);
  }, [t, modifier, allerA]);

  const supprimer = useCallback(() => {
    const s = selection;
    if (!s) return;
    // plusieurs éléments choisis : tout part d'un coup (une seule étape d'annulation)
    if (groupe.length > 1) {
      const n = groupe.length;
      modifier((p) => supprimerGroupe(p, groupe), `suppr-groupe-${Date.now()}`);
      setSelection(null);
      setGroupe([]);
      setMessage({ t: `${n} éléments supprimés. Ctrl+Z pour revenir.` });
      return;
    }
    if (s.type === "clip") modifier((p) => supprimerClip(p, s.index), `suppr-${Date.now()}`);
    else if (s.type === "bruitage") modifier((p) => ({ ...p, bruitages: (p.bruitages ?? []).filter((_, k) => k !== s.index) }), `suppr-${Date.now()}`);
    else if (s.type === "mot") modifier((p) => (p.sousTitres ? { ...p, sousTitres: { ...p.sousTitres, mots: p.sousTitres.mots.filter((_, k) => k !== s.index) } } : p), `suppr-${Date.now()}`);
    else if (s.type === "transition") modifier((p) => ({ ...p, clips: p.clips.map((c, k) => (k === s.index ? { ...c, transition: undefined } : c)) }), `suppr-${Date.now()}`);
    else if (s.type === "titre") modifier((p) => ({ ...p, titres: (p.titres ?? []).filter((_, k) => k !== s.index) }), `suppr-${Date.now()}`);
    else if (s.type === "incrustation") modifier((p) => ({ ...p, incrustations: (p.incrustations ?? []).filter((_, k) => k !== s.index) }), `suppr-${Date.now()}`);
    else return;
    setSelection(null);
    setGroupe([]);
  }, [selection, groupe, modifier]);

  /** Ctrl+C : copie le groupe choisi (gardé dans ce navigateur : on peut coller dans un autre projet). */
  const copier = useCallback(() => {
    const p = courant.current;
    if (!p) return;
    const pp = copierGroupe(p, groupe.length ? groupe : selection ? [selection] : []);
    if (!pp) return;
    try {
      localStorage.setItem("studio-presse-papiers", JSON.stringify(pp));
    } catch {
      /* trop gros ou stockage indisponible */
    }
    const n = pp.clips.length + pp.titres.length + pp.bruitages.length + pp.incrustations.length;
    setMessage({ t: `${n} élément${n > 1 ? "s" : ""} copié${n > 1 ? "s" : ""}. Ctrl+V pour coller au curseur (même dans un autre projet).` });
  }, [groupe, selection]);
  const coller = useCallback(() => {
    let pp: PressePapiers | null = null;
    try {
      pp = JSON.parse(localStorage.getItem("studio-presse-papiers") ?? "null");
    } catch {
      pp = null;
    }
    if (!pp) return setMessage({ t: "Rien à coller : copie d'abord des plans ou des titres (Ctrl+C)." });
    const copie = pp;
    modifier((p) => collerGroupe(p, copie, t), `coller-${Date.now()}`);
    setMessage({ t: "Collé au curseur." });
  }, [modifier, t]);
  /** Ctrl+A : tous les plans. */
  const toutChoisir = useCallback(() => {
    const p = courant.current;
    if (!p?.clips.length) return;
    setGroupe(p.clips.map((_, i) => ({ type: "clip", index: i }) as RefM));
    setSelection({ type: "clip", index: 0 });
  }, []);

  const ajouterTitre = useCallback(() => {
    const p = courant.current;
    if (!p) return;
    const id = nouvelId("t", (p.titres ?? []).map((x) => x.id));
    const habit = p.charte ? styleTitreCharte(trouverCharte(p.charte)) : {};
    modifier((q) => ({ ...q, titres: [...(q.titres ?? []), { id, debut: round(t), fin: round(t + 3), texte: "Nouveau titre", ...habit }] }), `titre-ajout-${Date.now()}`);
    setSelection({ type: "titre", index: (p.titres ?? []).length });
  }, [modifier, t]);

  // raccourcis clavier (hors champs de saisie)
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      const cible = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(cible.tagName) || cible.isContentEditable) return;
      const k = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      const pas = (n: number) => {
        const f = Math.max(0, frame + n);
        joueur.current?.pause();
        joueur.current?.seekTo(f);
        setFrame(f);
      };
      if (ctrl && (k === "y" || (k === "z" && e.shiftKey))) {
        e.preventDefault();
        retablir();
      } else if (ctrl && k === "c") {
        e.preventDefault();
        copier();
      } else if (ctrl && k === "v") {
        e.preventDefault();
        coller();
      } else if (ctrl && k === "a") {
        e.preventDefault();
        toutChoisir();
      } else if (ctrl && k === "z") {
        e.preventDefault();
        annuler();
      } else if (ctrl && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        // point d'intérêt précédent / suivant : repères et bords des plans
        e.preventDefault();
        const p = courant.current;
        if (!p) return;
        const ici = frame / fps;
        const points = [0, ...placerClips(p.clips).flatMap((c) => [c.debut, c.fin]), ...(p.reperes ?? []).map((r) => r.t), dureeProjet(p) - 1 / fps];
        const cible = e.key === "ArrowLeft" ? Math.max(...points.filter((x) => x < ici - 0.5 / fps), 0) : Math.min(...points.filter((x) => x > ici + 0.5 / fps), dureeProjet(p) - 1 / fps);
        allerA(cible);
      } else if (ctrl) return;
      else if (e.key === " ") {
        e.preventDefault();
        basculerLecture();
      } else if (k === "s") {
        e.preventDefault();
        couper();
      } else if (k === "q") {
        e.preventDefault();
        rogner("debut");
      } else if (k === "w") {
        e.preventDefault();
        rogner("fin");
      } else if (k === "k") {
        joueur.current?.pause();
      } else if (k === "l") {
        joueur.current?.play();
      } else if (k === "j") {
        pas(-fps);
      } else if (k === "t") {
        e.preventDefault();
        ajouterTitre();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        supprimer();
      } else if (k === "m" && !ctrl) {
        // repère au curseur (ou retiré s'il y en a déjà un ici)
        e.preventDefault();
        const ici = frame / fps;
        const deja = (courant.current?.reperes ?? []).findIndex((r) => Math.abs(r.t - ici) < 0.5 / fps + 0.02);
        modifier((p) => ({
          ...p,
          reperes: deja >= 0 ? (p.reperes ?? []).filter((_, i) => i !== deja) : [...(p.reperes ?? []), { t: round(ici) }].sort((a, b) => a.t - b.t),
        }), `repere-${Date.now()}`);
        setMessage({ t: deja >= 0 ? "Repère retiré." : "Repère posé (double-clic dessus pour le nommer). Ctrl+← / Ctrl+→ pour sauter d'un repère ou d'une coupe à l'autre." });
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const n = e.shiftKey ? fps : 1;
        pas(e.key === "ArrowLeft" ? -n : n);
      } else if (e.key === "Home") {
        e.preventDefault();
        allerA(0);
      } else if (e.key === "End") {
        e.preventDefault();
        if (courant.current) allerA(dureeProjet(courant.current) - 1 / fps);
      } else if (e.key === "Escape") setSelection(null);
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [annuler, retablir, basculerLecture, couper, rogner, supprimer, ajouterTitre, allerA, frame, fps, copier, coller, toutChoisir, modifier]);

  // ---------------------------------------------------------------- palette de commandes (Ctrl+K)
  const touche = (key: string, o: KeyboardEventInit = {}) => window.dispatchEvent(new KeyboardEvent("keydown", { key, ...o }));
  useCommandes("montage", [
    { id: "lecture", nom: "Lecture / pause", groupe: "Montage", raccourci: "Espace", action: basculerLecture },
    { id: "couper", nom: "Couper le plan au curseur", groupe: "Montage", raccourci: "S", motsCles: "scinder lame", action: () => couper() },
    { id: "rogner-debut", nom: "Rogner le début du plan jusqu'au curseur", groupe: "Montage", raccourci: "Q", motsCles: "trim ripple", action: () => touche("q") },
    { id: "rogner-fin", nom: "Rogner la fin du plan depuis le curseur", groupe: "Montage", raccourci: "W", motsCles: "trim ripple", action: () => touche("w") },
    { id: "titre", nom: "Ajouter un titre au curseur", groupe: "Montage", raccourci: "T", motsCles: "texte", action: ajouterTitre },
    { id: "repere", nom: "Poser ou retirer un repère au curseur", groupe: "Montage", raccourci: "M", motsCles: "marqueur marker", action: () => touche("m") },
    { id: "repere-suivant", nom: "Aller au repère ou à la coupe suivante", groupe: "Montage", raccourci: "Ctrl →", action: () => touche("ArrowRight", { ctrlKey: true }) },
    { id: "repere-precedent", nom: "Aller au repère ou à la coupe précédente", groupe: "Montage", raccourci: "Ctrl ←", action: () => touche("ArrowLeft", { ctrlKey: true }) },
    { id: "debut", nom: "Aller au début", groupe: "Montage", raccourci: "Début", action: () => allerA(0) },
    { id: "tout", nom: "Choisir tous les plans", groupe: "Montage", raccourci: "Ctrl A", action: toutChoisir },
    { id: "copier", nom: "Copier la sélection", groupe: "Montage", raccourci: "Ctrl C", action: copier },
    { id: "coller", nom: "Coller au curseur", groupe: "Montage", raccourci: "Ctrl V", action: coller },
    { id: "supprimer", nom: "Supprimer la sélection", groupe: "Montage", raccourci: "Suppr", action: supprimer },
    { id: "annuler", nom: "Annuler", groupe: "Montage", raccourci: "Ctrl Z", action: annuler },
    { id: "historique", nom: "Historique des modifications", groupe: "Montage", motsCles: "annuler revenir étape", action: () => { if (menuHistorique.current) menuHistorique.current.open = true; } },
    { id: "outil-selection", nom: "Outil Sélection", groupe: "Montage", raccourci: "V", action: () => touche("v") },
    { id: "outil-lame", nom: "Outil Lame", groupe: "Montage", raccourci: "C", motsCles: "couper découper", action: () => touche("c") },
    { id: "outil-roll", nom: "Outil Raccord (roll) : déplacer une coupe", groupe: "Montage", raccourci: "N", motsCles: "roll", action: () => touche("n") },
    { id: "outil-slip", nom: "Outil Contenu (slip) : changer le passage d'un plan", groupe: "Montage", raccourci: "Y", motsCles: "slip", action: () => touche("y") },
    { id: "outil-slide", nom: "Outil Glissement (slide) : déplacer un plan entre ses voisins", groupe: "Montage", raccourci: "U", motsCles: "slide", action: () => touche("u") },
    { id: "outil-vitesse", nom: "Outil Vitesse : étirer un plan", groupe: "Montage", raccourci: "R", motsCles: "ralenti accéléré rate stretch", action: () => touche("r") },
    { id: "retablir", nom: "Rétablir", groupe: "Montage", raccourci: "Ctrl Y", action: retablir },
    { id: "couleur", nom: "Espace Couleur (étalonnage)", groupe: "Montage", motsCles: "color grading roues courbes", action: () => setEspace("couleur") },
    { id: "espace-montage", nom: "Espace Montage", groupe: "Montage", action: () => setEspace("montage") },
    { id: "chat", nom: chatVisible ? "Masquer le chat" : "Afficher le chat", groupe: "Montage", motsCles: "claude", action: basculerChat },
    { id: "exporter", nom: "Exporter…", groupe: "Montage", motsCles: "rendu mp4 format whatsapp", action: () => { if (menuExport.current) menuExport.current.open = true; } },
    { id: "projet", nom: "Réglages du projet (format, charte, look)", groupe: "Montage", motsCles: "charte look format", action: () => setSelection(null) },
    { id: "sous-titres", nom: "Réglages des sous-titres", groupe: "Montage", action: () => setSelection({ type: "sous-titres" }) },
    { id: "voix", nom: "Réglages de la voix", groupe: "Montage", motsCles: "nettoyer son", action: () => setSelection({ type: "voix" }) },
    { id: "musique", nom: "Réglages de la musique", groupe: "Montage", action: () => setSelection({ type: "musique" }) },
  ]);

  // ---------------------------------------------------------------- aperçu cliquable

  const places = useMemo(() => (projet ? placerClips(projet.clips) : []), [projet]);
  const clicApercu = (e: MouseEvent) => {
    const el = (e.target as HTMLElement).closest("[data-el]");
    let ref = el ? lireRefM(el.getAttribute("data-el") ?? "") : null;
    if (!ref) {
      // ailleurs dans l'image : le plan visible à cet instant
      const etat = etatPiste(places, t);
      if (etat) ref = { type: "clip", index: (etat.b ?? etat.a).index };
    }
    if (!ref) return;
    // l'élément s'affiche dans les réglages et part dans la phrase du chat
    setSelection(ref);
    setOnglet("reglages");
    if (chatVisible) setPuce({ ref, n: Date.now() });
  };

  // ---------------------------------------------------------------- import de fichiers (dossier medias)

  /** Envoie des fichiers dans le dossier medias. `versTimeline` : ils arrivent aussi au montage. */
  const importer = useCallback(async (fichiers: File[], o: { versTimeline?: boolean; dossier?: string } = {}) => {
    const utiles = fichiers.filter((f) => TYPE_FICHIER(f.name));
    const refuses = fichiers.length - utiles.length;
    if (!utiles.length) {
      setMessage({ t: "Aucun de ces fichiers n'est une vidéo, une photo ou un son.", err: true });
      return;
    }
    setEnvois(utiles.map((f) => ({ nom: f.name, p: 0 })));
    const recus: string[] = [];
    const erreurs: string[] = [];
    for (const [k, f] of utiles.entries()) {
      const r = await televerser(f, { dossier: o.dossier, progres: (p) => setEnvois((l) => l.map((x, i) => (i === k ? { ...x, p } : x))) });
      if (r.ok) recus.push(r.public);
      else erreurs.push(`${f.name} : ${r.erreur}`);
      setEnvois((l) => l.map((x, i) => (i === k ? { ...x, p: 1 } : x)));
    }
    setEnvois([]);
    await chargerMedias();
    if (o.versTimeline && recus.length) {
      const visuels = recus.filter((c) => TYPE_FICHIER(c) === "video" || TYPE_FICHIER(c) === "image");
      const sonores = recus.filter((c) => TYPE_FICHIER(c) === "audio");
      const durees = await Promise.all(visuels.map((c) => (TYPE_FICHIER(c) === "video" ? dureeMedia(c, "video") : Promise.resolve(3))));
      modifier((p) => {
        let q = p;
        visuels.forEach((c, i) => {
          q = ajouterClip(q, c, TYPE_FICHIER(c) as "image" | "video", Math.max(0.5, durees[i] || 4)).projet;
        });
        // un son lâché sur la timeline devient la musique (ou la voix si la musique est déjà prise)
        if (sonores[0] && !q.musique) q = { ...q, musique: { fichier: sonores[0], volume: 0.5, sousVoix: 0.2, fonduSortie: 0.8 } };
        else if (sonores[0] && !q.voix) q = { ...q, voix: { fichier: sonores[0], volume: 1 } };
        return q;
      }, `import-${Date.now()}`);
    }
    const n = recus.length;
    setMessage(
      erreurs.length || refuses
        ? { t: [n ? `${n} fichier${n > 1 ? "s" : ""} rangé${n > 1 ? "s" : ""} dans le dossier medias.` : "", ...erreurs, refuses ? `${refuses} fichier(s) ignoré(s) : ni vidéo, ni photo, ni son.` : ""].filter(Boolean).join("\n"), err: true }
        : { t: `${n} fichier${n > 1 ? "s" : ""} rangé${n > 1 ? "s" : ""} dans le dossier medias${o.versTimeline ? " et ajouté" + (n > 1 ? "s" : "") + " au montage" : ""}.` },
    );
  }, [chargerMedias, modifier]);

  const glisseFichiers = (e: DragEvent) => [...e.dataTransfer.types].includes("Files");
  const surDragOver = (e: DragEvent) => {
    if (!glisseFichiers(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (!survol) setSurvol(true);
  };
  const surDrop = (e: DragEvent) => {
    if (!glisseFichiers(e)) return;
    e.preventDefault();
    setSurvol(false);
    const versTimeline = Boolean((e.target as HTMLElement).closest(".colonne-timeline"));
    importer([...e.dataTransfer.files], { versTimeline });
  };

  // ---------------------------------------------------------------- outils (Python)

  /** Lance un outil du serveur ; « Arrêter » l'interrompt. */
  const lancer = async (libelle: string, corps: Record<string, unknown>) => {
    const ctrl = new AbortController();
    arretOutil.current = ctrl;
    setOccupe(libelle);
    try {
      return await fetch("/api/montages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps), signal: ctrl.signal }).then((x) => x.json());
    } catch (e) {
      return { ok: false, arrete: ctrl.signal.aborted, erreur: ctrl.signal.aborted ? "Arrêté." : `le Studio ne répond pas (${String(e)})` };
    } finally {
      arretOutil.current = null;
      setOccupe(null);
    }
  };
  const arreter = () => arretOutil.current?.abort();

  /** Sous-titres : depuis la piste Voix, ou depuis le son des plans vidéo (face caméra). */
  const transcrire = async (depuis: "voix" | "plans" = "voix", confirmer = false) => {
    const p = courant.current;
    if (!p) return;
    await vider();
    const sources = depuis === "voix" ? (p.voix ? [p.voix.fichier] : []) : [...new Set(p.clips.filter((c) => c.type === "video" && (c.volume ?? 1) > 0).map((c) => c.source))];
    if (!sources.length) {
      setMessage({ t: depuis === "voix" ? "Ajoute d'abord une voix (onglet Médias)." : "Aucun plan vidéo avec du son à transcrire.", err: true });
      return;
    }
    const parSource: Record<string, { texte: string; debut: number; fin: number }[]> = {};
    for (const [k, source] of sources.entries()) {
      setMessage({ t: `Transcription ${sources.length > 1 ? `${k + 1}/${sources.length} ` : ""}: ${source.split("/").pop()}… (une à deux minutes la première fois, le temps de charger le modèle)` });
      const r = await lancer("Transcription…", { action: "transcrire", id: p.id, source, confirmer });
      if (r.json?.confirmation_requise) {
        setMessage(null);
        setConfirmation({ texte: `La transcription passe par ElevenLabs (réglage choisi) : environ ${r.json.cout_estime ?? "?"} crédits${sources.length > 1 ? " par fichier" : ""}. On lance ?`, action: () => transcrire(depuis, true) });
        return;
      }
      if (!r.ok) {
        setMessage(r.arrete ? { t: "Transcription arrêtée." } : { t: `Transcription impossible : ${r.erreur}`, err: true });
        return;
      }
      parSource[source] = r.mots;
    }
    modifier((q) => {
      const mots = depuis === "voix" ? parSource[q.voix!.fichier].map((m) => ({ ...m, debut: round(m.debut - (q.voix!.entree ?? 0) + (q.voix!.debut ?? 0)), fin: round(m.fin - (q.voix!.entree ?? 0) + (q.voix!.debut ?? 0)) })).filter((m) => m.fin > (q.voix!.debut ?? 0)) : motsDesPlans(q, parSource);
      return { ...q, sousTitres: { ...(q.sousTitres ?? { style: "hormozi" }), mots, source: depuis } };
    }, `transcrire-${Date.now()}`);
    setSelection({ type: "sous-titres" });
    const n = courant.current?.sousTitres?.mots.length ?? 0;
    setMessage({ t: `${n} mots transcrits. Vérifie l'orthographe : clique un mot dans l'aperçu ou la timeline pour le corriger.` });
  };

  const segments = async (index: number, mode: "plans" | "silences") => {
    const p = courant.current;
    if (!p) return;
    const c = p.clips[index];
    setMessage({ t: mode === "plans" ? "Détection des changements de plan… (environ deux fois la durée de la vidéo)" : "Recherche des silences…" });
    const r = await lancer(mode === "plans" ? "Détection des plans…" : "Recherche des silences…", { action: "segments", id: p.id, source: c.source, mode });
    if (!r.ok) {
      setMessage(r.arrete ? { t: "Arrêté : le plan n'a pas bougé." } : { t: `Impossible : ${r.erreur}`, err: true });
      return;
    }
    const avant = courant.current!.clips.length;
    modifier((q) => remplacerParSegments(q, index, r.segments), `segments-${Date.now()}`);
    const n = courant.current!.clips.length - avant + 1;
    setMessage({ t: n > 1 ? `Le plan ${index + 1} est devenu ${n} plans.` : mode === "plans" ? "Aucun changement de plan trouvé dans ce plan." : "Aucun silence à couper dans ce plan." });
  };

  const exp = useExport("montage", projet?.id ?? null);
  const exporter = async () => {
    if (!(await enregistrer())) return;
    if (menuExport.current) menuExport.current.open = false;
    await exp.lancer({ whatsapp, formats: formatsExport.length ? formatsExport : [null] });
  };

  if (!projet)
    return (
      <main className="page large">
        <Entete titre="Montage" />
        {erreurChargement ? (
          <div className="carte">
            <p className="aide">{erreurChargement}</p>
            <div className="ligne">
              <Link className="bouton-lien" href="/">Retour à la bibliothèque</Link>
              {liste.slice(0, 6).map((x) => <button key={x.id} className="petit" onClick={() => ouvrir(x.id)}>{x.nom}</button>)}
            </div>
          </div>
        ) : (
          <p className="aide">Chargement…</p>
        )}
      </main>
    );

  const ratio = projet.format.largeur / projet.format.hauteur;
  const vertical = estVertical(projet);
  // vidéo haute (9:16, 4:5) : aperçu sur toute la hauteur à gauche
  const enColonne = ratio < 0.9;
  const alerteZones = alerteSousTitres(projet, zones.plateforme, zones.pub);
  // ce qui reste sous l'image : la ligne « zones sûres », plus l'avertissement quand il y en a un
  const sousImage = alerteZones ? 112 : 38;
  // la timeline laisse toujours MIN_PANNEAU au panneau du dessus
  const hauteurTimelineUtile = atelier.h > 0 ? Math.max(140, Math.min(hauteurTimeline, atelier.h - POIGNEE - MIN_PANNEAU - ECART)) : hauteurTimeline;
  const hauteurApercu = enColonne ? atelier.h : atelier.h - hauteurTimelineUtile - POIGNEE - ECART;
  const largeurApercu = atelier.h > 0
    ? Math.max(80, Math.min(atelier.l - MIN_INSPECTEUR - ECART - (chatVisible ? LARGEUR_CHAT + ECART : 0), Math.round((hauteurApercu - sousImage) * ratio)))
    : 280;
  const etat = sauvegarde?.err ? " alerte" : sauvegarde?.t === "Enregistré" ? " ok" : "";

  return (
    <main
      className={`page large editeur-plein${survol ? " survol-fichiers" : ""}`}
      onDragOver={surDragOver}
      onDragLeave={(e) => e.currentTarget === e.target && setSurvol(false)}
      onDrop={surDrop}
    >
      {/* une seule barre : projet, enregistrement, annulation, versions, export, menu */}
      <div className="barre-editeur">
        <Link className="retour" href="/" title="Bibliothèque : tous tes projets">← Bibliothèque</Link>
        <select className="choix-projet" value={projet.id} onChange={(e) => ouvrir(e.target.value)} aria-label="Projet ouvert">
          {!liste.some((x) => x.id === projet.id) && <option value={projet.id}>{projet.nom}</option>}
          {liste.map((x) => <option key={x.id} value={x.id}>{x.id === projet.id ? projet.nom : x.nom}</option>)}
        </select>
        <Link className="petit bouton-lien" href="/?nouveau=1" title="Nouveau projet (dans la bibliothèque)">+ Nouveau</Link>
        <span className={`badge${etat}`} title={sauvegarde?.t} role="status">{sauvegarde?.t.slice(0, 32) ?? "À jour"}</span>
        <button className="icone" disabled={!historique.length || claudeTravaille} onClick={annuler} title="Annuler (Ctrl+Z)" aria-label="Annuler">↶</button>
        <button className="icone" disabled={!futur.length || claudeTravaille} onClick={retablir} title="Rétablir (Ctrl+Maj+Z ou Ctrl+Y)" aria-label="Rétablir">↷</button>
        <details className="menu-historique" ref={menuHistorique}>
          <summary className="icone" title="Historique : revenir à n'importe quelle étape" aria-label="Historique des modifications">🕘</summary>
          <div className="menu-historique-corps">
            <p className="petit-titre">Historique</p>
            {futur.length > 0 && [...futur].map((f, k) => (
              <button key={`f-${k}`} className="etape refaire" disabled={claudeTravaille} title="Rétablir jusqu'ici" onClick={() => { allerFutur(k); if (menuHistorique.current) menuHistorique.current.open = false; }}>
                <span>↷ {refaireNom(f)}</span>
              </button>
            ))}
            <div className="etape actuelle">● État actuel</div>
            {historique.length === 0 && <p className="aide petite" style={{ margin: "6px 0 0" }}>Rien à annuler pour l&apos;instant.</p>}
            {[...historique].map((h, k) => ({ h, k })).reverse().map(({ h, k }) => {
              const e = etapeNom(h);
              return (
                <button key={`p-${k}`} className="etape" disabled={claudeTravaille} title="Revenir à l'état d'avant cette étape" onClick={() => { allerEtape(k); if (menuHistorique.current) menuHistorique.current.open = false; }}>
                  <span>↶ {e.nom}</span>
                  {e.t ? <small>{new Date(e.t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</small> : null}
                </button>
              );
            })}
          </div>
        </details>
        <div className="menu-versions">
          <button className={versions ? "actif" : ""} onClick={voirVersions} aria-expanded={Boolean(versions)} title="Les états enregistrés du projet (toutes les 3 minutes, et avant chaque modification du chat)">Versions</button>
          {versions && (
            <div className="versions" role="dialog" aria-label="Versions du projet">
              {versions.length === 0 ? (
                <p className="aide petite">Pas encore de version gardée : elles arrivent au fil des enregistrements (toutes les 3 minutes de travail) et avant chaque modification du chat.</p>
              ) : (
                versions.map((v) => (
                  <div key={v.nom} className="version">
                    <span>{new Date(v.date).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                    <span className="aide petite" style={{ margin: 0 }}>{MOTIFS[v.motif] ?? v.motif}</span>
                    <button className="petit" onClick={() => restaurer(v)}>Restaurer</button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
        <div className="choix-espace" role="tablist" aria-label="Espace de travail">
          <button role="tab" aria-selected={espace === "montage"} className={espace === "montage" ? "actif" : ""} onClick={() => { setEspace("montage"); setAvant(false); }}>Montage</button>
          <button role="tab" aria-selected={espace === "couleur"} className={espace === "couleur" ? "actif" : ""} onClick={() => setEspace("couleur")} title="Étalonnage : roues, courbes, couleurs, instruments">Couleur</button>
        </div>
        <button className={`bouton-chat${chatVisible ? " actif" : ""}`} aria-pressed={chatVisible} onClick={basculerChat} title={chatVisible ? "Masquer la colonne du chat" : "Afficher la colonne du chat"}>
          {claudeTravaille ? "Chat ⏳" : "Chat"}
        </button>
        <details className="menu-export" ref={menuExport}>
          <summary className="principal" aria-disabled={!projet.clips.length && !projet.titres?.length}>
            {exp.enCours ? `Export… ${exp.taches.filter((x) => x.etat === "en-attente").length ? `(+${exp.taches.filter((x) => x.etat === "en-attente").length})` : ""}` : "Exporter"} ▾
          </summary>
          <div className="menu-export-corps">
            <p className="petit-titre">Formats</p>
            {([
              [null, `Format du projet (${projet.format.largeur}×${projet.format.hauteur})`],
              ["1080x1920", "9:16 · TikTok, Reels, Shorts, story"],
              ["1080x1350", "4:5 · post Instagram, Facebook"],
              ["1080x1080", "1:1 · carré"],
              ["1920x1080", "16:9 · YouTube, écran"],
            ] as [string | null, string][])
              .filter(([f], k) => k === 0 || f !== `${projet.format.largeur}x${projet.format.hauteur}`)
              .map(([f, nom]) => (
                <label key={f ?? "projet"} className="choix-format">
                  <input type="checkbox" checked={formatsExport.includes(f)} onChange={(e) => setFormatsExport((l) => (e.target.checked ? [...l, f] : l.filter((x) => x !== f)))} />
                  {nom}
                </label>
              ))}
            <p className="aide petite">Un autre format recadre les plans au centre ; titres et sous-titres se replacent seuls. Les exports passent l&apos;un après l&apos;autre.</p>
            <label className="choix-format" title="Ajoute une version légère 720p, pour l'envoyer sur WhatsApp">
              <input type="checkbox" checked={whatsapp} onChange={(e) => setWhatsapp(e.target.checked)} /> + version WhatsApp (720p, légère)
            </label>
            <button className="principal" disabled={!formatsExport.length || (!projet.clips.length && !projet.titres?.length)} onClick={exporter}>
              Lancer {formatsExport.length > 1 ? `${formatsExport.length} exports` : "l'export"}
            </button>
          </div>
        </details>
        <button className="petit bouton-palette" onClick={() => window.dispatchEvent(new Event("studio-palette"))} title="Palette de commandes : tout le montage au clavier (Ctrl+K)">Ctrl K</button>
        <details className="menu-studio">
          <summary aria-label="Menu du Studio">☰</summary>
          <nav>
            {LIENS.map((l) => <Link key={l.href} href={l.href}>{l.nom}</Link>)}
          </nav>
        </details>
      </div>
      {secours && (
        <div className="bandeau-secours" role="alert">
          <strong>Modifications retrouvées.</strong> Le Studio s&apos;est fermé le {new Date(secours.t).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" })} avant de les enregistrer.
          <button className="petit principal" onClick={() => { const s = secours; setSecours(null); modifier(() => s.projet, `secours-${Date.now()}`); setMessage({ t: "Modifications restaurées (Ctrl+Z pour revenir à la version enregistrée)." }); }}>Les restaurer</button>
          <button className="petit" onClick={() => { const s = secours; setSecours(null); try { localStorage.removeItem(`studio-secours-${s.projet.id}`); } catch { /* rien */ } }}>Les ignorer</button>
        </div>
      )}
      {manquants.length > 0 && (
        <div className="confirmer" role="alert">
          {manquants.length === 1 ? "Un fichier est introuvable" : `${manquants.length} fichiers sont introuvables`} (renommé, déplacé ou effacé) : ces passages seront noirs ou muets à l&apos;export.
          {manquants.map((m) => (
            <div key={m.chemin} className="ligne manquant" style={{ marginTop: 6, marginBottom: 0 }}>
              <code>{m.chemin}</code>
              <span className="aide petite" style={{ margin: 0 }}>({m.ou.join(", ")})</span>
              {m.candidats.slice(0, 3).map((c) => (
                <button key={c} className="petit principal" onClick={() => relier(m.chemin, c)} title="Utiliser ce fichier à la place partout dans le projet">Utiliser {c}</button>
              ))}
              <select value="" aria-label={`Remplacer ${m.chemin}`} onChange={(e) => e.target.value && relier(m.chemin, e.target.value)}>
                <option value="">{m.candidats.length ? "Ou choisir un autre fichier…" : "Choisir le fichier à utiliser…"}</option>
                {medias.filter((x) => x.groupe !== "sfx" && x.type === TYPE_FICHIER(m.chemin)).map((x) => <option key={x.chemin} value={x.chemin}>{x.chemin}</option>)}
              </select>
            </div>
          ))}
        </div>
      )}
      {conflit && (
        <div className="confirmer" role="alert">
          Ce projet a été modifié ailleurs (un autre onglet, ou le chat) pendant que tu travaillais. Tes dernières modifications ne sont pas enregistrées.
          <div className="ligne" style={{ marginTop: 8, marginBottom: 0 }}>
            <button className="principal" onClick={() => resoudreConflit(false)}>Recharger la version du disque</button>
            <button onClick={() => resoudreConflit(true)}>Garder la mienne (écrase l&apos;autre)</button>
          </div>
        </div>
      )}
      {envois.length > 0 && (
        <div className="message bandeau" role="status">
          Envoi dans le dossier medias : {envois.map((x) => `${x.nom} ${Math.round(x.p * 100)} %`).join(" · ")}
        </div>
      )}
      {occupe && (
        <div className="message bandeau" role="status">
          {occupe}
          <button className="petit danger" style={{ marginLeft: 10 }} onClick={arreter}>Arrêter</button>
        </div>
      )}
      {message && !occupe && (
        <div className={`message bandeau${message.err ? " erreur" : ""}`} role={message.err ? "alert" : "status"}>
          {message.t}
          <button className="petit" style={{ marginLeft: 10 }} onClick={() => setMessage(null)} aria-label="Fermer le message">×</button>
        </div>
      )}
      <BarresExport exp={exp} />
      {confirmation && (
        <div className="confirmer">
          {confirmation.texte}
          <div className="ligne" style={{ marginTop: 8, marginBottom: 0 }}>
            <button className="principal" onClick={() => { const a = confirmation.action; setConfirmation(null); a(); }}>Oui, lancer</button>
            <button onClick={() => setConfirmation(null)}>Non</button>
          </div>
        </div>
      )}

      <div
        ref={refAtelier}
        className={`editeur-grille ${enColonne ? "en-colonne" : "en-ligne"}${chatVisible ? " avec-chat" : ""}${espace === "couleur" ? " mode-couleur" : ""}`}
        style={{ "--h-timeline": `${hauteurTimelineUtile}px`, "--l-apercu": `${Math.max(largeurApercu, LARGEUR_MIN_COLONNE)}px`, "--l-chat": `${LARGEUR_CHAT}px` } as CSSProperties}
      >
        <div className="zone-apercu">
          <div className="apercu-cliquable apercu-montage" style={{ width: largeurApercu, margin: "0 auto" }} onClickCapture={clicApercu} title={chatVisible ? "Clique un élément : ses réglages s'affichent et il part dans ta phrase du chat" : "Clique un élément pour le régler"}>
            <Apercu projet={avant ? sansEtalonnage(projet) : projet} joueur={joueur} surImage={surImage} surLecture={surLecture} proxies={proxies} />
            {proxyEnCours.length > 0 && <span className="etiquette-proxy" title="Le Studio prépare une copie légère des rushs lourds pour un aperçu fluide">version légère en préparation…</span>}
            {avant && <span className="etiquette-avant">Avant</span>}
            {zones.voir && vertical && <CalqueZones projet={projet} plateforme={zones.plateforme} pub={zones.pub} />}
          </div>
          {vertical ? (
            <div className="zones-choix">
              <label title="Montre les zones cachées par l'interface de la plateforme"><input type="checkbox" checked={zones.voir} onChange={(e) => majZones({ voir: e.target.checked })} /> Zones sûres</label>
              <select value={zones.plateforme} onChange={(e) => majZones({ plateforme: e.target.value as Plateforme, voir: true })} aria-label="Plateforme des zones sûres">
                {PLATEFORMES.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
              </select>
              <label title="Marges des gabarits publicitaires officiels : légende longue et bouton d'action"><input type="checkbox" checked={zones.pub} onChange={(e) => majZones({ pub: e.target.checked, voir: true })} /> pub</label>
            </div>
          ) : (
            <p className="aide petite" style={{ marginTop: 6 }}>Zones sûres : pour le format vertical 9:16.</p>
          )}
          {alerteZones && <p className="alerte-zones">{alerteZones}</p>}
        </div>
        {espace === "couleur" && (
          <div className={`zone-couleur${claudeTravaille ? " verrouille" : ""}`}>
            <EspaceCouleur
              projet={projet}
              modifier={modifier}
              t={t}
              enLecture={enLecture}
              basculerLecture={basculerLecture}
              allerA={allerA}
              cible={cibleCouleur}
              setCible={setCibleCouleur}
              avant={avant}
              setAvant={setAvant}
            />
          </div>
        )}
        <div className={`zone-panneau${claudeTravaille ? " claude-travaille" : ""}`} hidden={espace === "couleur"}>
          <Inspecteur
            projet={projet}
            selection={selection}
            choisir={choisir}
            modifier={modifier}
            t={t}
            medias={medias}
            rechargerMedias={chargerMedias}
            importer={importer}
            sons={sons}
            outils={{ transcrire: (depuis) => transcrire(depuis), segments }}
            occupe={occupe}
            alerteZones={alerteZones}
            onglet={onglet}
            setOnglet={setOnglet}
            claudeTravaille={claudeTravaille}
            allerA={allerA}
            ouvrirVisionneuse={(m, plan) => {
              const c = plan !== undefined ? courant.current?.clips[plan] : undefined;
              setVisionneuse({ media: m, plan, initial: c ? { entree: c.entree ?? 0, sortie: (c.entree ?? 0) + c.duree * (c.vitesse ?? 1) } : undefined });
            }}
            ouvrirCouleur={() => {
              // le plan choisi devient la cible ; sinon tout le film
              setCibleCouleur(selection?.type === "clip" ? selection.index : "film");
              setEspace("couleur");
            }}
          />
        </div>

        {/* le chat : sa colonne à lui, sur toute la hauteur, toujours sous les yeux */}
        <div className="zone-chat" hidden={!chatVisible}>
              <ChatStudio
            genre="montage"
            id={projet.id}
            doc={projet}
            setDoc={(p) => {
              poser(p);
            }}
            enregistrer={enregistrer}
            recharger={recharger}
            puce={puce}
            suggestion={selection}
            adaptateur={ADAPTATEUR}
            historique={historique}
            setHistorique={setHistorique}
            hauteur={380}
            remplir
            surOccupe={surClaude}
            accueil="Clique un élément dans l'aperçu ou la timeline : il se pose dans ta phrase. Ex. : mets la [Transition 2→3] par WhipPan, ou : le [Clip 3 · 0:06] à 2 s. Les réglages chiffrés (durée, volume, vitesse) sont faits tout de suite, le reste passe par Claude."
            exemple="Ex. : remplace le [Mot « lieu, » · 0:04] par établissement"
          />
        </div>

        {/* on tire cette poignée : vers le haut la timeline grandit, vers le bas c'est le panneau */}
        <div
          className="poignee-timeline"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Hauteur de la timeline"
          title="Tire pour agrandir la timeline (double-clic : taille par défaut)"
          onPointerDown={tirerTimeline}
          onDoubleClick={() => {
            hauteurTl.current = HAUTEUR_TIMELINE;
            setHauteurTimeline(HAUTEUR_TIMELINE);
            try {
              localStorage.removeItem(CLE_HAUTEUR);
            } catch {
              /* pas grave */
            }
          }}
        />

        <div className={`zone-timeline${claudeTravaille ? " verrouille" : ""}`}>
          <Timeline
            projet={projet}
            frame={frame}
            enLecture={enLecture}
            selection={selection}
            choisir={choisir}
            groupe={groupe}
            basculerGroupe={basculerGroupe}
            etendreGroupe={etendreGroupe}
            allerA={allerA}
            basculerLecture={basculerLecture}
            modifier={modifier}
            couper={couper}
            supprimer={supprimer}
            ajouterTitre={ajouterTitre}
            sons={dureesSons}
          />
        </div>
      </div>
      {visionneuse && <Visionneuse media={visionneuse.media} initial={visionneuse.initial} planEnCours={visionneuse.plan} fermer={() => setVisionneuse(null)} agir={agirVisionneuse} />}
      {survol && <div className="voile-depot">Lâche tes fichiers : ils vont dans le dossier medias. Sur la timeline, ils arrivent aussi au montage.</div>}
    </main>
  );
}
