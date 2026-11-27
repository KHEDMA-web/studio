# Composants tiers et licences

| Composant | Usage dans le Studio | Licence |
|---|---|---|
| Remotion 4 | moteur de rendu | licence Remotion (gratuite pour un indépendant ou une équipe de 3 personnes max) |
| gl-transitions | 224 transitions GLSL | MIT (2 transitions en BSD) |
| pycaps (Franco Zanardi) | inspiration des styles de sous-titres (états par mot, découpe, presets) | MIT |
| remotion-captioneer (Shuvo Roy) | inspiration des animations de sous-titres | MIT |
| earshot (Leon Lin) | fabrication locale de bruitages | MIT |
| faster-whisper / WhisperX | transcription au mot | MIT / BSD-2 |
| PySceneDetect | découpe en plans | BSD-3 |
| auto-editor | coupe des silences | Unlicense |
| colour-science, scikit-image | calculs de couleur | BSD-3 |
| Demucs (optionnel) | séparation voix / musique | MIT |
| Polices (Fontsource) | Inter, Montserrat, Anton, Bebas Neue, Poppins, Press Start 2P, Bangers, Archivo Black, JetBrains Mono, DM Serif Display, Cormorant | OFL 1.1 |
| Permanent Marker | police | Apache 2.0 |
| Photos d'exemple (public/echantillons) | gabarits de démonstration | licence Unsplash (usage gratuit, commercial compris) ; images scikit-image (domaine public) |
| Sons Openverse | bibliothèque | licence propre à chaque son, notée dans `public/sfx/bibliotheque/index.json` |
| Real SFX (Clipwing) | non inclus : le Studio exporte seulement ses listes de bruitages (`montage.py cues`) | licence non indiquée par l'auteur |

Le code des styles de sous-titres et du compositeur est écrit pour le Studio ; les projets MIT ci-dessus ont servi de
référence pour les familles de styles et leurs réglages.
