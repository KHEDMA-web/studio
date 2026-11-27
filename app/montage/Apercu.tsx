"use client";
import { Player, type PlayerRef } from "@remotion/player";
import { useEffect, type RefObject } from "react";
import { Montage } from "../../engine/montage/Montage";
import { dureeProjet } from "../../engine/montage/calcul";
import type { ProjetMontage } from "../../engine/schema";

/** Aperçu du montage. Les commandes (lecture, curseur) sont dans la timeline, pas par-dessus l'image. */
export default function ApercuMontage({ projet, joueur, surImage, surLecture, proxies }: {
  projet: ProjetMontage;
  proxies?: Record<string, string>;
  joueur: RefObject<PlayerRef | null>;
  surImage: (frame: number) => void;
  surLecture: (enLecture: boolean) => void;
}) {
  const { largeur, hauteur, fps } = projet.format;
  const duree = Math.max(1, Math.round(dureeProjet(projet) * fps));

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
      component={Montage}
      inputProps={{ projet, proxies }}
      durationInFrames={duree}
      fps={fps}
      compositionWidth={largeur}
      compositionHeight={hauteur}
      style={{ width: "100%", aspectRatio: `${largeur} / ${hauteur}`, borderRadius: 12, overflow: "hidden", background: "#000" }}
      clickToPlay={false}
      doubleClickToFullscreen={false}
      spaceKeyToPlayOrPause={false}
      preferredEffectBackend="webgl2"
      acknowledgeRemotionLicense
    />
  );
}
