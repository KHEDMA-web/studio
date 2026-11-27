// Bibliothèque de styles de sous-titres du Studio.
// Les familles de styles reprennent les idées de deux projets MIT : pycaps (Franco Zanardi : états
// par mot, découpe par phrase et par caractères, presets hype / explosive / word-focus / line-focus /
// minimalist / retro-gaming / neo-minimal) et remotion-captioneer (Shuvo Roy : karaoké, machine à écrire,
// rebond, vague, lueur, pastille, surligneur, flou, arc-en-ciel, échelle, projecteur).
// Le code est réécrit pour le Studio ; voir NOTICE.md.

export type AnimationMot = "aucune" | "pop" | "zoom" | "rebond" | "vague" | "flou" | "machine" | "apparition" | "scintille";
export type AnimationGroupe = "aucune" | "fondu" | "glisse" | "zoom";
export type MotActif = "aucun" | "couleur" | "echelle" | "pastille" | "surligneur" | "karaoke" | "projecteur" | "arc-en-ciel" | "lueur";

export type StyleSousTitres = {
  id: string;
  nom: string;
  categorie: "Réseaux" | "Animés" | "Encadrés" | "Sobres" | "Thème";
  description: string;
  police: string;
  graisse: number;
  taille: number; // px pour une sortie 1080 de large
  majuscules: boolean;
  interlettrage?: string;
  hauteurLigne?: number;
  couleurs: {
    texte: string; // mot déjà dit / par défaut
    avenir: string; // mot pas encore dit
    actif: string; // mot en cours
    motCle: string;
    contour?: string;
    fondActif?: string; // pastille, surligneur
    fondGroupe?: string; // boîte derrière tout le groupe
  };
  contour: number; // épaisseur du contour en px (0 = aucun)
  ombre?: string;
  decoupe: { maxMots: number; maxCaracteres: number; parPhrase: boolean };
  y: number; // 0 = haut, 1 = bas
  largeur: number; // fraction de la largeur
  animationMot: AnimationMot;
  animationGroupe: AnimationGroupe;
  sortie: "aucune" | "fondu" | "glisse";
  actif: MotActif;
  ecriture: { sansPonctuation: boolean; sansHesitations: boolean };
  inclinaison?: number; // degrés, pour les styles dynamiques
};

const base = {
  graisse: 800,
  majuscules: false,
  contour: 0,
  decoupe: { maxMots: 3, maxCaracteres: 18, parPhrase: true },
  y: 0.69,
  largeur: 0.84,
  animationGroupe: "fondu" as AnimationGroupe,
  sortie: "aucune" as const,
  ecriture: { sansPonctuation: false, sansHesitations: true },
};

export const STYLES_SOUS_TITRES: StyleSousTitres[] = [
  // ---------------------------------------------------------------- réseaux
  {
    ...base, id: "hormozi", nom: "Punch jaune", categorie: "Réseaux",
    description: "Majuscules massives, contour noir, le mot dit passe en jaune et grossit.",
    police: "Montserrat", graisse: 900, taille: 92, majuscules: true, contour: 9,
    couleurs: { texte: "#ffffff", avenir: "#ffffff", actif: "#ffe600", motCle: "#ffe600", contour: "#000000" },
    ombre: "0 8px 0 rgba(0,0,0,0.35)", decoupe: { maxMots: 3, maxCaracteres: 20, parPhrase: true },
    animationMot: "pop", animationGroupe: "zoom", actif: "echelle", ecriture: { sansPonctuation: true, sansHesitations: true },
  },
  {
    ...base, id: "vert-punch", nom: "Punch vert", categorie: "Réseaux",
    description: "Anton condensé, mot actif vert fluo, très lisible sur fond chargé.",
    police: "Anton", graisse: 400, taille: 104, majuscules: true, contour: 10, interlettrage: "0.01em",
    couleurs: { texte: "#ffffff", avenir: "#ffffff", actif: "#3dff5b", motCle: "#3dff5b", contour: "#000000" },
    decoupe: { maxMots: 2, maxCaracteres: 14, parPhrase: true },
    animationMot: "zoom", animationGroupe: "aucune", actif: "couleur", ecriture: { sansPonctuation: true, sansHesitations: true },
  },
  {
    ...base, id: "pastille", nom: "Pastille", categorie: "Réseaux",
    description: "Le mot dit est posé sur une pastille de couleur, façon TikTok.",
    police: "Poppins", graisse: 800, taille: 76,
    couleurs: { texte: "#ffffff", avenir: "#ffffff", actif: "#ffffff", motCle: "#ffd23f", contour: "#000000", fondActif: "#ff2d55" },
    contour: 0, ombre: "0 4px 14px rgba(0,0,0,0.45)", animationMot: "pop", actif: "pastille",
  },
  {
    ...base, id: "un-mot", nom: "Un mot à la fois", categorie: "Réseaux",
    description: "Un seul mot énorme au centre, rythme rapide.",
    police: "Archivo Black", graisse: 400, taille: 128, majuscules: true, contour: 10,
    couleurs: { texte: "#ffffff", avenir: "#ffffff", actif: "#ffffff", motCle: "#ff3b30", contour: "#000000" },
    decoupe: { maxMots: 1, maxCaracteres: 99, parPhrase: false }, y: 0.5,
    animationMot: "pop", animationGroupe: "aucune", actif: "aucun", ecriture: { sansPonctuation: true, sansHesitations: true },
  },
  {
    ...base, id: "karaoke", nom: "Karaoké", categorie: "Réseaux",
    description: "La couleur remplit chaque mot de gauche à droite pendant qu'il est dit.",
    police: "Montserrat", graisse: 900, taille: 84, majuscules: true, contour: 8,
    couleurs: { texte: "#ffd23f", avenir: "#ffffff", actif: "#ffd23f", motCle: "#ff6b35", contour: "#000000" },
    animationMot: "aucune", actif: "karaoke",
  },
  // ---------------------------------------------------------------- animés
  {
    ...base, id: "hype", nom: "Hype BD", categorie: "Animés",
    description: "Police façon bande dessinée, gris puis blanc, le mot dit en jaune avec un zoom.",
    police: "Bangers", graisse: 400, taille: 96, interlettrage: "0.02em", contour: 7,
    couleurs: { texte: "#ffffff", avenir: "#dddddd", actif: "#ffff00", motCle: "#ffff00", contour: "#000000" },
    ombre: "4px 4px 0 rgba(0,0,0,0.5)", decoupe: { maxMots: 4, maxCaracteres: 15, parPhrase: true },
    animationMot: "zoom", actif: "couleur", ecriture: { sansPonctuation: true, sansHesitations: true }, inclinaison: -3,
  },
  {
    ...base, id: "explosif", nom: "Explosif", categorie: "Animés",
    description: "Jaune vif, chaque mot explose en arrivant, le groupe glisse.",
    police: "Montserrat", graisse: 900, taille: 96, majuscules: true, contour: 8,
    couleurs: { texte: "#ffffff", avenir: "#ccaa00", actif: "#ffdd00", motCle: "#ffdd00", contour: "#000000" },
    decoupe: { maxMots: 4, maxCaracteres: 25, parPhrase: false }, y: 0.5,
    animationMot: "zoom", animationGroupe: "glisse", sortie: "glisse", actif: "echelle",
  },
  {
    ...base, id: "rebond", nom: "Rebond", categorie: "Animés",
    description: "Chaque mot tombe et rebondit à sa place.",
    police: "Poppins", graisse: 800, taille: 80, contour: 6,
    couleurs: { texte: "#ffffff", avenir: "rgba(255,255,255,0)", actif: "#7cf8ff", motCle: "#7cf8ff", contour: "#0b0b0b" },
    animationMot: "rebond", actif: "couleur",
  },
  {
    ...base, id: "vague", nom: "Vague", categorie: "Animés",
    description: "Les mots ondulent doucement, le mot dit se soulève.",
    police: "Poppins", graisse: 800, taille: 78, contour: 6,
    couleurs: { texte: "#ffffff", avenir: "#ffffff", actif: "#ffb3f0", motCle: "#ffb3f0", contour: "#1a0b2e" },
    animationMot: "vague", actif: "couleur",
  },
  {
    ...base, id: "machine", nom: "Machine à écrire", categorie: "Animés",
    description: "Les lettres s'impriment au rythme de la voix.",
    police: "JetBrains Mono", graisse: 700, taille: 66, contour: 0,
    couleurs: { texte: "#f5f5f5", avenir: "rgba(0,0,0,0)", actif: "#f5f5f5", motCle: "#7ee787", fondGroupe: "rgba(10,10,10,0.78)" },
    decoupe: { maxMots: 5, maxCaracteres: 28, parPhrase: true }, animationMot: "machine", animationGroupe: "aucune", actif: "aucun",
  },
  {
    ...base, id: "flou", nom: "Mise au point", categorie: "Animés",
    description: "Chaque mot sort du flou au moment où il est dit.",
    police: "Inter", graisse: 800, taille: 80, contour: 0, ombre: "0 4px 24px rgba(0,0,0,0.55)",
    couleurs: { texte: "#ffffff", avenir: "rgba(255,255,255,0.25)", actif: "#ffffff", motCle: "#ffd23f" },
    animationMot: "flou", actif: "aucun",
  },
  {
    ...base, id: "arc-en-ciel", nom: "Arc-en-ciel", categorie: "Animés",
    description: "Le mot dit change de couleur en continu, pour du contenu fun.",
    police: "Bangers", graisse: 400, taille: 96, contour: 7, interlettrage: "0.02em",
    couleurs: { texte: "#ffffff", avenir: "#ffffff", actif: "#ff4d4d", motCle: "#ffd23f", contour: "#000000" },
    animationMot: "pop", actif: "arc-en-ciel",
  },
  // ---------------------------------------------------------------- encadrés
  {
    ...base, id: "surligneur", nom: "Surligneur", categorie: "Encadrés",
    description: "Un coup de surligneur passe sous le mot dit.",
    police: "Poppins", graisse: 800, taille: 76, contour: 0,
    couleurs: { texte: "#111111", avenir: "#111111", actif: "#111111", motCle: "#111111", fondActif: "#ffe14d", fondGroupe: "rgba(255,255,255,0.94)" },
    animationMot: "aucune", actif: "surligneur",
  },
  {
    ...base, id: "mot-focus", nom: "Mot en boîte", categorie: "Encadrés",
    description: "Majuscules, le mot dit est encadré d'orange (word-focus).",
    police: "Montserrat", graisse: 900, taille: 76, majuscules: true, contour: 0,
    couleurs: { texte: "#ffffff", avenir: "#ffffff", actif: "#ffffff", motCle: "#ffffff", fondActif: "#f76f00" },
    ombre: "0 3px 10px rgba(0,0,0,0.6)", decoupe: { maxMots: 4, maxCaracteres: 20, parPhrase: true }, y: 0.5,
    animationMot: "aucune", animationGroupe: "aucune", actif: "pastille", ecriture: { sansPonctuation: true, sansHesitations: true },
  },
  {
    ...base, id: "ligne-focus", nom: "Bandeau", categorie: "Encadrés",
    description: "Toute la ligne sur un bandeau bleu, majuscules (line-focus).",
    police: "Montserrat", graisse: 900, taille: 70, majuscules: true, contour: 0,
    couleurs: { texte: "#ffffff", avenir: "rgba(255,255,255,0.55)", actif: "#ffffff", motCle: "#ffe600", fondGroupe: "#2047ff" },
    decoupe: { maxMots: 4, maxCaracteres: 18, parPhrase: true }, y: 0.5,
    animationMot: "aucune", animationGroupe: "zoom", actif: "aucun", ecriture: { sansPonctuation: true, sansHesitations: true },
  },
  {
    ...base, id: "retro-jeu", nom: "Rétro jeu vidéo", categorie: "Thème",
    description: "Police pixel dans une boîte de dialogue, texte tapé lettre par lettre.",
    police: "Press Start 2P", graisse: 400, taille: 40, hauteurLigne: 1.6, contour: 0,
    couleurs: { texte: "#ffffff", avenir: "rgba(0,0,0,0)", actif: "#ffff88", motCle: "#ffff88", fondGroupe: "rgba(30,30,100,0.9)" },
    decoupe: { maxMots: 7, maxCaracteres: 40, parPhrase: true }, y: 0.78, largeur: 0.9,
    animationMot: "machine", animationGroupe: "glisse", sortie: "glisse", actif: "couleur",
  },
  {
    ...base, id: "code", nom: "Éditeur de code", categorie: "Thème",
    description: "Texte monospace dans une fenêtre d'éditeur, couleurs de syntaxe.",
    police: "JetBrains Mono", graisse: 700, taille: 48, contour: 0,
    couleurs: { texte: "#d4d4d4", avenir: "#808080", actif: "#569cd6", motCle: "#ce9178", fondGroupe: "#1e1e1e" },
    decoupe: { maxMots: 6, maxCaracteres: 40, parPhrase: true }, y: 0.8, largeur: 0.9,
    animationMot: "aucune", actif: "couleur",
  },
  {
    ...base, id: "neon", nom: "Néon", categorie: "Thème",
    description: "Lettres lumineuses, le mot dit s'allume.",
    police: "Bebas Neue", graisse: 400, taille: 110, interlettrage: "0.04em", contour: 0,
    couleurs: { texte: "#ffd6fb", avenir: "rgba(255,214,251,0.35)", actif: "#ffffff", motCle: "#7df9ff" },
    animationMot: "scintille", actif: "lueur", ecriture: { sansPonctuation: true, sansHesitations: true },
  },
  {
    ...base, id: "marqueur", nom: "Feutre", categorie: "Thème",
    description: "Écriture au feutre, comme une annotation à la main.",
    police: "Permanent Marker", graisse: 400, taille: 84, contour: 0, ombre: "0 4px 0 rgba(0,0,0,0.35)",
    couleurs: { texte: "#ffffff", avenir: "rgba(255,255,255,0)", actif: "#ffef5a", motCle: "#ff5a5a" },
    animationMot: "apparition", actif: "couleur", inclinaison: -2,
  },
  // ---------------------------------------------------------------- sobres
  {
    ...base, id: "classique", nom: "Classique", categorie: "Sobres",
    description: "Sous-titres de film : blanc, ombre douce, deux lignes, aucune animation.",
    police: "Inter", graisse: 600, taille: 54, contour: 0, ombre: "0 2px 6px rgba(0,0,0,0.9)",
    couleurs: { texte: "#ffffff", avenir: "#ffffff", actif: "#ffffff", motCle: "#ffffff" },
    decoupe: { maxMots: 12, maxCaracteres: 42, parPhrase: true }, y: 0.82, largeur: 0.9,
    animationMot: "aucune", animationGroupe: "aucune", actif: "aucun",
  },
  {
    ...base, id: "minimaliste", nom: "Minimaliste", categorie: "Sobres",
    description: "Petit texte dans une boîte sombre translucide, fondu discret.",
    police: "Inter", graisse: 600, taille: 46, contour: 0,
    couleurs: { texte: "#ffffff", avenir: "rgba(255,255,255,0.7)", actif: "#ffffff", motCle: "#ffffff", fondGroupe: "rgba(0,0,0,0.6)" },
    decoupe: { maxMots: 8, maxCaracteres: 40, parPhrase: false }, y: 0.84, largeur: 0.88,
    animationMot: "aucune", sortie: "fondu", actif: "aucun",
  },
  {
    ...base, id: "editorial", nom: "Éditorial", categorie: "Sobres",
    description: "Serif élégant, idéal pour le premium, la mode, l'hôtellerie.",
    police: "DM Serif Display", graisse: 400, taille: 80, contour: 0, ombre: "0 2px 18px rgba(0,0,0,0.45)",
    couleurs: { texte: "#ffffff", avenir: "rgba(255,255,255,0.45)", actif: "#f4d9a6", motCle: "#f4d9a6" },
    decoupe: { maxMots: 5, maxCaracteres: 26, parPhrase: true }, animationMot: "flou", actif: "couleur",
  },
  {
    ...base, id: "projecteur", nom: "Projecteur", categorie: "Sobres",
    description: "Tous les mots sont visibles, seul le mot dit est éclairé.",
    police: "Inter", graisse: 800, taille: 74, contour: 0, ombre: "0 4px 18px rgba(0,0,0,0.5)",
    couleurs: { texte: "#ffffff", avenir: "#ffffff", actif: "#ffffff", motCle: "#ffd23f" },
    decoupe: { maxMots: 6, maxCaracteres: 30, parPhrase: true }, animationMot: "aucune", actif: "projecteur",
  },
];

export const trouverStyle = (id: string | undefined) => STYLES_SOUS_TITRES.find((s) => s.id === id) ?? STYLES_SOUS_TITRES[0];

// Hésitations retirées quand le style le demande (comparées en minuscules, sans ponctuation)
export const HESITATIONS = new Set(["euh", "euhh", "heu", "hum", "hmm", "mmh", "bah", "uh", "um", "uhm"]);
