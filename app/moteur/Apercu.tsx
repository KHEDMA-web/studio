"use client";
import { Player } from "@remotion/player";
import { Montage } from "../../engine/montage/Montage";
import type { ProjetMontage } from "../../engine/schema";

// Un seul lecteur par onglet : le moteur rend avec WebGL, et un navigateur ne tient
// qu'une quinzaine de contextes. On montre donc un grand aperçu plutôt que 34 vignettes.
export default function ApercuMoteur({ projet, duree }: { projet: ProjetMontage; duree: number }) {
  const { largeur, hauteur, fps } = projet.format;
  return (
    <Player
      component={Montage}
      inputProps={{ projet }}
      durationInFrames={Math.max(2, Math.round(duree * fps))}
      fps={fps}
      compositionWidth={largeur}
      compositionHeight={hauteur}
      // la hauteur commande, la largeur suit : un 9:16 ne déborde pas de l'écran
      style={{ height: "min(58vh, 720px)", width: "auto", maxWidth: "100%", aspectRatio: `${largeur} / ${hauteur}`, borderRadius: 12, overflow: "hidden", background: "#000" }}
      loop
      autoPlay
      clickToPlay={false}
      doubleClickToFullscreen={false}
      spaceKeyToPlayOrPause={false}
      preferredEffectBackend="webgl2"
      acknowledgeRemotionLicense
    />
  );
}
