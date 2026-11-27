"use client";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { Entete } from "../Entete";
import LOOKS from "../../engine/etalonnage/looks.json";
import { STYLES_SOUS_TITRES } from "../../engine/sous-titres/styles";
import { NOMS_TRANSITIONS } from "../../lib/elements-montage";
import type { Mot, ProjetMontage } from "../../engine/schema";

const Apercu = dynamic(() => import("./Apercu"), { ssr: false });

type Onglet = "looks" | "sous-titres" | "transitions";

// images d'exemple livrées avec le Studio
const ECHANTILLONS = [
  { chemin: "echantillons/paysage.jpg", nom: "Paysage" },
  { chemin: "echantillons/bar.jpg", nom: "Bar" },
  { chemin: "echantillons/diner.jpg", nom: "Dîner" },
  { chemin: "echantillons/concert.jpg", nom: "Concert" },
  { chemin: "echantillons/cafe-enseigne.jpg", nom: "Café" },
  { chemin: "echantillons/latte-trinque.jpg", nom: "Latte" },
];

const FORMAT_LARGE = { largeur: 1280, hauteur: 720, fps: 30 };
const FORMAT_VERTICAL = { largeur: 1080, hauteur: 1920, fps: 30 };

// une phrase courte pour voir vivre les styles de sous-titres
const PHRASE: Mot[] = [
  { texte: "Voilà", debut: 0, fin: 0.42 },
  { texte: "ce", debut: 0.42, fin: 0.6 },
  { texte: "que", debut: 0.6, fin: 0.78 },
  { texte: "donne", debut: 0.78, fin: 1.18 },
  { texte: "*ce style*", debut: 1.18, fin: 2.1 },
  { texte: "à", debut: 2.1, fin: 2.26 },
  { texte: "l'écran.", debut: 2.26, fin: 2.9 },
];

const base = (format: typeof FORMAT_LARGE): Omit<ProjetMontage, "clips"> => ({
  id: "moteur-apercu",
  nom: "Aperçu du moteur",
  mode: "montage",
  format,
});

export default function PageMoteur() {
  const [onglet, setOnglet] = useState<Onglet>("looks");
  const [image, setImage] = useState(ECHANTILLONS[0].chemin);
  const [image2, setImage2] = useState(ECHANTILLONS[1].chemin);

  const [look, setLook] = useState(LOOKS[0].id);
  const [intensite, setIntensite] = useState(1);
  const [avecLook, setAvecLook] = useState(true);

  const [style, setStyle] = useState(STYLES_SOUS_TITRES[0].id);
  const [transition, setTransition] = useState(NOMS_TRANSITIONS[0] ?? "CrossWarp");
  const [chercheT, setChercheT] = useState("");

  const lookChoisi = LOOKS.find((l) => l.id === look);
  const styleChoisi = STYLES_SOUS_TITRES.find((s) => s.id === style);

  // ------------------------------------------------------------------ projets d'aperçu
  const projetLook: ProjetMontage = useMemo(
    () => ({
      ...base(FORMAT_LARGE),
      clips: [{ id: "a", source: image, type: "image", duree: 4, cadrage: { zoomDebut: 1, zoomFin: 1.06 } }],
      ...(avecLook ? { etalonnage: { look, intensite } } : {}),
    }),
    [image, look, intensite, avecLook],
  );

  const projetStyle: ProjetMontage = useMemo(
    () => ({
      ...base(FORMAT_VERTICAL),
      clips: [{ id: "a", source: image, type: "image", duree: 3.2, cadrage: { zoomDebut: 1.05, zoomFin: 1 } }],
      sousTitres: { mots: PHRASE, style },
    }),
    [image, style],
  );

  const projetTransition: ProjetMontage = useMemo(
    () => ({
      ...base(FORMAT_LARGE),
      clips: [
        { id: "a", source: image, type: "image", duree: 1.6, transition: { type: transition, duree: 0.9 } },
        { id: "b", source: image2, type: "image", duree: 1.6 },
      ],
    }),
    [image, image2, transition],
  );

  const transitionsVues = useMemo(() => {
    const q = chercheT.trim().toLowerCase();
    return q ? NOMS_TRANSITIONS.filter((n) => n.toLowerCase().includes(q)) : NOMS_TRANSITIONS;
  }, [chercheT]);

  const categoriesLooks = [...new Set(LOOKS.map((l) => l.categorie))];
  const categoriesStyles = [...new Set(STYLES_SOUS_TITRES.map((s) => s.categorie))];

  const projet = onglet === "looks" ? projetLook : onglet === "sous-titres" ? projetStyle : projetTransition;
  const duree = onglet === "looks" ? 4 : onglet === "sous-titres" ? 3.2 : 3.2;

  return (
    <main className="page large">
      <Entete titre="Moteur" />
      <p className="aide">
        Tout ce que le moteur sait faire, à l&apos;essai : {LOOKS.length} looks de colorimétrie, {STYLES_SOUS_TITRES.length} styles de
        sous-titres et {NOMS_TRANSITIONS.length} transitions. Choisis dans la liste, l&apos;aperçu se met à jour. Les mêmes noms
        s&apos;utilisent dans la page Montage et dans le chat.
      </p>

      <div className="onglets onglets-moteur">
        <button className={onglet === "looks" ? "actif" : ""} onClick={() => setOnglet("looks")}>Looks ({LOOKS.length})</button>
        <button className={onglet === "sous-titres" ? "actif" : ""} onClick={() => setOnglet("sous-titres")}>Sous-titres ({STYLES_SOUS_TITRES.length})</button>
        <button className={onglet === "transitions" ? "actif" : ""} onClick={() => setOnglet("transitions")}>Transitions ({NOMS_TRANSITIONS.length})</button>
      </div>

      <div className="moteur">
        <div className="moteur-apercu">
          <Apercu projet={projet} duree={duree} />

          <div className="ligne" style={{ marginTop: 10 }}>
            <label>Image</label>
            <select value={image} onChange={(e) => setImage(e.target.value)}>
              {ECHANTILLONS.map((x) => <option key={x.chemin} value={x.chemin}>{x.nom}</option>)}
            </select>
            {onglet === "transitions" && (
              <>
                <label>puis</label>
                <select value={image2} onChange={(e) => setImage2(e.target.value)}>
                  {ECHANTILLONS.map((x) => <option key={x.chemin} value={x.chemin}>{x.nom}</option>)}
                </select>
              </>
            )}
          </div>

          {onglet === "looks" && (
            <>
              <div className="reglage">
                <label>Intensité</label>
                <input type="range" min={0} max={1} step={0.01} value={intensite} onChange={(e) => setIntensite(Number(e.target.value))} />
                <input type="number" min={0} max={1} step={0.01} value={Number(intensite.toFixed(2))} onChange={(e) => e.target.value !== "" && setIntensite(Number(e.target.value))} />
              </div>
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input type="checkbox" checked={avecLook} onChange={(e) => setAvecLook(e.target.checked)} /> appliquer le look (décoche pour comparer à l&apos;image d&apos;origine)
              </label>
              {lookChoisi && (
                <p className="aide petite" style={{ marginTop: 10 }}>
                  <strong>{lookChoisi.numero}. {lookChoisi.nom}</strong> — {lookChoisi.description}
                  <br />
                  Dans le chat : « mets le look {lookChoisi.nom.toLowerCase()} ». Identifiant : <code>{lookChoisi.id}</code>
                </p>
              )}
            </>
          )}

          {onglet === "sous-titres" && styleChoisi && (
            <p className="aide petite" style={{ marginTop: 10 }}>
              <strong>{styleChoisi.nom}</strong> — {styleChoisi.description}
              <br />
              Dans le chat : « passe les sous-titres en {styleChoisi.nom.toLowerCase()} ». Identifiant : <code>{styleChoisi.id}</code>
              <br />
              Un mot entre *étoiles* prend la couleur d&apos;accent, comme « ce style » ci-dessus.
            </p>
          )}

          {onglet === "transitions" && (
            <p className="aide petite" style={{ marginTop: 10 }}>
              <strong>{transition}</strong> — transition de 0,9 s entre les deux images.
              <br />
              Dans le chat : « mets la transition 1→2 par {transition} ».
            </p>
          )}
        </div>

        <div className="moteur-liste">
          {onglet === "looks" &&
            categoriesLooks.map((cat) => (
              <section key={cat}>
                <h3>{cat}</h3>
                <div className="moteur-choix">
                  {LOOKS.filter((l) => l.categorie === cat).map((l) => (
                    <button key={l.id} className={l.id === look ? "actif" : ""} onClick={() => setLook(l.id)} title={l.description}>
                      <span className="num">{l.numero}</span> {l.nom}
                    </button>
                  ))}
                </div>
              </section>
            ))}

          {onglet === "sous-titres" &&
            categoriesStyles.map((cat) => (
              <section key={cat}>
                <h3>{cat}</h3>
                <div className="moteur-choix">
                  {STYLES_SOUS_TITRES.filter((s) => s.categorie === cat).map((s) => (
                    <button key={s.id} className={s.id === style ? "actif" : ""} onClick={() => setStyle(s.id)} title={s.description}>
                      {s.nom}
                    </button>
                  ))}
                </div>
              </section>
            ))}

          {onglet === "transitions" && (
            <section>
              <div className="ligne">
                <input
                  type="text"
                  placeholder="Chercher une transition (warp, zoom, glitch…)"
                  value={chercheT}
                  onChange={(e) => setChercheT(e.target.value)}
                  style={{ minWidth: 0 }}
                />
                {chercheT && <button className="petit" onClick={() => setChercheT("")}>Effacer</button>}
              </div>
              <p className="aide petite">{transitionsVues.length} sur {NOMS_TRANSITIONS.length}</p>
              <div className="moteur-choix">
                {transitionsVues.map((n) => (
                  <button key={n} className={n === transition ? "actif" : ""} onClick={() => setTransition(n)}>{n}</button>
                ))}
                {transitionsVues.length === 0 && <p className="aide petite">Aucune transition ne porte ce nom.</p>}
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
