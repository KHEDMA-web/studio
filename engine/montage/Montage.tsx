import React, { useMemo } from "react";
import { AbsoluteFill, Sequence, staticFile, useVideoConfig } from "remotion";
import { Audio } from "@remotion/media";
import { chargerPolices } from "../fonts";
import { niveauA, placerClips } from "./calcul";
import { Piste } from "./Piste";
import { SousTitres } from "../sous-titres/SousTitres";
import { Titres } from "./Titres";
import { Incrustations } from "./Incrustations";
import type { Mot, PisteAudio, ProjetMontage } from "../schema";

chargerPolices();

/** `proxies` : versions légères des rushs lourds, pour l'aperçu de l'éditeur seulement (jamais à l'export). */
export type MontageProps = { projet: ProjetMontage; proxies?: Record<string, string> };

/** Volume de la musique : baisse sous la voix (ducking), avec attaque et relâche douces. */
const courbeSousVoix = (mots: Mot[], piste: PisteAudio, fps: number) => {
  const base = piste.volume ?? 1;
  const bas = piste.sousVoix ?? base;
  const attaque = 0.15;
  const relache = 0.45;
  return (fAbs: number) => {
    const t = fAbs / fps;
    let presence = 0;
    for (const m of mots) {
      if (t < m.debut - attaque) break;
      if (t <= m.fin) presence = Math.max(presence, Math.min(1, (t - (m.debut - attaque)) / attaque));
      else if (t - m.fin < relache) presence = Math.max(presence, 1 - (t - m.fin) / relache);
    }
    return base + (bas - base) * presence;
  };
};

/** Sans sous-titres, on ne sait pas quand la voix parle : la musique baisse pendant toute la piste Voix. */
const motsDeLaVoix = (voix: PisteAudio | undefined, duree: number): Mot[] => {
  if (!voix || voix.muet) return [];
  const debut = voix.debut ?? 0;
  return [{ texte: "", debut, fin: Math.min(duree, debut + (voix.duree ?? duree)) }];
};

const PisteSon: React.FC<{ piste: PisteAudio; duree: number; mots?: Mot[] }> = ({ piste, duree, mots }) => {
  const { fps } = useVideoConfig();
  const debut = Math.round((piste.debut ?? 0) * fps);
  const jusquAuBout = Math.max(1, Math.round(duree * fps) - debut);
  // piste.duree : on raccourcit la piste (ex. garder 10 s d'une voix de 14 s)
  const total = piste.duree ? Math.max(1, Math.min(jusquAuBout, Math.round(piste.duree * fps))) : jusquAuBout;
  const entree = piste.entree ? Math.round(piste.entree * fps) : undefined;
  const sousVoix = useMemo(() => (mots && piste.sousVoix !== undefined ? courbeSousVoix(mots, piste, fps) : null), [mots, piste, fps]);
  // piste coupée : on ne la joue pas, mais elle reste dans le projet
  if (piste.muet) return null;
  return (
    <Sequence from={debut} durationInFrames={total} layout="none">
      <Audio
        src={staticFile(piste.fichier)}
        trimBefore={entree}
        volume={(f) => {
          const v = (sousVoix ? sousVoix(f + debut) : piste.volume ?? 1) * niveauA(piste.niveaux, (f + debut) / fps);
          const fi = piste.fonduEntree ? Math.min(1, f / (piste.fonduEntree * fps)) : 1;
          const fo = piste.fonduSortie ? Math.min(1, (total - f) / (piste.fonduSortie * fps)) : 1;
          return v * Math.max(0, Math.min(fi, fo));
        }}
      />
    </Sequence>
  );
};

export const Montage: React.FC<MontageProps> = ({ projet, proxies }) => {
  const { fps, durationInFrames } = useVideoConfig();
  const places = useMemo(() => placerClips(projet.clips), [projet.clips]);
  const duree = durationInFrames / fps;
  const mots = projet.sousTitres?.mots.length ? projet.sousTitres.mots : motsDeLaVoix(projet.voix, duree);
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      <Piste places={places} etalonnage={projet.etalonnage} proxies={proxies} />
      {projet.incrustations?.length ? <Incrustations items={projet.incrustations} etalonnage={projet.etalonnage} proxies={proxies} /> : null}
      {projet.titres?.length ? <Titres titres={projet.titres} /> : null}
      {projet.sousTitres ? <SousTitres st={projet.sousTitres} /> : null}
      {projet.voix ? <PisteSon piste={projet.voix} duree={duree} /> : null}
      {projet.musique ? <PisteSon piste={projet.musique} duree={duree} mots={mots} /> : null}
      {(projet.bruitages ?? []).map((b) => (
        <Sequence key={b.id} from={Math.round(b.t * fps)} layout="none" name={`Bruitage ${b.son}`}>
          <Audio src={staticFile(b.fichier ?? `sfx/${b.son}.wav`)} volume={b.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
