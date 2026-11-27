// Les compositions de démonstration ne dépendent plus de projects/ : on peut supprimer les projets de démo sans casser le rendu.
import React from "react";
import { Composition } from "remotion";
import { Keynote, type KeynoteProps } from "./templates/keynote/Keynote";
import { Montage, type MontageProps } from "./montage/Montage";
import { dureeProjet } from "./montage/calcul";
import { PlancheSousTitres, TUILE, type PlancheProps } from "./sous-titres/Planche";
import { STYLES_SOUS_TITRES } from "./sous-titres/styles";
import motsDemo from "./demo/mots.json";
import { Publication, dureePublication, type PublicationProps } from "./publications/Publication";
import { PlanchePublications, type PlanchePubProps } from "./publications/Planche";
import { FORMATS } from "./publications/chartes";
import demoStory from "./demo/story.json";
import demoCarrousel from "./demo/carrousel.json";
import diaposExemple from "./demo/diapos-exemple.json";
import type { Diapo, Publication as PublicationT } from "./schema";
import template from "../templates/barbacane-keynote/template.json";
import mood from "../moods/studio-clair.json";
import demoMontage from "./demo/montage.json";
import type { Mood, ProjetMontage, Template } from "./schema";

// Chaque template du dossier templates/ et chaque projet de montage devient une composition.
export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="barbacane-keynote"
      component={Keynote}
      defaultProps={{ template: template as unknown as Template, mood: mood as unknown as Mood } satisfies KeynoteProps}
      calculateMetadata={({ props }) => ({
        fps: props.template.format.fps,
        width: props.template.format.largeur,
        height: props.template.format.hauteur,
        durationInFrames: Math.round(props.template.format.duree * props.template.format.fps),
      })}
      durationInFrames={1980}
      fps={60}
      width={1080}
      height={1920}
    />
    <Composition
      id="montage"
      component={Montage}
      defaultProps={{ projet: demoMontage as unknown as ProjetMontage } satisfies MontageProps}
      calculateMetadata={({ props }) => ({
        fps: props.projet.format.fps,
        width: props.projet.format.largeur,
        height: props.projet.format.hauteur,
        durationInFrames: Math.max(1, Math.round(dureeProjet(props.projet) * props.projet.format.fps)),
      })}
      durationInFrames={300}
      fps={30}
      width={1080}
      height={1920}
    />
    <Composition
      id="planche-sous-titres"
      component={PlancheSousTitres}
      defaultProps={{ mots: motsDemo, fond: "echantillons/paysage.jpg", colonnes: 6 } satisfies PlancheProps}
      durationInFrames={330}
      fps={30}
      width={6 * TUILE.l + 7 * TUILE.marge}
      height={Math.ceil(STYLES_SOUS_TITRES.length / 6) * (TUILE.h + TUILE.etiquette + TUILE.marge) + TUILE.marge}
    />
    {[
      { id: "publication", p: demoStory },
      { id: "publication-carrousel", p: demoCarrousel },
    ].map(({ id, p }) => (
      <Composition
        key={id}
        id={id}
        component={Publication}
        defaultProps={{ publication: p as unknown as PublicationT, diapo: null, figee: false } satisfies PublicationProps}
        calculateMetadata={({ props }) => ({
          fps: 30,
          width: FORMATS[props.publication.format].largeur,
          height: FORMATS[props.publication.format].hauteur,
          durationInFrames: Math.max(1, Math.round(dureePublication(props.publication, props.diapo) * 30)),
        })}
        durationInFrames={150}
        fps={30}
        width={1080}
        height={1920}
      />
    ))}
    <Composition
      id="planche-publications"
      component={PlanchePublications}
      defaultProps={{ diapos: diaposExemple as unknown as Diapo[], format: "portrait", echelle: 0.22, compte: "@maisonsable" } satisfies PlanchePubProps}
      durationInFrames={1}
      fps={30}
      width={Math.ceil(150 + 16 + 7 * (1080 * 0.22 + 16) + 48)}
      height={Math.ceil(6 * (1350 * 0.22 + 22) + 48)}
    />
  </>
);
