import type { Charte } from "../schema";
import studioClair from "../../chartes/studio-clair.json";
import nuitNeon from "../../chartes/nuit-neon.json";
import popVibrant from "../../chartes/pop-vibrant.json";
import editorialChaud from "../../chartes/editorial-chaud.json";
import brutMinimal from "../../chartes/brut-minimal.json";
import retro70 from "../../chartes/retro-70.json";

// Les chartes servent à tout le Studio : vidéos (look, sous-titres, mouvement), stories et posts.
// Une nouvelle charte = un fichier JSON dans chartes/ ajouté à cette liste.
export const CHARTES = [studioClair, nuitNeon, popVibrant, editorialChaud, brutMinimal, retro70] as Charte[];
export const trouverCharte = (id: string | undefined) => CHARTES.find((c) => c.id === id) ?? CHARTES[0];

export const FORMATS = {
  story: { largeur: 1080, hauteur: 1920, nom: "Story / Reel 9:16", zone: { haut: 250, bas: 370, cote: 70 } },
  portrait: { largeur: 1080, hauteur: 1350, nom: "Post 4:5", zone: { haut: 90, bas: 90, cote: 80 } },
  carre: { largeur: 1080, hauteur: 1080, nom: "Post carré 1:1", zone: { haut: 80, bas: 80, cote: 80 } },
} as const;
