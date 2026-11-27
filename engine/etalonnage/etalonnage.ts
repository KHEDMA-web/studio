import { useEffect, useMemo, useState } from "react";
import { continueRender, delayRender, staticFile, useCurrentFrame, type EffectsProp } from "remotion";
import { lut } from "@remotion/effects/lut";
import { noise } from "@remotion/effects/noise";
import { vignette } from "@remotion/effects/vignette";
import { glow } from "@remotion/effects/glow";
import { colorCorrection } from "@remotion/effects/color-correction";
import LOOKS_JSON from "./looks.json";
import type { Etalonnage } from "../schema";

// Le look (LUT cuite par outils/looks.py) + les finitions qu'une LUT ne sait pas faire
// (grain animé, vignette, halo) + les réglages manuels de l'onglet Colorimétrie.

export type LookInfo = {
  id: string;
  nom: string;
  categorie: string;
  description: string;
  numero: number;
  fichier: string;
  source?: string;
  extras: { grain?: number; vignette?: number; halo?: number; seuilHalo?: number; couleurHalo?: string };
};

export const LOOKS = LOOKS_JSON as LookInfo[];
export const trouverLook = (id: string | null | undefined) => LOOKS.find((l) => l.id === id) ?? null;

// ------------------------------------------------------------ chargement et dosage des LUT

const brut = new Map<string, Promise<string>>();
const doses = new Map<string, string>();

const chargerCube = (fichier: string) => {
  if (!brut.has(fichier)) {
    brut.set(fichier, fetch(staticFile(fichier)).then((r) => {
      if (!r.ok) throw new Error(`LUT introuvable : ${fichier}`);
      return r.text();
    }));
  }
  return brut.get(fichier)!;
};

/** Mélange la LUT avec la LUT neutre : intensité 0 = image d'origine, 1 = look complet. */
export const doserCube = (contenu: string, intensite: number): string => {
  const k = Math.max(0, Math.min(1, intensite));
  if (k >= 0.999) return contenu;
  const cle = `${contenu.length}:${contenu.slice(0, 64)}:${k.toFixed(3)}`;
  const deja = doses.get(cle);
  if (deja) return deja;
  const lignes = contenu.split("\n");
  const taille = Number(/LUT_3D_SIZE\s+(\d+)/.exec(contenu)?.[1] ?? 33);
  const sortie: string[] = [];
  let i = 0;
  for (const ligne of lignes) {
    const m = /^\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*$/.exec(ligne);
    if (!m) {
      sortie.push(ligne);
      continue;
    }
    const n = taille - 1;
    const neutre = [(i % taille) / n, (Math.floor(i / taille) % taille) / n, Math.floor(i / (taille * taille)) / n];
    const v = [Number(m[1]), Number(m[2]), Number(m[3])];
    sortie.push(v.map((x, c) => (neutre[c] + (x - neutre[c]) * k).toFixed(5)).join(" "));
    i++;
  }
  const res = sortie.join("\n");
  doses.set(cle, res);
  return res;
};

/** Charge le .cube du look (bloque le rendu tant qu'il n'est pas prêt). */
export const useCube = (fichier: string | null) => {
  const [contenu, setContenu] = useState<string | null>(null);
  useEffect(() => {
    if (!fichier) {
      setContenu(null);
      return;
    }
    const poignee = delayRender(`LUT ${fichier}`);
    let actif = true;
    chargerCube(fichier)
      .then((c) => actif && setContenu(c))
      .finally(() => continueRender(poignee));
    return () => {
      actif = false;
    };
  }, [fichier]);
  return contenu;
};

// ------------------------------------------------------------ la pile d'effets

/** Transforme un réglage d'étalonnage en pile d'effets Remotion, à passer à `effects`
 *  sur <Video>, <Img>, <CanvasImage> ou <HtmlInCanvas>. */
export const useEffetsEtalonnage = (et: Etalonnage | null | undefined, o: { finitions?: boolean } = {}): EffectsProp => {
  const frame = useCurrentFrame();
  const info = trouverLook(et?.look);
  const cube = useCube(info?.fichier ?? null);
  const intensite = et?.intensite ?? 1;
  const dose = useMemo(() => (cube ? doserCube(cube, intensite) : null), [cube, intensite]);

  if (!et) return [];
  const ex = info?.extras ?? {};
  const effets: Array<EffectsProp[number]> = [];
  const r = et.reglages;
  // 1. corrections primaires d'abord (comme un nœud de correction avant le look dans Resolve)
  if (r && Object.values(r).some((v) => v)) {
    effets.push(
      colorCorrection({
        exposure: r.exposition, contrast: r.contraste, saturation: r.saturation, vibrance: r.vibrance,
        temperature: r.temperature, tint: r.teinte, shadows: r.ombres, highlights: r.hautesLumieres,
        blacks: r.noirs, whites: r.blancs,
      }),
    );
  }
  // 2. le look
  if (dose) effets.push(lut({ content: dose }));
  // 3. finitions : la valeur du projet remplace celle du look si elle est renseignée
  // (pas sur une image dans l'image : une vignette ou du grain dans un petit cadre ferait faux)
  if (o.finitions === false) return effets;
  const halo = et.halo ?? ex.halo ?? 0;
  if (halo > 0) effets.push(glow({ intensity: halo, threshold: ex.seuilHalo ?? 0.75, radius: 24, color: ex.couleurHalo }));
  const vig = et.vignette ?? ex.vignette ?? 0;
  if (vig > 0) effets.push(vignette({ amount: vig }));
  const grain = et.grain ?? ex.grain ?? 0;
  if (grain > 0) effets.push(noise({ amount: grain, seed: frame }));
  return effets;
};
