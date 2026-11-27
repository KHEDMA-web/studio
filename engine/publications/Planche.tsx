import React from "react";
import { AbsoluteFill } from "remotion";
import { CtxPub, type Ctx } from "./commun";
import { GABARIT_COMPOSANTS } from "./Gabarits";
import { CHARTES, FORMATS } from "./chartes";
import { chargerPolices } from "../fonts";
import type { Diapo } from "../schema";

chargerPolices();

// Planche : chaque charte (ligne) appliquée aux mêmes diapos (colonnes), au format choisi, image finale.
export type PlanchePubProps = { diapos: Diapo[]; format: keyof typeof FORMATS; echelle: number; compte?: string };

export const PlanchePublications: React.FC<PlanchePubProps> = ({ diapos, format, echelle, compte }) => {
  const f = FORMATS[format];
  const l = f.largeur * echelle;
  const h = f.hauteur * echelle;
  return (
    <AbsoluteFill style={{ background: "#111113", padding: 24, display: "flex", flexDirection: "column", gap: 22 }}>
      {CHARTES.map((charte) => (
        <div key={charte.id} style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
          <div style={{ width: 150, color: "#eee", fontFamily: "Inter", fontWeight: 700, fontSize: 20, paddingTop: 6 }}>
            {charte.nom}
            <div style={{ display: "flex", gap: 4, marginTop: 10 }}>
              {[charte.couleurs.fond, charte.couleurs.texte, charte.couleurs.accent, charte.couleurs.accent2 ?? charte.couleurs.fond2].map((c, i) => (
                <div key={i} style={{ width: 22, height: 22, borderRadius: 4, background: c, border: "1px solid #333" }} />
              ))}
            </div>
            <div style={{ color: "#8a8a92", fontWeight: 500, fontSize: 14, marginTop: 8 }}>{charte.polices.titre.famille}</div>
          </div>
          {diapos.map((d, i) => {
            const ctx: Ctx = { W: f.largeur, H: f.hauteur, u: 1, format, charte, zone: f.zone, animee: false, duree: 5, compte, page: undefined };
            const Comp = GABARIT_COMPOSANTS[d.gabarit];
            return (
              <div key={i} style={{ width: l, height: h, overflow: "hidden", borderRadius: 8, position: "relative", flex: "none" }}>
                <div style={{ width: f.largeur, height: f.hauteur, transform: `scale(${echelle})`, transformOrigin: "0 0", position: "absolute" }}>
                  <CtxPub.Provider value={ctx}>
                    <AbsoluteFill>
                      <Comp d={d} />
                    </AbsoluteFill>
                  </CtxPub.Provider>
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </AbsoluteFill>
  );
};
