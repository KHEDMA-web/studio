"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { urlMedia } from "../../lib/url";
import { temps } from "../../lib/elements-montage";
import { useOnde } from "./medias";
import type { Media } from "./Inspecteur";

// La visionneuse de rushs (le « moniteur source » des logiciels pro) : on regarde un rush AVANT de le poser,
// on marque le bon passage (I = entrée, O = sortie) et seul ce passage arrive au montage.
// Lecteur vidéo du navigateur : instantané, même sur un long rush, sans passer par le moteur de rendu.

export type ChoixVisionneuse = { entree: number; sortie: number };
export type ActionVisionneuse = "fin" | "curseur" | "ecraser" | "broll" | "voix" | "musique" | "plan";

const FPS = 30;
const tc = (s: number) => `${temps(s)}.${String(Math.floor((s % 1) * FPS)).padStart(2, "0")}`;

export function Visionneuse({ media, initial, planEnCours, fermer, agir }: {
  media: Media;
  initial?: ChoixVisionneuse;
  planEnCours?: number; // ouvert depuis un plan de la timeline : on peut lui rendre le passage choisi
  fermer: () => void;
  agir: (action: ActionVisionneuse, choix: ChoixVisionneuse) => void;
}) {
  const video = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const barre = useRef<HTMLDivElement>(null);
  const [duree, setDuree] = useState(media.type === "image" ? 3 : 0);
  const [t, setT] = useState(initial?.entree ?? 0);
  const [lecture, setLecture] = useState(false);
  const [entree, setEntree] = useState<number | null>(initial?.entree ?? null);
  const [sortie, setSortie] = useState<number | null>(initial?.sortie ?? null);
  const [vitesse, setVitesse] = useState(1);
  const onde = useOnde(media.type !== "image" ? media.chemin : null);
  const toile = useRef<HTMLCanvasElement>(null);

  const aller = useCallback((s: number) => {
    const v = video.current;
    const n = Math.max(0, Math.min(duree || 0, s));
    if (v) v.currentTime = n;
    setT(n);
  }, [duree]);

  // forme d'onde sous la barre : on voit où il parle, où il se tait
  useEffect(() => {
    const c = toile.current;
    if (!c || !onde) return;
    const W = (c.width = 1200);
    const H = (c.height = 60);
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(124,196,255,0.75)";
    for (let x = 0; x < W; x++) {
      const k = Math.min(onde.pics.length - 1, Math.floor((x / W) * onde.pics.length));
      const a = Math.min(1, onde.pics[k] * 1.6) * (H / 2);
      ctx.fillRect(x, H / 2 - a, 1, Math.max(1, a * 2));
    }
  }, [onde]);

  // suivi de la lecture (le lecteur du navigateur donne l'instant ~4 fois par seconde : on lisse avec l'horloge)
  useEffect(() => {
    let id = 0;
    const tour = () => {
      const v = video.current;
      if (v && !v.paused) {
        setT(v.currentTime);
        // en lisant un passage marqué, on s'arrête à la sortie (comme « lire de I à O »)
        if (sortie !== null && entree !== null && v.currentTime >= sortie && v.currentTime < sortie + 0.25) {
          v.pause();
          setLecture(false);
        }
      }
      id = requestAnimationFrame(tour);
    };
    id = requestAnimationFrame(tour);
    return () => cancelAnimationFrame(id);
  }, [entree, sortie]);

  const basculer = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.paused) {
      v.playbackRate = vitesse;
      v.play().catch(() => {});
      setLecture(true);
    } else {
      v.pause();
      setLecture(false);
    }
  }, [vitesse]);

  const choix = (): ChoixVisionneuse => {
    const a = entree ?? 0;
    const b = sortie !== null && sortie > a + 0.05 ? sortie : duree || a + 3;
    return { entree: Math.round(a * 1000) / 1000, sortie: Math.round(b * 1000) / 1000 };
  };

  // clavier : comme dans les logiciels pro. Capturé ici : l'éditeur derrière ne réagit pas.
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      const c = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(c.tagName)) return;
      const k = e.key.toLowerCase();
      const v = video.current;
      let gere = true;
      if (e.key === "Escape") fermer();
      else if (e.key === " " || k === "k") (k === "k" ? (v?.pause(), setLecture(false)) : basculer());
      else if (k === "i") setEntree(t);
      else if (k === "o") setSortie(t);
      else if (k === "l") {
        const n = lecture ? Math.min(4, vitesse * 2) : 1;
        setVitesse(n);
        if (v) {
          v.playbackRate = n;
          v.play().catch(() => {});
          setLecture(true);
        }
      } else if (k === "j") aller(t - (e.shiftKey ? 5 : 1));
      else if (e.key === "ArrowLeft") aller(t - (e.shiftKey ? 1 : 1 / FPS));
      else if (e.key === "ArrowRight") aller(t + (e.shiftKey ? 1 : 1 / FPS));
      else if (k === "q" && entree !== null) aller(entree);
      else if (k === "w" && sortie !== null) aller(sortie);
      else if (e.key === "Enter") agir(planEnCours !== undefined ? "plan" : e.shiftKey ? "curseur" : "fin", choix());
      else if (k === "b") agir("broll", choix());
      else if (e.key === ",") agir("curseur", choix());
      else if (e.key === ".") agir("ecraser", choix());
      else gere = false;
      if (gere) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener("keydown", touche, { capture: true });
    return () => window.removeEventListener("keydown", touche, { capture: true });
  });

  const pct = (s: number) => `${(duree ? (s / duree) * 100 : 0).toFixed(3)}%`;
  const surBarre = (e: React.PointerEvent<HTMLDivElement>) => {
    const b = barre.current!.getBoundingClientRect();
    const tirer = (x: number) => aller(((x - b.left) / b.width) * duree);
    tirer(e.clientX);
    const bouge = (ev: PointerEvent) => tirer(ev.clientX);
    const fin = () => {
      window.removeEventListener("pointermove", bouge);
      window.removeEventListener("pointerup", fin);
    };
    window.addEventListener("pointermove", bouge);
    window.addEventListener("pointerup", fin);
  };

  const c = choix();
  const longueur = c.sortie - c.entree;
  const son = media.type === "audio";

  return (
    <div className="visionneuse-fond" role="dialog" aria-modal="true" aria-label={`Visionneuse : ${media.chemin}`} onPointerDown={(e) => e.target === e.currentTarget && fermer()}>
      <div className="visionneuse">
        <div className="visionneuse-tete">
          <strong title={media.chemin}>{media.chemin.split("/").pop()}</strong>
          <span className="aide petite" style={{ margin: 0 }}>{media.chemin.split("/").slice(0, -1).join(" / ")}</span>
          <button className="petit" style={{ marginLeft: "auto" }} onClick={fermer} aria-label="Fermer la visionneuse">Fermer (Échap)</button>
        </div>

        <div className="visionneuse-image">
          {media.type === "image" ? (
            <img src={urlMedia(media.chemin)} alt="" />
          ) : son ? (
            <div className="visionneuse-son">♪<audio ref={video} src={urlMedia(media.chemin)} onLoadedMetadata={(e) => setDuree(e.currentTarget.duration || 0)} onEnded={() => setLecture(false)} /></div>
          ) : (
            <video ref={video} src={urlMedia(media.chemin)} playsInline onLoadedMetadata={(e) => { setDuree(e.currentTarget.duration || 0); if (initial) e.currentTarget.currentTime = initial.entree; }} onEnded={() => setLecture(false)} onClick={basculer} />
          )}
        </div>

        {media.type !== "image" && (
          <>
            <div className="visionneuse-commandes">
              <button className="principal bouton-lecture" onClick={basculer} aria-label={lecture ? "Pause" : "Lecture"}>{lecture ? "❚❚" : "▶"}</button>
              <span className="tl-temps">{tc(t)} / {tc(duree)}{vitesse !== 1 && lecture ? ` · ×${vitesse}` : ""}</span>
              <button onClick={() => setEntree(t)} title="Marquer l'entrée ici (I)">⇤ Entrée (I)</button>
              <button onClick={() => setSortie(t)} title="Marquer la sortie ici (O)">Sortie (O) ⇥</button>
              {(entree !== null || sortie !== null) && <button className="petit" onClick={() => { setEntree(null); setSortie(null); }}>Effacer I/O</button>}
              <span className="visionneuse-duree">{entree !== null || sortie !== null ? `Passage : ${tc(c.entree)} → ${tc(c.sortie)} (${longueur.toFixed(1).replace(".", ",")} s)` : "Tout le fichier"}</span>
            </div>
            <div ref={barre} className="visionneuse-barre" onPointerDown={surBarre} role="slider" aria-label="Position dans le rush" aria-valuemin={0} aria-valuemax={duree} aria-valuenow={t}>
              <canvas ref={toile} aria-hidden="true" />
              {(entree !== null || sortie !== null) && <div className="visionneuse-plage" style={{ left: pct(c.entree), width: pct(longueur) }} />}
              {entree !== null && <div className="visionneuse-marque" style={{ left: pct(entree) }} title={`Entrée ${tc(entree)}`} />}
              {sortie !== null && <div className="visionneuse-marque sortie" style={{ left: pct(sortie) }} title={`Sortie ${tc(sortie)}`} />}
              <div className="visionneuse-curseur" style={{ left: pct(t) }} />
            </div>
          </>
        )}

        <div className="visionneuse-actions">
          {son ? (
            <>
              <button className="principal" onClick={() => agir("voix", c)}>Utiliser comme voix</button>
              <button onClick={() => agir("musique", c)}>Utiliser comme musique</button>
            </>
          ) : (
            <>
              {planEnCours !== undefined && <button className="principal" onClick={() => agir("plan", c)} title="Le plan prend ce passage (Entrée)">Appliquer au plan {planEnCours + 1}</button>}
              <button className={planEnCours === undefined ? "principal" : ""} onClick={() => agir("fin", c)} title="À la suite du montage (Entrée)">Ajouter à la fin</button>
              <button onClick={() => agir("curseur", c)} title="Coupe le plan sous le curseur et insère ce passage : la suite se décale (touche « , »)">Insérer au curseur</button>
              <button onClick={() => agir("ecraser", c)} title="Le passage remplace ce qui est au curseur sur sa durée : rien ne se décale (touche « . »)">Écraser au curseur</button>
              <button onClick={() => agir("broll", c)} title="Par-dessus, au curseur (B)">Poser en B-roll</button>
            </>
          )}
          <span className="aide petite" style={{ margin: "0 0 0 auto" }}>
            Espace lecture · J/K/L · ← → image par image · I/O entrée/sortie · Q/W aller à I/O · Entrée ajouter · B B-roll
          </span>
        </div>
      </div>
    </div>
  );
}
