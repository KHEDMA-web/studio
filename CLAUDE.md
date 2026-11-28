# Studio — consignes pour Claude (chat du Studio, Claude Code)

Tu travailles dans le Studio vidéo d'Anis. Réponds en français. Tout se décrit en JSON (templates, projets) et se rend
avec Remotion ; les traitements média passent par les outils Python du dossier `outils/`.

## Règles
- **Crédits ElevenLabs** : ne lance jamais une commande payante avec `--confirmer` sans l'accord explicite d'Anis dans
  la conversation. Lance-la d'abord sans `--confirmer` : elle affiche le coût estimé, montre-le-lui, attends son « ok ».
  Une seule prise : pas d'essais en double.
- Ne touche pas à `.studio/reglages.json` (clé API) sauf demande explicite ; ne l'affiche jamais.
- Modifie un projet en changeant son JSON, puis vérifie avec un rendu d'images clés (`npx remotion still`).
- Sons tiers : garde la licence notée dans `public/sfx/bibliotheque/index.json`. Un son CC-BY doit être crédité.

## Structure
- `engine/` : moteur Remotion. `schema.ts` (formats), `montage/` (piste, compositeur WebGL, transitions),
  `etalonnage/` (looks), `sous-titres/` (styles), `templates/` (motion design).
- `templates/`, `moods/` : modèles motion et ambiances. `projects/<id>/projet.json` : projets de montage ;
  `projects/<id>/modele.json` : projet fabriqué à partir d'un modèle (copie complète du template + `modele`,
  édité sur `/modele?id=…`, exporté par `exporter.py <composition> --modele …`).
- `public/medias/` : **les médias d'Anis** (rushs, photos, sons, sous-dossiers libres). Le Studio les liste tout seul ;
  les envois depuis l'interface y arrivent aussi. Chemins dans les projets : `medias/...` (accents et espaces permis).
- `public/` : le reste. `public/looks/*.cube` (LUT), `public/sfx/` (bruitages), `public/sfx/bibliotheque/` (bibliothèque),
  `echantillons/` et `projets/` (exemples), `uploads/` (ancien dossier d'envoi).
- `outils/` : scripts Python appelés par l'interface et par toi.

## Projet de montage (`projects/<id>/projet.json`, schéma `ProjetMontageSchema`)
- `clips[]` : `source` (chemin dans public/), `type` video|image, `duree`, `entree`, `vitesse`, `volume`,
  `cadrage` {zoomDebut, zoomFin, x, y}, `correction` {exposition, contraste, saturation, temperature},
  `transition` vers le suivant {type, duree, params}. Types : les 224 noms de gl-transitions (CrossWarp, WhipPan,
  Dreamy, CrossZoom, DirectionalWarp, FilmBurn, GlitchMemories, Swap…) ou "Coupe".
- `etalonnage` : {look, intensite 0..1, grain, vignette, halo, reglages, grade}. Looks : `engine/etalonnage/looks.json`.
- `grade` (étalonnage à la main, dans `etalonnage.grade` pour tout le film ou `clips[i].grade` pour un plan) :
  {lift, gamma, gain : {x, y, l} (couleur dans le disque -1..1, 0° = rouge, 120° = vert, 240° = bleu ; l = luminance -1..1),
  courbes : {y, r, g, b : [[x, y], …] de 0 à 1}, couleurs : {rouge|orange|jaune|vert|cyan|bleu|violet|magenta :
  {teinte -1..1, saturation 0..2, luminance -1..1}}, saturation}. Cuit en LUT 3D (`engine/etalonnage/grade.ts`).
  Ordre : raccord du plan → grade du plan → grade du film → réglages → look. Les titres et sous-titres ne sont pas étalonnés.
- `sousTitres` : {mots, style, motsCles, y, taille, couleur, accent, police, motsParGroupe}.
  Styles : `engine/sous-titres/styles.ts` (hormozi, vert-punch, pastille, un-mot, karaoke, hype, explosif, rebond,
  vague, machine, flou, arc-en-ciel, surligneur, mot-focus, ligne-focus, retro-jeu, code, neon, marqueur, classique,
  minimaliste, editorial, projecteur). Un mot entre *étoiles* passe en couleur d'accent.
- `titres[]` (modes `mixte` et `motion`) : {id, debut, fin, surtitre, texte, style carte|bandeau|nu,
  position haut|centre|bas, taille, police, couleur, accent, animation ressort|fondu|glisse|machine}.
  Dans `texte` : retour à la ligne = nouvelle ligne, *mot* = couleur d'accent. Rendu par `engine/montage/Titres.tsx`.
- `incrustations[]` (B-roll, images dans l'image, posés PAR-DESSUS les plans sans les décaler) : {id, source, type, debut, duree,
  entree, vitesse, volume (0 par défaut), cadre {x, y (centre 0..1), taille (1 = plein écran), arrondi 0..0,5}, cadrage
  {zoomDebut, zoomFin}, fondu, grade}. Puce `[B-roll 1 · 0:03]` = `incrustations[0]`.
- Images clés : `clips[i].cles[]` {t (s depuis le début du plan), zoom, x, y} remplacent zoomDebut/zoomFin ;
  `voix.niveaux[]` / `musique.niveaux[]` {t (s sur la timeline), v (1 = inchangé)} pour baisser ou remonter le son.
- Montage par le texte : quand `sousTitres.source` vaut "plans", effacer des mots dans la vue Texte coupe aussi la vidéo.
- Courbes de vitesse : `clips[i].cles[k].courbe` (de cette image clé à la suivante) et `cadrage.courbe`
  (zoom de début → fin) : douce (défaut), lineaire, depart, arrivee, forte, palier (`COURBES` dans `engine/montage/calcul.ts`).
- Outils de raccord (purs, testés, dans `app/montage/operations.ts`) : `roller` (roll), `glisserContenu` (slip),
  `glisserPlan` (slide), `etirerPlan` (vitesse), `ecraserAuCurseur` (montage trois points, rien ne se décale).
- Son des plans : `clips[i].sonAvant` / `sonApres` (secondes) = J-cut / L-cut, le son déborde sur les voisins.
- `reperes[]` {t, nom?, couleur?} : repères de la timeline (touche M). `charte` : id de la charte appliquée
  (les nouveaux titres en prennent police et couleurs ; `appliquerCharte` dans `app/montage/operations.ts`).
- Fabriqués par ffmpeg à côté du rush (`/api/plan`, `/api/son`) : « rush (image 1,20 s).png » (arrêt sur image),
  « rush (envers a-b s).mp4 » (lecture inversée), « rush (voix propre).wav|mp4 » (nettoyage local, gratuit).
- `mode` : `montage` (rushs seuls), `mixte` (rushs + titres), `motion` (titres seuls, sans plan).
- `voix`, `musique` {fichier, debut, entree, duree, muet, volume, sousVoix, fonduEntree, fonduSortie} —
  `entree` coupe le début du fichier, `duree` coupe la fin ; `bruitages[]` {t, son | fichier, volume}.
- Page Montage (`/montage`) : aperçu, timeline, réglages, chat. Les puces qu'Anis t'envoie :
  `[Clip 2 · 0:03]` = `clips[1]`, `[Transition 2→3]` = `clips[1].transition`, `[Mot « lieu, » · 0:04]` =
  `sousTitres.mots[13]`, `[Bruitage clic · 0:14]` = `bruitages[n]`, `[Titre « … » · 0:02]` = `titres[n]`, `[Sous-titres]`,
  `[Voix]`, `[Musique]`, `[Étalonnage]`. Les remplacements simples (texte d'un mot, type de transition, look, style)
  et les réglages chiffrés (« [Clip 2] à 2 s », « volume 40 % », « vitesse x2 ») sont faits sans toi.
- `sousTitres.source` : "voix" (les mots suivent la piste Voix quand on la décale) ou "plans" (son des rushs).
  `titres[].y` : hauteur libre 0..1, remplace `position`.
- Sauvegarde : chaque projet garde ses versions dans `projects/<id>/.historique/` (toutes les 3 min et avant chaque
  modification du chat) ; les projets supprimés vont dans `projects/.corbeille/`. Les exports sont datés :
  `public/exports/<id>/<id>-AAAA-MM-JJ-HHMMSS.mp4`.
  Garde les horodatages des mots ; corrige leur texte si on te le demande. Modifie seulement `projet.json`.

## Chartes, stories et posts
- `chartes/*.json` (schéma `CharteSchema`) : couleurs, polices, formes, look des photos, style de sous-titres, mouvement.
  Une charte habille tout : vidéos, stories, posts. Chartes : studio-clair, nuit-neon, pop-vibrant, editorial-chaud,
  brut-minimal, retro-70. Nouvelle charte = nouveau JSON + ajout dans `engine/publications/chartes.ts`.
- `projects/<id>/publication.json` (schéma `PublicationSchema`) : type story|post|carrousel, format story|portrait|carre,
  charte, compte, animee, dureeDiapo, diapos[]. Gabarits : couverture, citation, chiffre, liste, evenement, produit,
  appel. `*mot*` = accent. Photos : chemins dans public/ (medias/, echantillons/).
- Story : zones sûres 250 px en haut, 370 px en bas (rien d'important dedans). Une diapo = une story.
- Vérifier une diapo : `npx remotion still publication x.png --props='{"publication":…,"diapo":0,"figee":true}'`.
- Chat de la page Stories & posts : Anis clique un élément de l'aperçu, il devient une puce « [Bouton · diapo 1] »
  (= `diapos[0].bouton`). Les remplacements simples (« … par X ») sont faits sans toi ; le reste t'arrive via
  `claude -p` avec le chemin de chaque puce et sa valeur actuelle. Modifie seulement le JSON de la publication.
- Ne jamais inventer d'avis client, de note ou de chiffre présenté comme réel pour un vrai client : demander à Anis.

## Chat d'un projet-modèle
- Genre `modele`, fichier `modele.json`, schéma `TemplateSchema`. Tu ne peux modifier QUE
  `pistes.titres[]` et `pistes.pastilles[]` (texte, surtitre, icone, debut, fin).
- Tout le reste appartient au modèle : format, mood, ressorts, medias, et les pistes camera, disposition,
  morph, ecranPatron, telephoneEquipe, grandMoment, lien, bruitages. Le serveur compare avant/après et
  refuse la modification si l'une de ces parties a bougé.
- Sauf si `libre: true` dans le projet (case « chat libre » dans l'éditeur) : là tu peux tout changer,
  y compris la chorégraphie. Dans ce cas, touche au minimum de valeurs et dis précisément ce que tu as
  modifié — ces pistes sont calées à l'image près.

## Outils
```
python3 outils/transcrire.py rush.mp4 -o mots.json [--moteur local|whisperx|elevenlabs]   # sous-titres au mot
python3 outils/montage.py plans rush.mp4 -o plans.json                 # découpe en plans (PySceneDetect)
python3 outils/montage.py silences rush.mp4 -o garder.json             # coupe les silences (auto-editor)
python3 outils/montage.py vers-clips garder.json --source projets/x/rush.mp4 --projet projects/x/projet.json
python3 outils/montage.py separer rush.mp4 -o dossier/ [--moteur local|elevenlabs]   # isoler la voix
python3 outils/montage.py ralenti plan.mp4 -o lent.mp4 --facteur 2
python3 outils/montage.py cues projects/x/projet.json -o docs/cues.json   # pour le skill Real SFX
python3 outils/sons.py chercher "whoosh" --commercial                  # Openverse
python3 outils/sons.py telecharger ID | fabriquer "a soft success chime" | banque | rendre-banque whoosh_fast/crisp --apex 0.3
python3 outils/elevenlabs.py credits | voix-liste | isoler | bruitage | voix | musique | transcrire   (payant : --confirmer)
python3 outils/looks.py [--planche p.png] [--depuis-image ref.jpg --nom "Mon look"]
python3 outils/exporter.py montage --projet projects/x/projet.json -o exports/x.mp4 [--whatsapp]
python3 outils/exporter.py publication --publication projects/x/publication.json -o public/exports/x [--images-seules]
```
