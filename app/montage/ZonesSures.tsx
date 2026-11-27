"use client";
import { trouverStyle } from "../../engine/sous-titres/styles";
import type { ProjetMontage } from "../../engine/schema";

// Zones couvertes par l'interface des applis, sur une vidéo verticale 1080 × 1920.
// Ces calques ne sont jamais exportés : ils sont dessinés par-dessus l'aperçu, pas dans la vidéo.
//
// « pub » : marges des gabarits officiels pour les publicités (les plus larges, légende longue + bouton d'action).
//   TikTok : gabarit In-Feed (240 / 660 / 120 / 120, colonne de boutons de 180 px à partir de 840 px du haut).
//   Reels : guide publicitaire Meta (14 % haut, 35 % bas, 6 % sur les côtés, colonne d'actions sur les 21 % de droite
//   dans les 40 % du bas). Shorts : 288 / 672 / 48 / 192.
// « organique » : marges couramment relevées sur une publication normale (légende courte, sans bouton pub).
// Les applis changent leur interface : ce sont des repères, pas des garanties au pixel près.

export type Plateforme = "tiktok" | "reels" | "shorts" | "story";
type Marges = {
  haut: number;
  bas: number;
  gauche: number;
  droite: number;
  colonne?: { largeur: number; depuis: number; jusqua?: number }; // colonne de boutons à droite (px depuis le haut)
};

const ZONES: Record<Plateforme, { nom: string; organique: Marges; pub: Marges }> = {
  tiktok: {
    nom: "TikTok",
    organique: { haut: 220, bas: 480, gauche: 60, droite: 140, colonne: { largeur: 140, depuis: 760 } },
    pub: { haut: 240, bas: 660, gauche: 120, droite: 120, colonne: { largeur: 300, depuis: 840 } },
  },
  reels: {
    nom: "Reels",
    organique: { haut: 220, bas: 420, gauche: 40, droite: 120, colonne: { largeur: 140, depuis: 1000 } },
    pub: { haut: 270, bas: 672, gauche: 65, droite: 65, colonne: { largeur: 230, depuis: 1152 } },
  },
  shorts: {
    nom: "Shorts",
    organique: { haut: 160, bas: 460, gauche: 65, droite: 175, colonne: { largeur: 175, depuis: 900 } },
    pub: { haut: 288, bas: 672, gauche: 48, droite: 192, colonne: { largeur: 192, depuis: 900 } },
  },
  story: {
    nom: "Story Instagram",
    organique: { haut: 250, bas: 250, gauche: 40, droite: 40 },
    pub: { haut: 270, bas: 340, gauche: 65, droite: 65 },
  },
};

export const PLATEFORMES = Object.entries(ZONES).map(([id, z]) => ({ id: id as Plateforme, nom: z.nom }));

/** Les marges, mises à l'échelle du format du projet (référence 1080 × 1920). */
export const marges = (p: Plateforme, pub: boolean, W: number, H: number): Marges => {
  const m = ZONES[p][pub ? "pub" : "organique"];
  const sx = W / 1080;
  const sy = H / 1920;
  return {
    haut: m.haut * sy,
    bas: m.bas * sy,
    gauche: m.gauche * sx,
    droite: m.droite * sx,
    colonne: m.colonne ? { largeur: m.colonne.largeur * sx, depuis: m.colonne.depuis * sy } : undefined,
  };
};

export const estVertical = (projet: ProjetMontage) => Math.abs(projet.format.largeur / projet.format.hauteur - 9 / 16) < 0.02;

/** Les sous-titres tombent-ils sous l'interface ? Renvoie un message ou null. */
export const alerteSousTitres = (projet: ProjetMontage, p: Plateforme | null, pub: boolean): string | null => {
  if (!p || !projet.sousTitres || !estVertical(projet)) return null;
  const W = projet.format.largeur;
  const H = projet.format.hauteur;
  const style = trouverStyle(projet.sousTitres.style);
  const taille = projet.sousTitres.taille ?? style.taille;
  const y = (projet.sousTitres.y ?? style.y) * H;
  // bloc de deux lignes au plus, centré sur y
  const demi = taille * (style.hauteurLigne ?? 1.12);
  const m = marges(p, pub, W, H);
  const nom = ZONES[p].nom;
  if (y + demi > H - m.bas) return `Les sous-titres passent sous la légende de ${nom} : remonte-les (Hauteur ≤ ${((H - m.bas - demi) / H).toFixed(2).replace(".", ",")}).`;
  if (y - demi < m.haut) return `Les sous-titres passent sous le haut de l'écran ${nom} : descends-les (Hauteur ≥ ${((m.haut + demi) / H).toFixed(2).replace(".", ",")}).`;
  return null;
};

/** Calque dessiné par-dessus l'aperçu (mêmes coordonnées que la vidéo). */
export function CalqueZones({ projet, plateforme, pub }: { projet: ProjetMontage; plateforme: Plateforme; pub: boolean }) {
  const W = projet.format.largeur;
  const H = projet.format.hauteur;
  const m = marges(plateforme, pub, W, H);
  const voile = "rgba(255, 60, 60, 0.28)";
  const col = m.colonne;
  const icones = col ? 5 : 0;
  const pasIcone = col ? Math.min(150 * (H / 1920), (H - m.bas - col.depuis) / Math.max(1, icones)) : 0;
  return (
    <svg className="calque-zones" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      {/* zones couvertes */}
      <rect x={0} y={0} width={W} height={m.haut} fill={voile} />
      <rect x={0} y={H - m.bas} width={W} height={m.bas} fill={voile} />
      <rect x={0} y={m.haut} width={m.gauche} height={H - m.haut - m.bas} fill={voile} />
      <rect x={W - m.droite} y={m.haut} width={m.droite} height={H - m.haut - m.bas} fill={voile} />
      {col && <rect x={W - col.largeur} y={col.depuis} width={col.largeur - m.droite} height={H - m.bas - col.depuis} fill={voile} />}
      {/* repères de l'interface : boutons à droite, compte et légende en bas */}
      {Array.from({ length: icones }, (_, k) => (
        <circle key={k} cx={W - (col ? col.largeur / 2 : m.droite / 2)} cy={(col?.depuis ?? 0) + pasIcone * (k + 0.5)} r={Math.min(42, pasIcone * 0.3) * (W / 1080)} fill="rgba(255,255,255,0.55)" />
      ))}
      <rect x={m.gauche + 10} y={H - m.bas + m.bas * 0.18} width={W * 0.32} height={26 * (H / 1920)} rx={13} fill="rgba(255,255,255,0.6)" />
      <rect x={m.gauche + 10} y={H - m.bas + m.bas * 0.18 + 46 * (H / 1920)} width={W * 0.55} height={20 * (H / 1920)} rx={10} fill="rgba(255,255,255,0.4)" />
      {/* zone sûre */}
      <rect
        x={m.gauche}
        y={m.haut}
        width={W - m.gauche - m.droite}
        height={H - m.haut - m.bas}
        fill="none"
        stroke="#3ddc84"
        strokeWidth={4 * (W / 1080)}
        strokeDasharray={`${18 * (W / 1080)} ${12 * (W / 1080)}`}
      />
      {plateforme === "reels" && (
        // ce que montre la grille du profil (recadrage 3:4 au centre)
        <rect x={0} y={(H - W * (4 / 3)) / 2} width={W} height={W * (4 / 3)} fill="none" stroke="#ffcf3f" strokeWidth={3 * (W / 1080)} strokeDasharray={`${8 * (W / 1080)} ${10 * (W / 1080)}`} />
      )}
    </svg>
  );
}
