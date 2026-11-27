import React from "react";
import { AbsoluteFill, Freeze, Sequence, staticFile, useVideoConfig } from "remotion";
import { Audio } from "@remotion/media";
import { chargerPolices } from "../fonts";
import { CtxPub, type Ctx } from "./commun";
import { GABARIT_COMPOSANTS } from "./Gabarits";
import { FORMATS, trouverCharte } from "./chartes";
import type { Diapo, Publication as PublicationT } from "../schema";

chargerPolices();

export type PublicationProps = {
  publication: PublicationT;
  diapo?: number | null; // une seule diapo (export), sinon toutes à la suite (aperçu)
  figee?: boolean; // dernière image de chaque diapo (planche, export image)
};

export const dureePublication = (p: PublicationT, diapo?: number | null) => (diapo === null || diapo === undefined ? p.diapos.length : 1) * p.dureeDiapo;

const Guides: React.FC<{ format: keyof typeof FORMATS }> = ({ format }) => {
  const { width, height } = useVideoConfig();
  const z = FORMATS[format].zone;
  const u = width / 1080;
  const bande: React.CSSProperties = { position: "absolute", left: 0, right: 0, background: "rgba(255,40,40,0.18)", borderColor: "rgba(255,40,40,0.7)", borderStyle: "dashed", borderWidth: 0, color: "#fff", fontFamily: "Inter", fontWeight: 700, fontSize: 24 * u, display: "flex", alignItems: "center", justifyContent: "center" };
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={{ ...bande, top: 0, height: z.haut * u, borderBottomWidth: 2 }}>{format === "story" ? "Zone du profil (à éviter)" : ""}</div>
      <div style={{ ...bande, bottom: 0, height: z.bas * u, borderTopWidth: 2 }}>{format === "story" ? "Zone de réponse et des boutons (à éviter)" : ""}</div>
      {format === "portrait" ? <div style={{ position: "absolute", left: 0, right: 0, top: (height - width * (4 / 3)) / 2, height: width * (4 / 3), border: `${3 * u}px dashed rgba(61,214,255,0.8)` }} /> : null}
    </AbsoluteFill>
  );
};

const UneDiapo: React.FC<{ d: Diapo; ctx: Ctx }> = ({ d, ctx }) => {
  const Comp = GABARIT_COMPOSANTS[d.gabarit];
  return (
    <CtxPub.Provider value={ctx}>
      <Comp d={d} />
    </CtxPub.Provider>
  );
};

export const Publication: React.FC<PublicationProps> = ({ publication: p, diapo, figee }) => {
  const { fps, width, height } = useVideoConfig();
  const charte = trouverCharte(p.charte);
  const f = FORMATS[p.format];
  const dureeF = Math.round(p.dureeDiapo * fps);
  const liste = diapo === null || diapo === undefined ? p.diapos.map((d, i) => ({ d, i })) : [{ d: p.diapos[diapo], i: diapo }];
  return (
    <AbsoluteFill style={{ background: charte.couleurs.fond }}>
      {liste.map(({ d, i }, k) => {
        const ctx: Ctx = {
          W: width, H: height, u: width / 1080, format: p.format, charte, zone: f.zone, animee: p.animee && !figee,
          duree: p.dureeDiapo, compte: p.compte, page: p.type === "carrousel" ? { n: i + 1, total: p.diapos.length } : undefined, index: i,
        };
        return (
          <Sequence key={d.id} from={k * dureeF} durationInFrames={dureeF} name={`${i + 1}. ${d.gabarit}`}>
            {figee ? (
              <Freeze frame={dureeF - 1}>
                <UneDiapo d={d} ctx={ctx} />
              </Freeze>
            ) : (
              <UneDiapo d={d} ctx={ctx} />
            )}
          </Sequence>
        );
      })}
      {p.musique ? (
        <Audio src={staticFile(p.musique.fichier)} volume={(fr) => (p.musique!.volume ?? 1) * Math.min(1, fr / (0.4 * fps), (liste.length * dureeF - fr) / (0.6 * fps))} />
      ) : null}
      {p.guides ? <Guides format={p.format} /> : null}
    </AbsoluteFill>
  );
};
