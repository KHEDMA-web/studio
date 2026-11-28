# Studio

Studio vidéo personnel : templates motion design, montage de rushs réels, mode mixte, colorimétrie,
sous-titres animés, audio (ElevenLabs, Openverse, earshot). Tout tourne sur ton ordinateur.

## Installation (une fois)
1. Installe Node.js 20+, Python 3.10+ et ffmpeg (Windows : `winget install Gyan.FFmpeg`).
2. Dans ce dossier :
   ```
   npm install
   pip install -r requirements.txt
   npm run looks          # fabrique les 34 LUT dans public/looks
   ```
3. Avec une carte NVIDIA (facultatif) : installe PyTorch CUDA, puis `pip install demucs whisperx`.

## Utilisation
- `npm run studio` puis http://localhost:3333 : **la bibliothèque** — tous tes projets, exportés ou non,
  avec le bouton « Nouveau projet ». C'est la page d'entrée : une vidéo finie se retrouve toujours ici.
- **Montage** (`/montage?id=…`) : l'éditeur. En vertical, l'aperçu prend toute la hauteur à gauche ; à droite,
  le panneau à onglets (Réglages, Médias, Moteur, **Chat**) au-dessus de la timeline. Chat ouvert, un clic dans
  l'aperçu pose l'élément dans ta phrase ; sinon il affiche ses réglages. Sous-titres : la section « Texte »
  corrige toute la transcription comme un document (les minutages suivent). « ★ Accent » met un mot en couleur.
- **Modèle** (`/modele?id=…`) : un projet fabriqué à partir d'un modèle de `templates/`. On y change les
  textes, les minutages et les sons ; la chorégraphie (caméra, morphs, écrans) reste celle du modèle.
  Se crée depuis « Nouveau projet → Motion design → un modèle ». Le chat y est disponible, mais bridé :
  il ne peut changer que les textes et les minutages des titres et des pastilles. Toute réponse qui toucherait
  à la chorégraphie est refusée côté serveur, le projet ne bouge pas. La case « chorégraphie verrouillée »
  de la barre lève le verrou quand tu veux vraiment tout modifier.
- **Stories & posts** (`/publications`) : stories, posts et carrousels animés.
- **Moteur** (`/moteur`) : la planche complète, avec aperçu sur une image d'exemple. Accessible depuis
  l'onglet Moteur de l'éditeur (« Planche ↗ »).
- **Son** (`/audio`) : bibliothèque de sons, isoler une voix, transcrire. Les moteurs non installés sont grisés.
- `npm run remotion` : **outil de développement**, pas pour l'usage courant. Ouvre Remotion Studio, l'atelier
  du moteur de rendu : on y inspecte les compositions image par image quand on code le moteur ou un modèle.
- `npm run export -- montage --projet projects/demo-montage/projet.json -o exports/demo.mp4 --whatsapp`

## Tes médias
- Range tes rushs, photos et sons dans **`public/medias`** (sous-dossiers permis) : l'onglet Médias de l'éditeur
  les affiche tout seul, et se met à jour quand tu reviens sur la fenêtre. Le bouton « Ouvrir le dossier medias »
  ouvre ce dossier dans l'Explorateur.
- Tu peux aussi glisser des fichiers sur l'éditeur (ils sont rangés dans `public/medias`) ; lâchés sur la timeline,
  ils arrivent en plus au montage. Pas de limite de taille.

## Sécurité
- Le Studio n'écoute que ton ordinateur (`127.0.0.1`) : personne sur le même Wi-Fi ne peut l'ouvrir.
- Ses routes `/api` refusent les requêtes envoyées par un autre site ouvert dans ton navigateur (fichier `proxy.ts`).
  Sans ça, une page web malveillante pourrait lancer des générations ElevenLabs ou faire modifier ton projet.

## Le chat
- Il passe par Claude Code et ton abonnement (commande `claude`, connectée une fois). Pas de clé d'API.
- Claude travaille dans `.studio/chat/…` sur une copie du projet, avec des fiches de référence : il ne peut pas
  toucher au code du Studio. Seul le fichier du projet revient, après vérification.
- Avant chaque modification du chat, l'ancienne version est gardée dans `projects/<id>/.historique/` (30 dernières).
- La conversation continue d'un message à l'autre ; « Nouvelle conversation » repart de zéro.
- Pendant que Claude travaille, l'éditeur est bloqué (sinon vos deux modifications s'écraseraient).

## Montage
- **B-roll** : onglet Médias, « + B-roll » sur une vidéo ou une photo : posé au curseur, par-dessus les plans (plein écran
  ou en coin, au choix). Sa piste est juste sous la vidéo.
- **Images clés** : « ◆ Image clé au curseur » dans le cadrage d'un plan (zoom et position qui bougent librement) ;
  « ◆ Point au curseur » dans la voix ou la musique (baisser la musique le temps d'une phrase).
- **Montage par le texte** : sous-titres tirés du son des plans → section Texte : efface une phrase ratée, elle disparaît
  aussi de la vidéo.
- **Fichiers introuvables** : un rush renommé ou déplacé est signalé en haut de l'éditeur, avec le fichier du même nom
  retrouvé ailleurs : un clic le relie.
- **Rushs 4K** : le Studio prépare tout seul une version légère pour l'aperçu (dans `public/medias/.proxies`) ; l'export
  utilise toujours l'original.
- **Couleur** : bascule Montage | Couleur dans la barre (roues, courbes, couleurs, instruments, avant/après).

## Tests
- `npm test` : les calculs du montage (coupes, sous-titres, montage par le texte, images clés, étalonnage, chat).

## Versions et corbeille
- Chaque projet garde ses versions (toutes les 3 minutes de travail, et avant chaque modification du chat) :
  bouton « Versions » de l'éditeur. Ctrl+Z annule, Ctrl+Maj+Z ou Ctrl+Y rétablit.
- Supprimer un projet dans la bibliothèque le met dans `projects/.corbeille` : bouton « Restaurer » en bas de page.

## Exports
- Chaque export est daté (`public/exports/<projet>/`) : le précédent n'est plus écrasé.
- Ils tournent en tâche de fond : barre de progression, bouton « Arrêter », et le suivi reprend si tu recharges
  la page. Pas de limite de durée.

## Windows
- Le chat envoie la demande à Claude par l'entrée standard, et l'export lance Remotion avec Node directement :
  les deux marchent sans `npx` ni guillemets. Le Python utilisé est `STUDIO_PYTHON` (fichier `.env.local`), sinon `py`.
- Les outils Python tournent en UTF-8 (accents des sous-titres, emojis dans les titres).
Licences des composants : `NOTICE.md`.


## Nouveautés de l'éditeur
- **Palette de commandes** : Ctrl+K partout (commandes de la page, pages, projets).
- **Son des rushs** : forme d'onde sur chaque plan vidéo (calculée par ffmpeg, en cache dans `.studio/ondes`),
  J-cut / L-cut (« Son avant / après »), « ✨ Nettoyer » la voix d'un rush ou de la piste Voix, sans crédits.
- **Repères** : M pose ou retire un repère ; double-clic pour le nommer, clic droit pour le retirer ;
  Ctrl+← / Ctrl+→ sautent d'un repère ou d'une coupe à l'autre.
- **Arrêt sur image** et **lecture à l'envers** dans les réglages d'un plan vidéo.
- **Export** : plusieurs formats d'un coup (9:16, 4:5, 1:1, 16:9 — recadrage au centre), file d'attente
  (un rendu à la fois). En ligne de commande : `exporter.py montage --projet … -o … --format 1080x1350`.
- **Charte** : panneau Projet, un clic habille look, sous-titres et titres.
- **Bibliothèque** : recherche (Entrée ouvre s'il ne reste qu'un projet), tri, aperçu des projets pas encore exportés.
- **Outils de raccord** (barre de la timeline) : Sélection `V`, Lame `C`, Raccord/roll `N`, Contenu/slip `Y`,
  Glissement/slide `U`, Vitesse `R`. Visionneuse : `,` insérer au curseur, `.` écraser au curseur.
- **Courbes de vitesse** des images clés et du zoom : douce, linéaire, départ doux, arrivée douce, forte, palier.
- **Historique** (🕘 à côté de ↶ ↷) : chaque étape nommée et datée, on revient (ou on rétablit) d'un clic.
- **Sauvegarde de secours** : chaque modification est gardée dans le navigateur ; si le Studio se ferme avant
  l'enregistrement, un bandeau propose de la restaurer à la réouverture.
