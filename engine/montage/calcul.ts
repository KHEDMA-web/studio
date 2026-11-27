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

/** Cadrage d'un plan à l'instant tLocal : images clés s'il y en a, sinon zoom de début à fin. */
export const cadrageA = (clip: Clip, tLocal: number): { zoom: number; x: number; y: number } => {
  const c = clip.cadrage ?? {};
  const cles = clip.cles?.length ? [...clip.cles].sort((a, b) => a.t - b.t) : null;
  if (!cles) {
    const z0 = c.zoomDebut ?? 1;
    const z1 = c.zoomFin ?? z0;
    return { zoom: z0 + (z1 - z0) * adoucir(tLocal / Math.max(0.001, clip.duree)), x: c.x ?? 0, y: c.y ?? 0 };
  }
  const val = (k: (typeof cles)[number]) => ({ zoom: k.zoom ?? 1, x: k.x ?? 0, y: k.y ?? 0 });
  if (tLocal <= cles[0].t) return val(cles[0]);
  const dernier = cles[cles.length - 1];
  if (tLocal >= dernier.t) return val(dernier);
  let i = 0;
  while (i < cles.length - 2 && tLocal > cles[i + 1].t) i++;
  const a = val(cles[i]);
  const b = val(cles[i + 1]);
  const u = adoucir((tLocal - cles[i].t) / Math.max(0.001, cles[i + 1].t - cles[i].t));
  return { zoom: a.zoom + (b.zoom - a.zoom) * u, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
};

/** Multiplicateur de volume d'une piste son à l'instant t (images clés de niveau, interpolées en ligne droite). */
export const niveauA = (niveaux: { t: number; v: number }[] | undefined, t: number) => {
  if (!niveaux?.length) return 1;
  const n = [...niveaux].sort((a, b) => a.t - b.t);
  if (t <= n[0].t) return n[0].v;
  if (t >= n[n.length - 1].t) return n[n.length - 1].v;
  let i = 0;
  while (i < n.length - 2 && t > n[i + 1].t) i++;
  return n[i].v + ((n[i + 1].v - n[i].v) * (t - n[i].t)) / Math.max(0.001, n[i + 1].t - n[i].t);
};

/** Fichier à lire pour une source : sa version légère pendant l'aperçu si elle existe, l'original au rendu final. */
export const fichierLecture = (source: string, proxies: Record<string, string> | undefined, rendu: boolean) =>
  !rendu && proxies?.[source] ? proxies[source] : source;

/** Courbe douce pour les mouvements de cadrage. */
export const adoucir = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
