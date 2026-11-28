import { describe, expect, it } from "vitest";
import { cadrageA, niveauA, placerClips, dureeProjet } from "../engine/montage/calcul";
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

describe("images clés", () => {
  it("le cadrage suit les images clés, en douceur entre deux", () => {
    const c = { id: "a", source: "a.mp4", type: "video" as const, duree: 4, cles: [{ t: 0, zoom: 1 }, { t: 2, zoom: 1.5, x: 0.4 }] };
    expect(cadrageA(c, 0).zoom).toBe(1);
    expect(cadrageA(c, 1).zoom).toBeCloseTo(1.25, 3);
    expect(cadrageA(c, 3)).toEqual({ zoom: 1.5, x: 0.4, y: 0 });
  });
  it("couper un plan garde ses images clés de chaque côté, recalées", () => {
    const p = projet();
    p.clips[0].cles = [{ t: 0, zoom: 1 }, { t: 8, zoom: 2 }];
    const r = couperAuCurseur(p, 4)!;
    expect(r.projet.clips[0].cles!.map((k) => k.t)).toEqual([0, 4]);
    expect(r.projet.clips[1].cles!.map((k) => k.t)).toEqual([0, 4]);
    expect(r.projet.clips[1].cles![0].zoom).toBeCloseTo(cadrageA(p.clips[0], 4).zoom, 3);
  });
  it("le niveau du son s'interpole entre les points", () => {
    const n = [{ t: 2, v: 1 }, { t: 4, v: 0.2 }];
    expect([niveauA(n, 0), niveauA(n, 3), niveauA(n, 9), niveauA(undefined, 3)]).toEqual([1, 0.6, 0.2, 1]);
  });
});

describe("insertion depuis la visionneuse", () => {
  it("insère au curseur en coupant le plan, les suivants se décalent", async () => {
    const { insererAuCurseur } = await import("../app/montage/operations");
    const r = insererAuCurseur(projet(), 4, { id: "neuf", source: "medias/c.mp4", type: "video", duree: 2, entree: 10 });
    expect(r.index).toBe(1);
    expect(r.projet.clips.map((c) => [c.id === "neuf" ? "neuf" : c.source, c.duree])).toEqual([["medias/a.mp4", 4], ["neuf", 2], ["medias/a.mp4", 6], ["medias/b.jpg", 3]]);
  });
  it("au-delà du dernier plan, ajoute à la fin", async () => {
    const { insererAuCurseur } = await import("../app/montage/operations");
    expect(insererAuCurseur(projet(), 30, { id: "neuf", source: "x.jpg", type: "image", duree: 1 }).index).toBe(2);
  });
});

describe("sélection multiple", () => {
  it("supprime plusieurs éléments d'un coup", async () => {
    const { supprimerGroupe } = await import("../app/montage/operations");
    const p: ProjetMontage = { ...projet(), titres: [{ id: "t1", debut: 0, fin: 1, texte: "a" }, { id: "t2", debut: 2, fin: 3, texte: "b" }] };
    const q = supprimerGroupe(p, [{ type: "clip", index: 0 }, { type: "titre", index: 1 }]);
    expect(q.clips.map((c) => c.id)).toEqual(["plan-2"]);
    expect(q.titres!.map((t) => t.id)).toEqual(["t1"]);
  });
  it("copie puis colle au curseur avec de nouveaux identifiants et les mêmes écarts", async () => {
    const { copierGroupe, collerGroupe } = await import("../app/montage/operations");
    const p: ProjetMontage = { ...projet(), titres: [{ id: "t1", debut: 2, fin: 3, texte: "a" }], bruitages: [{ id: "b1", t: 2.5, son: "clic", volume: 1 }] };
    const pp = copierGroupe(p, [{ type: "clip", index: 1 }, { type: "titre", index: 0 }, { type: "bruitage", index: 0 }])!;
    const q = collerGroupe(p, pp, 13);
    expect(q.clips).toHaveLength(3);
    expect(new Set(q.clips.map((c) => c.id)).size).toBe(3);
    expect(q.titres![1]).toMatchObject({ debut: 13, fin: 14 });
    expect(q.bruitages![1].t).toBe(13.5);
  });
});

describe("charte", () => {
  it("habille sous-titres, titres et look sans toucher aux plans", async () => {
    const { appliquerCharte } = await import("../app/montage/operations");
    const { CHARTES } = await import("../engine/publications/chartes");
    const neon = CHARTES.find((c) => c.id === "nuit-neon")!;
    const p = { ...projet(), sousTitres: { mots: [], style: "hormozi" }, titres: [{ id: "t", debut: 0, fin: 1, texte: "A" }] } as ProjetMontage;
    const r = appliquerCharte(p, neon);
    expect(r.charte).toBe("nuit-neon");
    expect(r.sousTitres?.style).toBe(neon.sousTitres);
    expect(r.titres?.[0].police).toBe(neon.polices.titre.famille);
    expect(r.titres?.[0].accent).toBe(neon.couleurs.accent);
    expect(r.etalonnage?.look).toBe(neon.photo.look);
    expect(r.clips).toEqual(p.clips);
  });
});

describe("outils de raccord", () => {
  const base = (): ProjetMontage => ({
    id: "r",
    nom: "R",
    mode: "montage",
    format: { largeur: 1080, hauteur: 1920, fps: 30 },
    clips: [
      { id: "a", source: "medias/a.mp4", type: "video", duree: 4, entree: 1 },
      { id: "b", source: "medias/b.mp4", type: "video", duree: 3, entree: 2 },
      { id: "c", source: "medias/c.mp4", type: "video", duree: 5, entree: 0 },
    ],
  });
  const durees = (s: string) => ({ "medias/a.mp4": 6, "medias/b.mp4": 10, "medias/c.mp4": 8 })[s];

  it("roll déplace la coupe sans changer la durée du film", async () => {
    const { roller } = await import("../app/montage/operations");
    const r = roller(base(), 0, 0.5, durees);
    expect(r.clips[0].duree).toBe(4.5);
    expect(r.clips[1].duree).toBe(2.5);
    expect(r.clips[1].entree).toBe(2.5);
    expect(dureeProjet(r)).toBe(dureeProjet(base()));
  });
  it("roll s'arrête à la fin du fichier du premier plan", async () => {
    const { roller } = await import("../app/montage/operations");
    // a : entrée 1 s, fichier de 6 s → 5 s au plus
    expect(roller(base(), 0, 3, durees).clips[0].duree).toBe(5);
    // b ne peut pas reculer avant le début de son fichier (entrée 2 s)
    expect(roller(base(), 0, -3, durees).clips[1].entree).toBe(0);
  });
  it("slip change le passage, pas la place", async () => {
    const { glisserContenu } = await import("../app/montage/operations");
    const r = glisserContenu(base(), 1, 3, durees);
    expect(r.clips[1].entree).toBe(5);
    expect(r.clips[1].duree).toBe(3);
    expect(glisserContenu(base(), 1, 99, durees).clips[1].entree).toBe(7); // 10 - 3
    expect(glisserContenu(base(), 1, -99, durees).clips[1].entree).toBe(0);
  });
  it("slide déplace un plan entre ses voisins", async () => {
    const { glisserPlan } = await import("../app/montage/operations");
    const r = glisserPlan(base(), 1, 1, durees);
    expect(r.clips[0].duree).toBe(5);
    expect(r.clips[1]).toEqual(base().clips[1]);
    expect(r.clips[2].duree).toBe(4);
    expect(r.clips[2].entree).toBe(1);
    expect(dureeProjet(r)).toBe(dureeProjet(base()));
  });
  it("étirer garde le passage et change la vitesse", async () => {
    const { etirerPlan } = await import("../app/montage/operations");
    const r = etirerPlan(base(), 0, 8);
    expect(r.clips[0].vitesse).toBe(0.5);
    expect(r.clips[0].duree).toBe(8);
  });
  it("écraser remplace sans décaler la suite", async () => {
    const { ecraserAuCurseur } = await import("../app/montage/operations");
    const r = ecraserAuCurseur(base(), 3, { id: "n", source: "medias/n.mp4", type: "video", duree: 2, entree: 0 });
    expect(dureeProjet(r.projet)).toBe(dureeProjet(base()));
    const places = placerClips(r.projet.clips);
    expect(places[r.index].id).toBe("n");
    expect(places[r.index].debut).toBe(3);
  });
  it("les courbes de vitesse partent de 0 et arrivent à 1", async () => {
    const { COURBES } = await import("../engine/montage/calcul");
    for (const c of Object.values(COURBES)) {
      expect(c.f(0)).toBeCloseTo(0);
      expect(c.f(1)).toBeCloseTo(1);
    }
    expect(COURBES.depart.f(0.5)).toBeLessThan(0.5);
    expect(COURBES.arrivee.f(0.5)).toBeGreaterThan(0.5);
    expect(COURBES.palier.f(0.99)).toBe(0);
  });
});
