import { describe, expect, it } from "vitest";
import { placerClips, dureeProjet } from "../engine/montage/calcul";
import type { ProjetMontage } from "../engine/schema";
import { alignerTexte, appliquerTexte, couperAuCurseur, couperPlages, motsDesPlans, plagesEffacees, remplacerParSegments, rognerAuCurseur, suivreVoix } from "../app/montage/operations";

// Les opérations de montage sont pures : un projet entre, un projet sort. On les vérifie sur un petit montage.

const projet = (): ProjetMontage => ({
  id: "test",
  nom: "Test",
  mode: "montage",
  format: { largeur: 1080, hauteur: 1920, fps: 30 },
  clips: [
    { id: "plan-1", source: "medias/a.mp4", type: "video", duree: 10, entree: 2 },
    { id: "plan-2", source: "medias/b.jpg", type: "image", duree: 3 },
  ],
});

describe("placement des plans", () => {
  it("enchaîne les plans, et une transition les fait se chevaucher", () => {
    const p = projet();
    expect(placerClips(p.clips).map((c) => [c.debut, c.fin])).toEqual([[0, 10], [10, 13]]);
    p.clips[0].transition = { type: "CrossWarp", duree: 0.5 };
    expect(placerClips(p.clips).map((c) => [c.debut, c.fin])).toEqual([[0, 10], [9.5, 12.5]]);
    expect(dureeProjet(p)).toBe(12.5);
  });
});

describe("couper et rogner", () => {
  it("coupe un plan vidéo en deux au curseur, le second reprend au bon endroit du fichier", () => {
    const r = couperAuCurseur(projet(), 4)!;
    expect(r.projet.clips.map((c) => [c.duree, c.entree])).toEqual([[4, 2], [6, 6], [3, undefined]]);
    expect(new Set(r.projet.clips.map((c) => c.id)).size).toBe(3);
  });

  it("ne coupe pas hors d'un plan", () => {
    expect(couperAuCurseur(projet(), 20)).toBeNull();
  });

  it("Q retire le début du plan jusqu'au curseur, W retire la fin", () => {
    const q = rognerAuCurseur(projet(), 4, "debut")!;
    expect([q.projet.clips[0].duree, q.projet.clips[0].entree, q.aller]).toEqual([6, 6, 0]);
    const w = rognerAuCurseur(projet(), 4, "fin")!;
    expect([w.projet.clips[0].duree, w.projet.clips[0].entree]).toEqual([4, 2]);
  });

  it("remplace un plan par les segments trouvés (silences coupés), dans sa plage du fichier", () => {
    const p = remplacerParSegments(projet(), 0, [{ debut: 0, fin: 3 }, { debut: 5, fin: 8 }, { debut: 11, fin: 20 }]);
    // plage du plan dans le fichier : 2 → 12
    expect(p.clips.slice(0, 3).map((c) => [c.entree, c.duree])).toEqual([[2, 1], [5, 3], [11, 1]]);
  });
});

describe("sous-titres", () => {
  it("suivent la voix quand on la décale ou qu'on coupe son début", () => {
    const p: ProjetMontage = { ...projet(), voix: { fichier: "medias/voix.wav", debut: 0 }, sousTitres: { style: "hormozi", source: "voix", mots: [{ texte: "a", debut: 1, fin: 1.5 }, { texte: "b", debut: 3, fin: 3.5 }] } };
    const decale = suivreVoix(p, { ...p, voix: { ...p.voix!, debut: 2 } });
    expect(decale.sousTitres!.mots.map((m) => m.debut)).toEqual([3, 5]);
    const coupe = suivreVoix(p, { ...p, voix: { ...p.voix!, entree: 2 } });
    // 2 s coupées au début du fichier : « a » disparaît, « b » avance de 2 s
    expect(coupe.sousTitres!.mots.map((m) => [m.texte, m.debut])).toEqual([["b", 1]]);
  });

  it("les mots transcrits dans un rush se placent sur chaque plan qui l'utilise", () => {
    const mots = motsDesPlans(projet(), { "medias/a.mp4": [{ texte: "avant", debut: 1, fin: 1.5 }, { texte: "dedans", debut: 4, fin: 4.5 }] });
    // plan 1 : fichier 2 → 12 placé à 0 → « dedans » (4 s dans le fichier) arrive à 2 s
    expect(mots).toEqual([{ texte: "dedans", debut: 2, fin: 2.5 }]);
  });

  it("le texte corrigé garde les minutages, retire les mots effacés, place les mots ajoutés", () => {
    const mots = [
      { texte: "Bonjour", debut: 0, fin: 0.4 },
      { texte: "euh", debut: 0.4, fin: 0.6 },
      { texte: "bienvenu", debut: 0.6, fin: 1 },
      { texte: "ici", debut: 2, fin: 2.3 },
    ];
    const r = appliquerTexte(mots, "Bonjour *bienvenue* ! tout ici");
    expect(r.map((m) => m.texte)).toEqual(["Bonjour", "*bienvenue*!", "tout", "ici"]);
    expect(r[1]).toMatchObject({ debut: 0.6, fin: 1 });
    expect(r[2].debut).toBeGreaterThanOrEqual(1);
    expect(r[2].fin).toBeLessThanOrEqual(2);
  });
});

describe("montage par le texte", () => {
  const mots = [
    { texte: "Bonjour", debut: 0.5, fin: 0.9 },
    { texte: "euh", debut: 1.2, fin: 1.5 },
    { texte: "voilà", debut: 1.6, fin: 2 },
    { texte: "le", debut: 4, fin: 4.2 },
    { texte: "produit", debut: 4.2, fin: 4.8 },
  ];

  it("repère les mots effacés et le passage à couper (avec la pause qui suit)", () => {
    const r = alignerTexte(mots, "Bonjour le produit");
    expect(r.effaces).toEqual([1, 2]);
    expect(plagesEffacees(mots, r.effaces)).toEqual([[1.18, 2.35]]);
  });

  it("coupe le passage dans le plan et recule tout ce qui suit", () => {
    const p: ProjetMontage = { ...projet(), sousTitres: { style: "hormozi", source: "plans", mots }, titres: [{ id: "t1", debut: 5, fin: 6, texte: "x" }] };
    const q = couperPlages(p, [[1.18, 2.35]]);
    const duree = placerClips(q.clips).reduce((m, c) => Math.max(m, c.fin), 0);
    expect(duree).toBeCloseTo(13 - 1.17, 2);
    // le second morceau reprend au bon endroit du fichier : 2 s d'entrée + 2,35 s
    expect(q.clips[1].entree).toBeCloseTo(4.35, 2);
    expect(q.sousTitres!.mots.map((m) => m.texte)).toEqual(["Bonjour", "le", "produit"]);
    expect(q.sousTitres!.mots[1].debut).toBeCloseTo(4 - 1.17, 2);
    expect(q.titres![0].debut).toBeCloseTo(5 - 1.17, 2);
  });
});
