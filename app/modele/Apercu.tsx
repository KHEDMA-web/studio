"use client";
import { Player, type PlayerRef } from "@remotion/player";
import { useEffect, type RefObject } from "react";
import { Keynote } from "../../engine/templates/keynote/Keynote";
import mood from "../../moods/studio-clair.json";
import type { Mood, Template } from "../../engine/schema";

// Aperçu d'un projet fabriqué à partir d'un modèle : c'est la composition du modèle,
// nourrie par le JSON du projet. Ce qu'on voit est exactement ce qui sera exporté.
export default function ApercuModele({ projet, joueur, surImage, surLecture }: {
  projet: Template;
  joueur: RefObject<PlayerRef | null>;
  surImage: (frame: number) => void;
  surLecture: (enLecture: boolean) => void;
}) {
  const { largeur, hauteur, fps, duree } = projet.format;

  useEffect(() => {
    const p = joueur.current;
    if (!p) return;
    const image = (e: { detail: { frame: number } }) => surImage(e.detail.frame);
    const lecture = () => surLecture(true);
    const pause = () => surLecture(false);
    p.addEventListener("frameupdate", image);
    p.addEventListener("seeked", image);
    p.addEventListener("play", lecture);
    p.addEventListener("pause", pause);
    p.addEventListener("ended", pause);
    return () => {
      p.removeEventListener("frameupdate", image);
      p.removeEventListener("seeked", image);
      p.removeEventListener("play", lecture);
      p.removeEventListener("pause", pause);
      p.removeEventListener("ended", pause);
    };
  }, [joueur, surImage, surLecture]);

  return (
    <Player
      ref={joueur}
      component={Keynote}
      inputProps={{ template: projet, mood: mood as unknown as Mood }}
      durationInFrames={Math.max(2, Math.round(duree * fps))}
      fps={fps}
      compositionWidth={largeur}
      compositionHeight={hauteur}
      // la hauteur de l'écran commande : l'aperçu prend toute la place verticale de sa colonne
      style={{ height: "calc(100dvh - 160px)", width: "auto", maxWidth: "100%", aspectRatio: `${largeur} / ${hauteur}`, borderRadius: 12, overflow: "hidden", background: "#000" }}
      controls
      clickToPlay={false}
      doubleClickToFullscreen={false}
      spaceKeyToPlayOrPause={false}
      preferredEffectBackend="webgl2"
      acknowledgeRemotionLicense
    />
  );
}
