import { describe, expect, it } from "vitest";
import { cuireGrade, fonctionCourbe, gradeNeutre, transformation } from "../engine/etalonnage/grade";
import { rapideTexteM } from "../lib/elements-montage";
import { remplacementSimple } from "../app/composants/ChatStudio";
import type { ProjetMontage } from "../engine/schema";

const proche = (a: number[], b: number[], e = 0.01) => a.every((x, i) => Math.abs(x - b[i]) < e);

describe("étalonnage", () => {
  it("un étalonnage vide ne touche rien", () => {
    expect(gradeNeutre({})).toBe(true);
    expect(gradeNeutre({ lift: { x: 0, y: 0, l: 0 } })).toBe(true);
    expect(proche(transformation({})(0.2, 0.5, 0.8), [0.2, 0.5, 0.8])).toBe(true);
  });

  it("relever les ombres éclaircit le noir sans toucher au blanc", () => {
    const f = transformation({ lift: { x: 0, y: 0, l: 0.4 } });
    expect(f(0, 0, 0)[0]).toBeGreaterThan(0.05);
    expect(proche(f(1, 1, 1), [1, 1, 1])).toBe(true);
  });

  it("une roue tirée vers le bleu rend le gris plus bleu", () => {
    const [r, , b] = transformation({ gain: { x: Math.cos((240 * Math.PI) / 180), y: Math.sin((240 * Math.PI) / 180), l: 0 } })(0.7, 0.7, 0.7);
    expect(b).toBeGreaterThan(r);
  });

  it("la courbe passe par ses points et reste monotone", () => {
    const f = fonctionCourbe([[0, 0], [0.25, 0.15], [0.75, 0.85], [1, 1]])!;
    expect(f(0.25)).toBeCloseTo(0.15, 3);
    let prec = -1;
    for (let x = 0; x <= 1; x += 0.01) {
      expect(f(x)).toBeGreaterThanOrEqual(prec - 1e-9);
      prec = f(x);
    }
  });

  it("désaturer les oranges ne touche ni le bleu ni le gris", () => {
    const f = transformation({ couleurs: { orange: { saturation: 0 } } });
    expect(proche(f(0.2, 0.3, 0.8), [0.2, 0.3, 0.8])).toBe(true);
    expect(proche(f(0.5, 0.5, 0.5), [0.5, 0.5, 0.5])).toBe(true);
    const [r, g, b] = f(0.85, 0.6, 0.45);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(0.15);
  });

  it("la LUT a la bonne taille et l'entrée neutre ne bouge pas", () => {
    const t = cuireGrade({}, 5);
    expect(t.length).toBe(5 * 5 * 5 * 3);
    expect(proche(Array.from(t.slice(-3)), [1, 1, 1])).toBe(true);
  });
});

describe("chat : ce qui est fait sans Claude", () => {
  const p: ProjetMontage = {
    id: "t", nom: "t", mode: "montage", format: { largeur: 1080, hauteur: 1920, fps: 30 },
    clips: [{ id: "plan-1", source: "a.mp4", type: "video", duree: 5 }],
    musique: { fichier: "m.mp3", volume: 0.5 },
  };

  it("« le [Clip 1] à 2,5 s » change la durée", () => {
    expect(rapideTexteM(p, { type: "clip", index: 0 }, "[Clip 1 · 0:00] à 2,5 s")?.doc.clips[0].duree).toBe(2.5);
  });
  it("« [Musique] volume 40 % » change le volume", () => {
    expect(rapideTexteM(p, { type: "musique" }, "[Musique] volume à 40 %")?.doc.musique?.volume).toBeCloseTo(0.4);
  });
  it("une demande qui parle d'autre chose part à Claude", () => {
    expect(rapideTexteM(p, { type: "clip", index: 0 }, "[Clip 1] plus chaud et à 2 s")).toBeNull();
  });
  it("reconnaît « … par X »", () => {
    expect(remplacementSimple("remplace le [Mot « lieu, » · 0:04] par établissement")).toBe("établissement");
    expect(remplacementSimple("rends-le plus dynamique")).toBeNull();
  });
});
