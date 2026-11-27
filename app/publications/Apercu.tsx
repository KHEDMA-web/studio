"use client";
import { Player, type PlayerRef } from "@remotion/player";
import { useEffect, useRef, useState } from "react";
import { Publication, dureePublication } from "../../engine/publications/Publication";
import { FORMATS } from "../../engine/publications/chartes";
import type { Publication as PublicationT } from "../../engine/schema";

// Aperçu en direct. Les contrôles sont sous l'image (et pas par-dessus) pour que tout l'aperçu reste cliquable.
export default function Apercu({ pub, figee, diapoActive = null }: { pub: PublicationT; figee: boolean; diapoActive?: number | null }) {
  const f = FORMATS[pub.format];
  const fps = 30;
  const duree = Math.max(1, Math.round(dureePublication(pub, null) * fps));
  const parDiapo = Math.round(pub.dureeDiapo * fps);
  const ref = useRef<PlayerRef>(null);
  const [frame, setFrame] = useState(0);
  const [lecture, setLecture] = useState(true);

  useEffect(() => {
    const p = ref.current;
    if (!p) return;
    const surImage = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    const surLecture = () => setLecture(true);
    const surPause = () => setLecture(false);
    p.addEventListener("frameupdate", surImage);
    p.addEventListener("play", surLecture);
    p.addEventListener("pause", surPause);
    return () => {
      p.removeEventListener("frameupdate", surImage);
      p.removeEventListener("play", surLecture);
      p.removeEventListener("pause", surPause);
    };
  }, []);

  const allerA = (n: number) => {
    ref.current?.pause();
    ref.current?.seekTo(n);
    setFrame(n);
  };
  // on édite une diapo : l'aperçu s'y arrête (au lieu de faire défiler toutes les diapos)
  const instantDiapo = (i: number) => i * parDiapo + (figee ? 0 : Math.min(parDiapo - 1, Math.round(2.5 * fps)));
  useEffect(() => {
    if (diapoActive === null || diapoActive >= pub.diapos.length) return;
    allerA(instantDiapo(diapoActive));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diapoActive]);

  return (
    <div>
      <Player
        ref={ref}
        component={Publication}
        inputProps={{ publication: pub, diapo: null, figee }}
        durationInFrames={duree}
        fps={fps}
        compositionWidth={f.largeur}
        compositionHeight={f.hauteur}
        // la hauteur commande : l'aperçu tient dans la fenêtre avec ses commandes en dessous
        style={{ width: `min(100%, calc((100vh - 240px) * ${f.largeur / f.hauteur}))`, margin: "0 auto", aspectRatio: `${f.largeur} / ${f.hauteur}`, borderRadius: 14, overflow: "hidden", background: "#000" }}
        loop
        autoPlay={diapoActive === null}
        clickToPlay={false}
        acknowledgeRemotionLicense
      />
      <div className="ligne" style={{ marginTop: 8, marginBottom: 0 }}>
        <button style={{ padding: "6px 12px" }} onClick={() => (lecture ? ref.current?.pause() : ref.current?.play())}>{lecture ? "Pause" : "Lecture"}</button>
        <input type="range" min={0} max={duree - 1} value={frame} onChange={(e) => allerA(Number(e.target.value))} style={{ flex: 1 }} />
      </div>
      {pub.diapos.length > 1 && (
        <div className="ligne" style={{ marginTop: 6 }}>
          {pub.diapos.map((d, i) => (
            <button
              key={d.id}
              style={{ padding: "4px 10px", borderColor: Math.floor(frame / parDiapo) === i ? "var(--accent)" : undefined }}
              onClick={() => allerA(instantDiapo(i))}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
