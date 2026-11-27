import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

// Polices locales (dossier public/fonts), toutes sous licence libre (OFL ou Apache, via Fontsource).
// Le rendu attend qu'elles soient chargées.
const fonts = [
  { family: "Inter", url: "fonts/inter-latin-400-normal.woff2", weight: "400" },
  { family: "Inter", url: "fonts/inter-latin-600-normal.woff2", weight: "600" },
  { family: "Inter", url: "fonts/inter-latin-800-normal.woff2", weight: "800" },
  { family: "Cormorant", url: "fonts/cormorant-garamond-latin-500-italic.woff2", weight: "500", style: "italic" },
  { family: "Montserrat", url: "fonts/montserrat-latin-800-normal.woff2", weight: "800" },
  { family: "Montserrat", url: "fonts/montserrat-latin-900-normal.woff2", weight: "900" },
  { family: "Anton", url: "fonts/anton-latin-400-normal.woff2", weight: "400" },
  { family: "Bebas Neue", url: "fonts/bebas-neue-latin-400-normal.woff2", weight: "400" },
  { family: "Poppins", url: "fonts/poppins-latin-700-normal.woff2", weight: "700" },
  { family: "Poppins", url: "fonts/poppins-latin-800-normal.woff2", weight: "800" },
  { family: "Press Start 2P", url: "fonts/press-start-2p-latin-400-normal.woff2", weight: "400" },
  { family: "Bangers", url: "fonts/bangers-latin-400-normal.woff2", weight: "400" },
  { family: "Archivo Black", url: "fonts/archivo-black-latin-400-normal.woff2", weight: "400" },
  { family: "JetBrains Mono", url: "fonts/jetbrains-mono-latin-700-normal.woff2", weight: "700" },
  { family: "DM Serif Display", url: "fonts/dm-serif-display-latin-400-normal.woff2", weight: "400" },
  { family: "Permanent Marker", url: "fonts/permanent-marker-latin-400-normal.woff2", weight: "400" },
];

let loaded = false;
export function chargerPolices() {
  if (loaded) return;
  loaded = true;
  for (const f of fonts) loadFont({ family: f.family, url: staticFile(f.url), weight: f.weight, style: f.style ?? "normal" });
}

/** Les familles de polices disponibles (sous-titres, titres). */
export const FAMILLES = [...new Set(fonts.map((f) => f.family))];
