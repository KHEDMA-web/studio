// Le nom lisible d'une étape d'annulation, à partir de la clé passée à `modifier` (« bord-plan-3-17… » → « Rognage d'un plan »).

const NOMS: [RegExp, string][] = [
  [/^roll/, "Raccord déplacé (roll)"],
  [/^slip/, "Passage du rush changé (slip)"],
  [/^slide/, "Plan glissé (slide)"],
  [/^etirer/, "Vitesse étirée"],
  [/^bord/, "Plan raccourci ou allongé"],
  [/^deplacer|^ordre/, "Plan déplacé"],
  [/^suppr-groupe/, "Plusieurs éléments supprimés"],
  [/^suppr|^supprimer/, "Élément supprimé"],
  [/^dup/, "Plan dupliqué"],
  [/^coller/, "Collage"],
  [/^couper|^coupe/, "Coupe"],
  [/^rogner/, "Rognage au curseur"],
  [/^visio-ecraser/, "Passage écrasé au curseur"],
  [/^visio-curseur/, "Passage inséré au curseur"],
  [/^visio-fin/, "Passage ajouté à la fin"],
  [/^visio-broll|^broll/, "B-roll"],
  [/^visio-plan/, "Passage du plan changé"],
  [/^visio/, "Visionneuse"],
  [/^titre-ajout/, "Titre ajouté"],
  [/^titre/, "Titre modifié"],
  [/^charte/, "Charte appliquée"],
  [/^look|^intensite|^grain|^vignette|^halo|^reset|^grade|^couleur|^roue|^courbe/, "Étalonnage"],
  [/^repere/, "Repère"],
  [/^cles?-|^cle$/, "Image clé"],
  [/^figer/, "Arrêt sur image"],
  [/^inverser/, "Lecture à l'envers"],
  [/^nettoyer/, "Voix nettoyée"],
  [/^secours/, "Modifications retrouvées"],
  [/^transition|^tr-/, "Transition"],
  [/^mot|^st-|^sous/, "Sous-titres"],
  [/^voix|^musique|^niveau/, "Son"],
  [/^bruitage/, "Bruitage"],
  [/^source/, "Fichier du plan changé"],
  [/^volume|^sonAvant|^sonApres/, "Son du plan"],
  [/^duree|^entree|^vitesse/, "Durée ou vitesse du plan"],
  [/^zoom|^cadrage|^x$|^y$/, "Cadrage"],
  [/^format|^fps|^nom/, "Projet"],
];

export const nomEtape = (cle: string) => {
  for (const [re, nom] of NOMS) if (re.test(cle)) return nom;
  const mot = cle.split("-")[0];
  return mot ? `Réglage « ${mot} »` : "Modification";
};
