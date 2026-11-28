import { z } from "zod";

// Format d'un template du studio. Tout ce que l'éditeur affiche et modifie vit ici.

const Ressort = z.object({ w: z.number(), z: z.number() });
const Rect = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });

export const TitreSchema = z.object({
  id: z.string(),
  debut: z.number(),
  fin: z.number().nullable(),
  surtitre: z.string(),
  texte: z.string(), // \n = retour à la ligne, *mot* = accent en italique doré
  accentDebut: z.number().optional(), // l'accent peut entrer plus tard que le reste
});

export const PastilleSchema = z.object({
  id: z.string(),
  debut: z.number(),
  fin: z.number(),
  icone: z.string(),
  texte: z.string(),
});

export const BruitageSchema = z.object({
  id: z.string(),
  t: z.number(),
  son: z.string(), // nom d'un fichier de public/sfx sans l'extension
  volume: z.number(),
});

export const CleCameraSchema = z.object({
  id: z.string(),
  t: z.number(),
  x: z.number().optional(),
  y: z.number().optional(),
  zoom: z.number().optional(),
  ressort: z.string(),
});

export const DispositionSchema = z.object({
  id: z.string(),
  t: z.number(),
  mode: z.enum(["seul", "deux"]),
  ressort: z.string().optional(),
  y: z.number().optional(),
  echelle: z.number().optional(),
});

export const TemplateSchema = z.object({
  id: z.string(),
  nom: z.string(),
  version: z.number(),
  // projet fabriqué à partir d'un modèle : true = le chat a le droit de toucher à la chorégraphie
  libre: z.boolean().optional(),
  format: z.object({ largeur: z.number(), hauteur: z.number(), fps: z.number(), duree: z.number() }),
  mood: z.string(),
  ressorts: z.record(z.string(), Ressort),
  medias: z.object({
    dossier: z.string(),
    voix: z.object({ fichier: z.string(), debut: z.number(), volume: z.number() }),
    musique: z.object({ fichier: z.string(), volume: z.number(), volumeFin: z.number(), montee: z.number() }),
    ecrans: z.record(z.string(), z.string()),
    page: z.object({ case: Rect, boutonCommenter: Rect, zoneTexte: Rect, badges: z.array(Rect) }),
  }),
  pistes: z.object({
    titres: z.array(TitreSchema),
    pastilles: z.array(PastilleSchema),
    ecranPatron: z.object({
      etats: z.array(z.object({ id: z.string(), t: z.number(), image: z.string(), barre: z.string(), nom: z.string() })),
      defilement: z.array(z.object({ t: z.number(), y: z.number(), ressort: z.string() })),
      coche: z.object({ t: z.number() }),
      commentaire: z.object({ t: z.number(), texte: z.string(), finSaisie: z.number() }),
      surlignes: z.array(z.object({ t: z.number(), badge: z.number() })),
      finSurlignes: z.number(),
    }),
    telephoneEquipe: z.object({
      notification: z.object({ t: z.number(), titre: z.string(), texte: z.string(), app: z.string() }),
      adminDebut: z.number(),
      adminFin: z.number(),
    }),
    camera: z.array(CleCameraSchema),
    cameraDepart: z.object({ x: z.number(), y: z.number(), zoom: z.number() }),
    disposition: z.array(DispositionSchema),
    morph: z.object({ t: z.number(), fin: z.number() }),
    grandMoment: z.object({ t: z.number(), respiration: z.number() }),
    lien: z.object({ t: z.number(), texte: z.string() }),
    bruitages: z.array(BruitageSchema),
  }),
});

export type Template = z.infer<typeof TemplateSchema>;
export type Titre = z.infer<typeof TitreSchema>;
export type Pastille = z.infer<typeof PastilleSchema>;
export type Bruitage = z.infer<typeof BruitageSchema>;

export const MoodSchema = z.object({
  id: z.string(),
  nom: z.string(),
  description: z.string(),
  couleurs: z.record(z.string(), z.string()),
  polices: z.record(z.string(), z.any()),
  mouvement: z.record(z.string(), z.any()),
  son: z.record(z.string(), z.any()),
  aEviter: z.array(z.string()),
});
export type Mood = z.infer<typeof MoodSchema>;

// ------------------------------------------------------------------ colorimétrie

export const ReglagesCouleurSchema = z.object({
  exposition: z.number().optional(), // en diaphs, 0 = neutre
  contraste: z.number().optional(),
  saturation: z.number().optional(),
  vibrance: z.number().optional(),
  temperature: z.number().optional(),
  teinte: z.number().optional(),
  ombres: z.number().optional(),
  hautesLumieres: z.number().optional(),
  noirs: z.number().optional(),
  blancs: z.number().optional(),
});

// Étalonnage « à la main » (espace Couleur) : roues, courbes et réglages par couleur, cuits en LUT 3D.
const RoueSchema = z.object({ x: z.number(), y: z.number(), l: z.number() }); // couleur dans le disque (-1..1), luminance
const PointCourbe = z.tuple([z.number(), z.number()]);
const CouleurSchema = z.object({ teinte: z.number().optional(), saturation: z.number().optional(), luminance: z.number().optional() });
export const GradeSchema = z.object({
  lift: RoueSchema.optional(), // ombres
  gamma: RoueSchema.optional(), // tons moyens
  gain: RoueSchema.optional(), // hautes lumières
  courbes: z.object({ y: z.array(PointCourbe).optional(), r: z.array(PointCourbe).optional(), g: z.array(PointCourbe).optional(), b: z.array(PointCourbe).optional() }).optional(),
  couleurs: z.record(z.string(), CouleurSchema).optional(), // rouge, orange, jaune, vert, cyan, bleu, violet, magenta
  saturation: z.number().optional(),
});

export const EtalonnageSchema = z.object({
  look: z.string().nullable(), // id d'un look de engine/etalonnage/looks.json
  intensite: z.number().min(0).max(1).optional(), // 1 = look complet
  grain: z.number().nullable().optional(), // null = valeur du look
  vignette: z.number().nullable().optional(),
  halo: z.number().nullable().optional(),
  reglages: ReglagesCouleurSchema.optional(),
  grade: GradeSchema.optional(), // roues, courbes, couleurs pour tout le film (avant le look)
});

// ------------------------------------------------------------------ montage réel et mixte

export const TransitionSchema = z.object({
  type: z.string(), // nom d'une transition gl-transitions (ex. "CrossWarp", "WhipPan") ou "Coupe"
  duree: z.number(), // secondes, chevauchement entre les deux clips
  params: z.record(z.string(), z.any()).optional(),
});

export const ClipSchema = z.object({
  id: z.string(),
  source: z.string(), // chemin dans public/ (vidéo ou image)
  type: z.enum(["video", "image"]),
  duree: z.number(), // durée sur la timeline (secondes)
  entree: z.number().optional(), // point d'entrée dans la source (secondes)
  vitesse: z.number().optional(), // 1 = normale
  volume: z.number().optional(), // son du clip
  // le son déborde sur les plans voisins (J-cut : on entend avant de voir ; L-cut : le son continue sur le plan suivant)
  sonAvant: z.number().optional(), // secondes
  sonApres: z.number().optional(),
  cadrage: z
    .object({
      zoomDebut: z.number().optional(), // 1 = plein cadre (cover)
      zoomFin: z.number().optional(),
      x: z.number().optional(), // décalage du centre, -1..1
      y: z.number().optional(),
      courbe: z.enum(["douce", "lineaire", "depart", "arrivee", "forte", "palier"]).optional(), // du zoom de début au zoom de fin
    })
    .optional(),
  // images clés du cadrage : t en secondes depuis le début du plan. S'il y en a, elles remplacent zoomDebut/zoomFin.
  // courbe : la façon d'aller de cette image clé à la suivante (défaut : douce)
  cles: z.array(z.object({ t: z.number(), zoom: z.number().optional(), x: z.number().optional(), y: z.number().optional(), courbe: z.enum(["douce", "lineaire", "depart", "arrivee", "forte", "palier"]).optional() })).optional(),
  correction: z
    .object({ exposition: z.number().optional(), contraste: z.number().optional(), saturation: z.number().optional(), temperature: z.number().optional() })
    .optional(), // raccord entre plans, avant le look du projet
  grade: GradeSchema.optional(), // étalonnage de ce plan seul (roues, courbes, couleurs), avant celui du film
  transition: TransitionSchema.optional(), // vers le clip suivant
});

export const MotSchema = z.object({ texte: z.string(), debut: z.number(), fin: z.number() });

export const SousTitresSchema = z.object({
  mots: z.array(MotSchema), // horodatés au mot (faster-whisper, WhisperX ou ElevenLabs Scribe)
  style: z.string(), // id d'un style de engine/sous-titres/styles.ts (ex. "hormozi", "karaoke", "pastille")
  motsParGroupe: z.number().optional(), // surcharge du découpage du style
  y: z.number().optional(), // position verticale, 0 = haut, 1 = bas (fraction de la hauteur)
  taille: z.number().optional(),
  couleur: z.string().optional(),
  accent: z.string().optional(),
  contour: z.string().optional(),
  police: z.string().optional(),
  motsCles: z.array(z.string()).optional(), // mots mis en couleur d'accent (en plus des *mots* entre étoiles)
  // d'où viennent les mots : "voix" (ils suivent la piste Voix quand on la déplace) ou "plans" (son des rushs)
  source: z.enum(["voix", "plans"]).optional(),
});

/** Titre animé posé par-dessus le montage : carton d'intertitre, bas de casse, mention.
 *  `texte` : 
 = retour à la ligne, *mot* = passe en couleur d'accent. */
export const TitreMontageSchema = z.object({
  id: z.string(),
  debut: z.number(),
  fin: z.number(),
  surtitre: z.string().optional(), // petite ligne au-dessus, en capitales espacées
  texte: z.string(),
  style: z.enum(["carte", "bandeau", "nu"]).optional(), // défaut : carte
  position: z.enum(["haut", "centre", "bas"]).optional(), // défaut : centre
  y: z.number().optional(), // hauteur libre (0 = haut, 1 = bas) : remplace la position si elle est donnée
  taille: z.number().optional(), // multiplicateur, 1 par défaut
  police: z.string().optional(),
  couleur: z.string().optional(),
  accent: z.string().optional(),
  animation: z.enum(["fondu", "glisse", "ressort", "machine"]).optional(), // défaut : ressort
});

/** B-roll / incrustation : un plan posé PAR-DESSUS la piste principale (plan de coupe plein écran,
 *  image dans l'image en coin…). Il ne décale pas les plans : il a sa place à lui sur la timeline. */
export const IncrustationSchema = z.object({
  id: z.string(),
  source: z.string(), // chemin dans public/
  type: z.enum(["video", "image"]),
  debut: z.number(), // position sur la timeline (secondes)
  duree: z.number(),
  entree: z.number().optional(), // point d'entrée dans la vidéo
  vitesse: z.number().optional(),
  volume: z.number().optional(), // 0 par défaut : on garde le son du plan principal
  cadre: z
    .object({
      x: z.number().optional(), // centre, 0..1 (0,5 = milieu)
      y: z.number().optional(),
      taille: z.number().optional(), // part de l'image, 1 = plein écran
      arrondi: z.number().optional(), // 0..0,5 (0,5 = rond)
    })
    .optional(),
  cadrage: z.object({ zoomDebut: z.number().optional(), zoomFin: z.number().optional() }).optional(),
  fondu: z.number().optional(), // secondes de fondu à l'entrée et à la sortie
  grade: z.lazy(() => GradeSchema).optional(),
});

export const PisteAudioSchema = z.object({
  fichier: z.string(),
  debut: z.number().optional(),
  entree: z.number().optional(), // où commencer dans le fichier (secondes) : coupe le début
  duree: z.number().optional(), // combien de temps on la garde (secondes) : coupe la fin
  muet: z.boolean().optional(), // coupée à l'écoute et au rendu, sans la retirer du projet
  volume: z.number().optional(),
  fonduEntree: z.number().optional(),
  fonduSortie: z.number().optional(),
  sousVoix: z.number().optional(), // volume quand la voix parle (ducking), ex. 0.35
  // images clés du volume : t en secondes sur la timeline, v = multiplicateur (1 = inchangé, 0 = coupé)
  niveaux: z.array(z.object({ t: z.number(), v: z.number() })).optional(),
});

export const ProjetMontageSchema = z.object({
  id: z.string(),
  nom: z.string(),
  mode: z.enum(["montage", "mixte", "motion"]), // rushs seuls / rushs + titres / titres seuls
  format: z.object({ largeur: z.number(), hauteur: z.number(), fps: z.number() }),
  clips: z.array(ClipSchema),
  etalonnage: EtalonnageSchema.optional(),
  sousTitres: SousTitresSchema.optional(),
  voix: PisteAudioSchema.optional(),
  musique: PisteAudioSchema.optional(),
  bruitages: z.array(BruitageSchema.extend({ fichier: z.string().optional() })).optional(),
  titres: z.array(TitreMontageSchema).optional(), // motion par-dessus le réel (modes mixte et motion)
  incrustations: z.array(IncrustationSchema).optional(), // B-roll et images dans l'image, par-dessus les plans
  charte: z.string().optional(), // charte appliquée (chartes/*.json) : les nouveaux titres en prennent les couleurs et polices
  // repères posés sur la timeline (touche M) : un moment à retrouver, une note pour plus tard
  reperes: z.array(z.object({ t: z.number(), nom: z.string().optional(), couleur: z.string().optional() })).optional(),
});

export type ReglagesCouleur = z.infer<typeof ReglagesCouleurSchema>;
export type Grade = z.infer<typeof GradeSchema>;
export type Etalonnage = z.infer<typeof EtalonnageSchema>;
export type Transition = z.infer<typeof TransitionSchema>;
export type Clip = z.infer<typeof ClipSchema>;
export type Mot = z.infer<typeof MotSchema>;
export type SousTitres = z.infer<typeof SousTitresSchema>;
export type TitreMontage = z.infer<typeof TitreMontageSchema>;
export type PisteAudio = z.infer<typeof PisteAudioSchema>;
export type Incrustation = z.infer<typeof IncrustationSchema>;
export type ProjetMontage = z.infer<typeof ProjetMontageSchema>;

// ------------------------------------------------------------------ chartes (style commun vidéos, stories, posts)

const PoliceCharte = z.object({
  famille: z.string(),
  graisse: z.number(),
  majuscules: z.boolean().optional(),
  interlettrage: z.string().optional(),
  hauteur: z.number().optional(),
  style: z.string().optional(),
});

export const CharteSchema = z.object({
  id: z.string(),
  nom: z.string(),
  description: z.string(),
  couleurs: z.object({
    fond: z.string(), fond2: z.string(), surface: z.string(), texte: z.string(), doux: z.string(),
    accent: z.string(), surAccent: z.string(), accent2: z.string().optional(), voile: z.string(),
  }),
  polices: z.object({ titre: PoliceCharte, texte: PoliceCharte, accent: PoliceCharte }),
  forme: z.object({ rayon: z.number(), bordure: z.number(), grain: z.number(), lueur: z.boolean().optional(), ombreDure: z.boolean().optional() }),
  photo: z.object({ look: z.string().nullable(), intensite: z.number() }),
  sousTitres: z.string(), // style de sous-titres associé (engine/sous-titres/styles.ts)
  mouvement: z.object({
    personnalite: z.string(),
    entree: z.enum(["glisse", "flou", "zoom", "rebond", "masque", "coupe"]),
    ressort: z.object({ damping: z.number(), stiffness: z.number(), mass: z.number() }),
    decalage: z.number(), // secondes entre deux éléments qui entrent
  }),
});

// ------------------------------------------------------------------ stories, posts, carrousels

export const GABARITS = ["couverture", "citation", "chiffre", "liste", "evenement", "produit", "appel"] as const;

export const DiapoSchema = z.object({
  id: z.string(),
  gabarit: z.enum(GABARITS),
  surtitre: z.string().optional(),
  titre: z.string().optional(), // *mot* = accent
  texte: z.string().optional(),
  points: z.array(z.string()).optional(),
  chiffre: z.string().optional(), // ex. "+120", "4,8/5", "98 %"
  legende: z.string().optional(),
  auteur: z.string().optional(),
  date: z.object({ jour: z.string(), mois: z.string(), heure: z.string().optional() }).optional(),
  lieu: z.string().optional(),
  prix: z.string().optional(),
  badge: z.string().optional(),
  bouton: z.string().optional(),
  photo: z.string().optional(), // chemin dans public/
  cadragePhoto: z.object({ x: z.number().optional(), y: z.number().optional() }).optional(), // 0..100 (%), point d'intérêt
});

export const PublicationSchema = z.object({
  id: z.string(),
  nom: z.string(),
  type: z.enum(["story", "post", "carrousel"]),
  format: z.enum(["story", "portrait", "carre"]), // 1080×1920, 1080×1350, 1080×1080
  charte: z.string(),
  compte: z.string().optional(), // @compte affiché sur les gabarits
  animee: z.boolean(),
  dureeDiapo: z.number(), // secondes par diapo (story : 5 à 15)
  diapos: z.array(DiapoSchema),
  musique: PisteAudioSchema.optional(),
  guides: z.boolean().optional(), // zones sûres visibles dans l'aperçu (jamais à l'export)
});

export type Charte = z.infer<typeof CharteSchema>;
export type Diapo = z.infer<typeof DiapoSchema>;
export type Publication = z.infer<typeof PublicationSchema>;
