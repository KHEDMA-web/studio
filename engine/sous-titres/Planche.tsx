import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { SousTitres } from "./SousTitres";
import { STYLES_SOUS_TITRES } from "./styles";
import { chargerPolices } from "../fonts";
import type { Mot } from "../schema";

chargerPolices();

// Planche de comparaison : tous les styles de sous-titres sur la même image, au même instant.
export type PlancheProps = { mots: Mot[]; fond: string; colonnes: number };
export const TUILE = { l: 270, h: 480, etiquette: 34, marge: 12 };

export const PlancheSousTitres: React.FC<PlancheProps> = ({ mots, fond, colonnes }) => (
  <AbsoluteFill style={{ background: "#121214", padding: TUILE.marge, display: "flex", flexDirection: "row", flexWrap: "wrap", gap: TUILE.marge, alignContent: "flex-start" }}>
    {STYLES_SOUS_TITRES.map((s, i) => (
      <div key={s.id} style={{ width: TUILE.l, height: TUILE.h + TUILE.etiquette }}>
        <div style={{ height: TUILE.etiquette, color: "#f2f2f2", fontFamily: "Inter", fontWeight: 600, fontSize: 18, display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ color: "#8a8a92" }}>{String(i + 1).padStart(2, "0")}</span>
          {s.nom}
        </div>
        <div style={{ width: TUILE.l, height: TUILE.h, position: "relative", overflow: "hidden", borderRadius: 10 }}>
          <div style={{ width: 1080, height: 1920, transform: `scale(${TUILE.l / 1080})`, transformOrigin: "0 0", position: "absolute" }}>
            <Img src={staticFile(fond)} style={{ position: "absolute", inset: 0, width: 1080, height: 1920, objectFit: "cover", filter: "brightness(0.8)" }} />
            <SousTitres st={{ mots, style: s.id, motsCles: ["vidéo", "digital"] }} largeur={1080} hauteur={1920} />
          </div>
        </div>
      </div>
    ))}
    {colonnes ? null : null}
  </AbsoluteFill>
);
