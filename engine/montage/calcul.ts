import type { Clip, ProjetMontage } from "../schema";

// Place les clips sur la timeline : chaque clip commence là où le précédent finit,
// moins la durée de la transition qui les relie (les deux se chevauchent pendant la transition).

export type ClipPlace = Clip & {
  index: number;
  debut: number; // secondes sur la timeline
  fin: number;
  transitionEntree: { type: string; duree: number; params?: Record<string, unknown> } | null;
};

export const COUPE = "Coupe";

export const placerClips = (clips: Clip[]): ClipPlace[] => {
  const res: ClipPlace[] = [];
  let t = 0;
  clips.forEach((c, i) => {
    const prec = i > 0 ? clips[i - 1] : null;
    const tr = prec?.transition && prec.transition.type !== COUPE && prec.transition.duree > 0 ? prec.transition : null;
    const recouvrement = tr ? Math.min(tr.duree, prec!.duree, c.duree) : 0;
    const debut = Math.max(0, t - recouvrement);
    res.push({ ...c, index: i, debut, fin: debut + c.duree, transitionEntree: tr ? { ...tr, duree: recouvrement } : null });
    t = debut + c.duree;
  });
  return res;
};

export const dureeProjet = (p: ProjetMontage) => {
  const places = placerClips(p.clips);
  const finClips = places.length ? places[places.length - 1].fin : 0;
  const finVoix = p.voix ? (p.voix.debut ?? 0) : 0;
  // un projet de motion design n'a aucun plan : ce sont les titres qui donnent la durée
  const finTitres = (p.titres ?? []).reduce((m, t) => Math.max(m, t.fin), 0);
  const finIncrustations = (p.incrustations ?? []).reduce((m, x) => Math.max(m, x.debut + x.duree), 0);
  return Math.max(finClips, finVoix, finTitres, finIncrustations, 0.5);
};

/** Ce que la piste doit montrer à l'instant t : un clip, ou deux pendant une transition. */
export const etatPiste = (places: ClipPlace[], t: number) => {
  for (let i = places.length - 1; i >= 0; i--) {
    const c = places[i];
    if (t >= c.debut && t < c.fin) {
      const prec = i > 0 ? places[i - 1] : null;
      if (c.transitionEntree && prec && t < prec.fin) {
        const progres = (t - c.debut) / c.transitionEntree.duree;
        return { a: prec, b: c, progres: Math.min(1, Math.max(0, progres)), transition: c.transitionEntree };
      }
      return { a: c, b: null, progres: 0, transition: null };
    }
  }
  const dernier = places[places.length - 1];
  return dernier ? { a: dernier, b: null, progres: 0, transition: null } : null;
};

/** Courbe douce pour les mouvements de cadrage. */
export const adoucir = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
