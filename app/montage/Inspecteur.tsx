"use client";
import { cloneElement, useEffect, useId, useMemo, useState, type ReactElement, type ReactNode } from "react";
import LOOKS from "../../engine/etalonnage/looks.json";
import { STYLES_SOUS_TITRES } from "../../engine/sous-titres/styles";
import { COURBES, cadrageA, placerClips, type NomCourbe } from "../../engine/montage/calcul";
import type { Clip, Etalonnage, PisteAudio, ProjetMontage, ReglagesCouleur, SousTitres, TitreMontage } from "../../engine/schema";
import { NOMS_TRANSITIONS, etiquetteM, type RefM } from "../../lib/elements-montage";
import { poids } from "../../lib/client";
import { ChampAccent } from "../composants/ChampAccent";
import { urlMedia } from "../../lib/url";
import { FAMILLES } from "../../engine/fonts";
import { TRANSITIONS } from "../../engine/montage/compositeur";
import type { Modifier } from "./Timeline";
import { CHARTES } from "../../engine/publications/chartes";
import { FORMATS_VIDEO, appliquerCharte, ajouterClip, alignerTexte, couperPlages, decalerMots, dupliquerClip, insererAuCurseur, nouvelId, plagesEffacees, round, supprimerClip } from "./operations";
import { dureeMedia, useDuree } from "./medias";


export type Media = { chemin: string; type: "image" | "video" | "audio"; dossier: string; groupe: "medias" | "exemples" | "sfx"; taille: number; date: number };
type Importer = (fichiers: File[], o?: { versTimeline?: boolean; dossier?: string }) => Promise<void>;
type Outils = { transcrire: (depuis: "voix" | "plans") => void; segments: (index: number, mode: "plans" | "silences") => void };
export type Son = { son: string; fichier?: string; nom: string; duree?: number };

const CATEGORIES_LOOKS = [...new Set(LOOKS.map((l) => l.categorie))];
const CATEGORIES_STYLES = [...new Set(STYLES_SOUS_TITRES.map((s) => s.categorie))];

const dureeProjetSans = (p: ProjetMontage) => {
  const places = placerClips(p.clips);
  return Math.max(places.length ? places[places.length - 1].fin : 0, ...(p.titres ?? []).map((x) => x.fin), 1);
};

// ------------------------------------------------------------------ petits composants

/** Une ligne de réglage : le libellé est relié au champ (clic sur le libellé, lecteurs d'écran). */
function Reglage({ nom, children, classe = "" }: { nom: string; children: ReactElement<{ id?: string }>; classe?: string }) {
  const id = useId();
  return (
    <div className={`reglage ${classe}`}>
      <label htmlFor={id}>{nom}</label>
      {cloneElement(children, { id })}
    </div>
  );
}

function Curseur({ nom, valeur, defaut, min, max, pas = 0.01, unite = "", surChange }: {
  nom: string;
  valeur: number | undefined | null;
  defaut: number;
  min: number;
  max: number;
  pas?: number;
  unite?: string;
  surChange: (v: number) => void;
}) {
  const v = valeur ?? defaut;
  const id = useId();
  return (
    <div className="reglage">
      <label htmlFor={id} onDoubleClick={() => surChange(defaut)} title="Double-clic : valeur par défaut">{nom}</label>
      <input id={id} type="range" min={min} max={max} step={pas} value={Math.min(max, Math.max(min, v))} onChange={(e) => surChange(Number(e.target.value))} />
      <input type="number" aria-label={`${nom} (valeur)`} min={min} max={max} step={pas} value={Number(v.toFixed(3))} onChange={(e) => e.target.value !== "" && surChange(Number(e.target.value))} />
      {unite && <span className="unite">{unite}</span>}
    </div>
  );
}

function Section({ titre, children, actions }: { titre: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="section">
      <div className="section-titre">
        <strong>{titre}</strong>
        {actions && <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>{actions}</div>}
      </div>
      {children}
    </div>
  );
}

// ------------------------------------------------------------------ inspecteur

export type Onglet = "reglages" | "medias" | "moteur";

/** Le panneau du milieu : réglages de l'élément choisi, médias et moteur, en onglets. Le chat a sa colonne à lui. */
export function Inspecteur({ projet, selection, choisir, modifier, t, medias, rechargerMedias, importer, sons, outils, occupe, alerteZones, onglet, setOnglet, claudeTravaille, ouvrirCouleur, allerA, ouvrirVisionneuse }: {
  projet: ProjetMontage;
  selection: RefM | null;
  choisir: (r: RefM | null) => void;
  modifier: Modifier;
  t: number;
  medias: Media[];
  rechargerMedias: () => Promise<void>;
  importer: Importer;
  sons: Son[];
  outils: Outils;
  occupe: string | null;
  alerteZones?: string | null;
  onglet: Onglet;
  setOnglet: (o: Onglet) => void;
  claudeTravaille: boolean;
  ouvrirCouleur: () => void;
  allerA: (s: number) => void;
  ouvrirVisionneuse: (m: Media, plan?: number) => void;
}) {
  return (
    <div className="carte inspecteur" style={{ padding: 0, marginBottom: 0 }}>
      <div className="onglets" role="tablist">
        {([
          ["reglages", "Réglages", "Réglages de l'élément choisi (ou du projet)"],
          ["medias", "Médias", "Tes fichiers (dossier medias), titres et bruitages"],
          ["moteur", "Moteur", "Looks, styles de sous-titres et transitions, appliqués d'un clic"],
        ] as const).map(([id, nom, titre]) => (
          <button key={id} role="tab" aria-selected={onglet === id} className={onglet === id ? "actif" : ""} onClick={() => setOnglet(id)} title={titre}>{nom}</button>
        ))}
        {onglet === "reglages" && selection && (
          <button className="petit" onClick={() => choisir(null)} title="Revenir aux réglages du projet">Projet ↩</button>
        )}
        <button className="petit bouton-couleur" style={{ marginLeft: "auto" }} onClick={ouvrirCouleur} title="Étalonnage complet : roues, courbes, couleurs, instruments de mesure">🎨 Étalonnage</button>
      </div>
      {(
        <div className={`inspecteur-corps${onglet === "reglages" ? " en-colonnes" : ""}${claudeTravaille ? " verrouille-corps" : ""}`} role="tabpanel">
          {onglet === "moteur" ? (
            <Moteur projet={projet} selection={selection} choisir={choisir} modifier={modifier} />
          ) : onglet === "medias" ? (
            <Medias projet={projet} selection={selection} choisir={choisir} modifier={modifier} t={t} medias={medias} rechargerMedias={rechargerMedias} importer={importer} sons={sons} ouvrirVisionneuse={ouvrirVisionneuse} />
          ) : (
            <div className="colonnes"><Reglages projet={projet} selection={selection} choisir={choisir} modifier={modifier} t={t} medias={medias} sons={sons} outils={outils} occupe={occupe} alerteZones={alerteZones} allerA={allerA} ouvrirVisionneuse={ouvrirVisionneuse} /></div>
          )}
        </div>
      )}
    </div>
  );
}

function Reglages({ projet, selection, choisir, modifier, t, medias, sons, outils, occupe, alerteZones, allerA, ouvrirVisionneuse }: {
  projet: ProjetMontage;
  selection: RefM | null;
  choisir: (r: RefM | null) => void;
  modifier: Modifier;
  t: number;
  medias: Media[];
  sons: Son[];
  outils: Outils;
  occupe: string | null;
  alerteZones?: string | null;
  allerA: (s: number) => void;
  ouvrirVisionneuse: (m: Media, plan?: number) => void;
}) {
  const titre = selection ? etiquetteM(selection, projet).slice(1, -1) : "Projet";
  return (
    <>
      <h3 className="inspecteur-titre">{titre}</h3>
      {!selection || selection.type === "etalonnage" ? (
        <ReglagesProjet projet={projet} modifier={modifier} />
      ) : selection.type === "clip" && projet.clips[selection.index] ? (
        <ReglagesClip projet={projet} i={selection.index} choisir={choisir} modifier={modifier} t={t} medias={medias} outils={outils} occupe={occupe} allerA={allerA} ouvrirVisionneuse={ouvrirVisionneuse} />
      ) : selection.type === "transition" && projet.clips[selection.index] ? (
        <ReglagesTransition projet={projet} i={selection.index} modifier={modifier} />
      ) : selection.type === "mot" && projet.sousTitres?.mots[selection.index] ? (
        <ReglagesMot projet={projet} i={selection.index} choisir={choisir} modifier={modifier} />
      ) : selection.type === "sous-titres" ? (
        <ReglagesSousTitres projet={projet} modifier={modifier} outils={outils} occupe={occupe} alerteZones={alerteZones} />
      ) : selection.type === "voix" || selection.type === "musique" ? (
        <ReglagesAudio key={selection.type} projet={projet} type={selection.type} modifier={modifier} medias={medias} t={t} />
      ) : selection.type === "incrustation" && projet.incrustations?.[selection.index] ? (
        <ReglagesIncrustation projet={projet} i={selection.index} choisir={choisir} modifier={modifier} medias={medias} />
      ) : selection.type === "titre" && projet.titres?.[selection.index] ? (
        <ReglagesTitre projet={projet} i={selection.index} choisir={choisir} modifier={modifier} />
      ) : selection.type === "bruitage" && projet.bruitages?.[selection.index] ? (
        <ReglagesBruitage projet={projet} i={selection.index} choisir={choisir} modifier={modifier} sons={sons} />
      ) : (
        <p className="aide">Cet élément n&apos;existe plus.</p>
      )}
    </>
  );
}

// ------------------------------------------------------------------ projet et étalonnage

function ReglagesProjet({ projet, modifier }: { projet: ProjetMontage; modifier: Modifier }) {
  const et: Etalonnage = projet.etalonnage ?? { look: null, intensite: 1 };
  const look = LOOKS.find((l) => l.id === et.look);
  const majEt = (m: Partial<Etalonnage>, cle: string) => modifier((p) => ({ ...p, etalonnage: { ...(p.etalonnage ?? { look: null, intensite: 1 }), ...m } }), cle);
  const majReg = (m: Partial<ReglagesCouleur>, cle: string) => majEt({ reglages: { ...(et.reglages ?? {}), ...m } }, cle);
  const r = et.reglages ?? {};
  const format = FORMATS_VIDEO.find((f) => f.largeur === projet.format.largeur && f.hauteur === projet.format.hauteur);
  return (
    <>
      <Section titre="Format">
        <Reglage nom="Nom">
          <input type="text" style={{ minWidth: 0 }} value={projet.nom} onChange={(e) => modifier((p) => ({ ...p, nom: e.target.value }), "nom")} />
        </Reglage>
        <Reglage nom="Format">
          <select value={format?.id ?? ""} onChange={(e) => {
            const f = FORMATS_VIDEO.find((x) => x.id === e.target.value);
            if (f) modifier((p) => ({ ...p, format: { ...p.format, largeur: f.largeur, hauteur: f.hauteur } }), `format-${Date.now()}`);
          }}>
            {!format && <option value="">{projet.format.largeur}×{projet.format.hauteur}</option>}
            {FORMATS_VIDEO.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
          </select>
        </Reglage>
        <Reglage nom="Images/s">
          <select value={projet.format.fps} onChange={(e) => modifier((p) => ({ ...p, format: { ...p.format, fps: Number(e.target.value) } }), `fps-${Date.now()}`)}>
            {[24, 25, 30, 60].map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </Reglage>
      </Section>

      <Section titre="Charte">
        <p className="aide petite" style={{ marginTop: 0 }}>Un clic habille tout le film : look, sous-titres, titres. Chaque réglage reste modifiable ensuite.</p>
        <div className="chartes-grille">
          {CHARTES.map((c) => (
            <button
              key={c.id}
              className={`charte-puce${projet.charte === c.id ? " actif" : ""}`}
              title={c.description}
              aria-pressed={projet.charte === c.id}
              onClick={() => modifier((p) => appliquerCharte(p, c), `charte-${Date.now()}`)}
              style={{ background: `linear-gradient(135deg, ${c.couleurs.fond} 0 55%, ${c.couleurs.fond2} 55%)`, color: c.couleurs.texte }}
            >
              <span className="charte-nom" style={{ fontFamily: c.polices.titre.famille, textTransform: c.polices.titre.majuscules ? "uppercase" : undefined }}>{c.nom}</span>
              <span className="charte-pastilles">
                <i style={{ background: c.couleurs.accent }} />
                {c.couleurs.accent2 && <i style={{ background: c.couleurs.accent2 }} />}
                <i style={{ background: c.couleurs.texte }} />
              </span>
            </button>
          ))}
        </div>
      </Section>

      <Section titre="Étalonnage (tout le film)">
        <Reglage nom="Look">
          <select value={et.look ?? ""} onChange={(e) => majEt({ look: e.target.value || null, grain: null, vignette: null, halo: null }, `look-${Date.now()}`)}>
            <option value="">Aucun</option>
            {CATEGORIES_LOOKS.map((cat) => (
              <optgroup key={cat} label={cat}>
                {LOOKS.filter((l) => l.categorie === cat).map((l) => <option key={l.id} value={l.id}>{l.numero}. {l.nom}</option>)}
              </optgroup>
            ))}
          </select>
        </Reglage>
        {look && <p className="aide petite">{look.description}</p>}
        {look && <Curseur nom="Intensité" valeur={et.intensite} defaut={1} min={0} max={1} surChange={(v) => majEt({ intensite: v }, "intensite")} />}
        <Curseur nom="Grain" valeur={et.grain ?? (look?.extras as { grain?: number })?.grain} defaut={0} min={0} max={0.3} surChange={(v) => majEt({ grain: v }, "grain")} />
        <Curseur nom="Vignette" valeur={et.vignette ?? (look?.extras as { vignette?: number })?.vignette} defaut={0} min={0} max={1} surChange={(v) => majEt({ vignette: v }, "vignette")} />
        <Curseur nom="Halo" valeur={et.halo ?? (look?.extras as { halo?: number })?.halo} defaut={0} min={0} max={1} surChange={(v) => majEt({ halo: v }, "halo")} />
      </Section>

      <Section titre="Corrections" actions={<button className="petit" onClick={() => majEt({ reglages: undefined }, `reset-${Date.now()}`)}>Remettre à zéro</button>}>
        <Curseur nom="Exposition" valeur={r.exposition} defaut={0} min={-2} max={2} unite="diaph" surChange={(v) => majReg({ exposition: v }, "exposition")} />
        <Curseur nom="Contraste" valeur={r.contraste} defaut={1} min={0.5} max={1.6} surChange={(v) => majReg({ contraste: v }, "contraste")} />
        <Curseur nom="Saturation" valeur={r.saturation} defaut={1} min={0} max={2} surChange={(v) => majReg({ saturation: v }, "saturation")} />
        <Curseur nom="Vibrance" valeur={r.vibrance} defaut={0} min={-1} max={1} surChange={(v) => majReg({ vibrance: v }, "vibrance")} />
        <Curseur nom="Température" valeur={r.temperature} defaut={0} min={-1} max={1} surChange={(v) => majReg({ temperature: v }, "temperature")} />
        <Curseur nom="Teinte" valeur={r.teinte} defaut={0} min={-1} max={1} surChange={(v) => majReg({ teinte: v }, "teinte")} />
        <Curseur nom="Ombres" valeur={r.ombres} defaut={0} min={-1} max={1} surChange={(v) => majReg({ ombres: v }, "ombres")} />
        <Curseur nom="Hautes lum." valeur={r.hautesLumieres} defaut={0} min={-1} max={1} surChange={(v) => majReg({ hautesLumieres: v }, "hautesLumieres")} />
        <Curseur nom="Noirs" valeur={r.noirs} defaut={0} min={-1} max={1} surChange={(v) => majReg({ noirs: v }, "noirs")} />
        <Curseur nom="Blancs" valeur={r.blancs} defaut={0} min={-1} max={1} surChange={(v) => majReg({ blancs: v }, "blancs")} />
      </Section>
      <p className="aide petite">Clique un clip, un mot, la voix ou un bruitage dans la timeline pour le régler. Double-clic sur le nom d&apos;un réglage : valeur par défaut.</p>
    </>
  );
}

// ------------------------------------------------------------------ clip

function ReglagesClip({ projet, i, choisir, modifier, t, medias, outils, occupe, allerA, ouvrirVisionneuse }: {
  projet: ProjetMontage;
  i: number;
  choisir: (r: RefM | null) => void;
  modifier: Modifier;
  t: number;
  medias: Media[];
  outils: Outils;
  occupe: string | null;
  allerA: (s: number) => void;
  ouvrirVisionneuse: (m: Media, plan?: number) => void;
}) {
  const c = projet.clips[i];
  const dureeSource = useDuree(c.type === "video" ? c.source : null) ?? 0;
  const vitesse = c.vitesse ?? 1;
  // une vidéo ne peut pas durer plus longtemps que ce qu'il reste du fichier après le point d'entrée
  const maxDuree = c.type === "video" && dureeSource ? Math.max(0.2, (dureeSource - (c.entree ?? 0)) / vitesse) : Math.max(60, c.duree * 2);
  const place = placerClips(projet.clips)[i];
  const maj = (m: Partial<Clip>, cle: string) => modifier((p) => ({ ...p, clips: p.clips.map((x, k) => (k === i ? { ...x, ...m } : x)) }), `${cle}-${c.id}`);
  const majCadrage = (m: Partial<NonNullable<Clip["cadrage"]>>, cle: string) => maj({ cadrage: { ...(c.cadrage ?? {}), ...m } }, cle);
  const majCorr = (m: Partial<NonNullable<Clip["correction"]>>, cle: string) => maj({ correction: { ...(c.correction ?? {}), ...m } }, cle);
  const sources = medias.filter((m) => m.type === c.type);
  return (
    <>
      <Section
        titre="Plan"
        actions={
          <>
            <button className="petit" disabled={i === 0} onClick={() => { modifier((p) => { const clips = [...p.clips]; [clips[i - 1], clips[i]] = [clips[i], clips[i - 1]]; return { ...p, clips }; }, `ordre-${Date.now()}`); choisir({ type: "clip", index: i - 1 }); }}>←</button>
            <button className="petit" disabled={i === projet.clips.length - 1} onClick={() => { modifier((p) => { const clips = [...p.clips]; [clips[i + 1], clips[i]] = [clips[i], clips[i + 1]]; return { ...p, clips }; }, `ordre-${Date.now()}`); choisir({ type: "clip", index: i + 1 }); }}>→</button>
            <button className="petit" onClick={() => { modifier((p) => dupliquerClip(p, i), `dup-${Date.now()}`); choisir({ type: "clip", index: i + 1 }); }}>Dupliquer</button>
            <button className="petit danger" onClick={() => { modifier((p) => supprimerClip(p, i), `suppr-${Date.now()}`); choisir(null); }}>Supprimer</button>
          </>
        }
      >
        <Reglage nom="Fichier">
          <select value={c.source} onChange={(e) => maj({ source: e.target.value }, `source-${Date.now()}`)}>
            {!sources.some((m) => m.chemin === c.source) && <option value={c.source}>{c.source}</option>}
            {sources.map((m) => <option key={m.chemin} value={m.chemin}>{m.chemin}</option>)}
          </select>
        </Reglage>
        {c.type === "video" && <OutilsPlan projet={projet} i={i} t={t} modifier={modifier} choisir={choisir} />}
        {c.type === "video" && (
          <button className="petit" style={{ marginBottom: 6 }} onClick={() => ouvrirVisionneuse({ chemin: c.source, type: "video", dossier: "", groupe: "medias", taille: 0, date: 0 }, i)} title="Regarder le rush et choisir le passage avec I et O">
            ▶ Choisir le passage dans la visionneuse
          </button>
        )}
        <p className="aide petite">
          De {place.debut.toFixed(2).replace(".", ",")} s à {place.fin.toFixed(2).replace(".", ",")} s sur la timeline
          {c.type === "video" && dureeSource ? ` · fichier de ${dureeSource.toFixed(1).replace(".", ",")} s` : ""}.
        </p>
        <Curseur nom="Durée" valeur={c.duree} defaut={c.type === "video" ? maxDuree : 3} min={0.2} max={maxDuree} unite="s" surChange={(v) => maj({ duree: round(Math.min(maxDuree, Math.max(0.2, v))) }, "duree")} />
        {c.type === "video" && (
          <>
            <Curseur
              nom="Début dans la vidéo"
              valeur={c.entree}
              defaut={0}
              min={0}
              max={Math.max(0.1, (dureeSource || (c.entree ?? 0) + 30) - 0.2)}
              unite="s"
              surChange={(v) => {
                const entree = round(Math.max(0, v));
                // le plan raccourcit s'il dépasserait la fin du fichier
                const duree = dureeSource ? Math.min(c.duree, Math.max(0.2, (dureeSource - entree) / vitesse)) : c.duree;
                maj({ entree, duree: round(duree) }, "entree");
              }}
            />
            <Curseur nom="Vitesse" valeur={c.vitesse} defaut={1} min={0.25} max={4} pas={0.05} unite="×" surChange={(v) => maj({ vitesse: v }, "vitesse")} />
            <Curseur nom="Son du clip" valeur={c.volume} defaut={1} min={0} max={1.5} surChange={(v) => maj({ volume: v }, "volume")} />
            <Curseur nom="Son avant (J)" valeur={c.sonAvant} defaut={0} min={0} max={3} pas={0.05} unite="s" surChange={(v) => maj({ sonAvant: round(v) || undefined }, "sonAvant")} />
            <Curseur nom="Son après (L)" valeur={c.sonApres} defaut={0} min={0} max={3} pas={0.05} unite="s" surChange={(v) => maj({ sonApres: round(v) || undefined }, "sonApres")} />
            <p className="aide petite">J : on entend ce plan avant de le voir. L : sa voix continue sur le plan suivant. Le voisin s&apos;efface en douceur.</p>
            <BoutonNettoyer source={c.source} video modifier={modifier} />
          </>
        )}
      </Section>

      <Section
        titre="Cadrage et mouvement"
        actions={
          <button
            className="petit"
            disabled={!(t >= place.debut && t <= place.fin)}
            title="Pose une image clé à l'endroit du curseur, avec le cadrage actuel : règle-la ensuite (zoom, position)"
            onClick={() => {
              const local = round(Math.min(c.duree, Math.max(0, t - place.debut)));
              const ici = cadrageA(c, local);
              // la première image clé reprend aussi le cadrage du début, pour que le plan ne saute pas
              const base = c.cles?.length ? c.cles : [{ t: 0, zoom: round(cadrageA(c, 0).zoom), x: round(cadrageA(c, 0).x), y: round(cadrageA(c, 0).y) }];
              const cles = [...base.filter((k) => Math.abs(k.t - local) > 0.02), { t: local, zoom: round(ici.zoom), x: round(ici.x), y: round(ici.y) }].sort((a, b) => a.t - b.t);
              maj({ cles }, `cle-${Date.now()}`);
            }}
          >
            ◆ Image clé au curseur
          </button>
        }
      >
        {c.cles?.length ? (
          <>
            <p className="aide petite">Le cadrage suit les images clés (en douceur entre deux). Règle chacune ; « ◆ » ajoute une étape au curseur.</p>
            {c.cles.map((k, n) => {
              const majCle = (m: Partial<typeof k>, cle: string) => maj({ cles: c.cles!.map((x, q) => (q === n ? { ...x, ...m } : x)).sort((a, b) => a.t - b.t) }, `cle-${n}-${cle}`);
              return (
                <div key={n} className="cle-bloc">
                  <div className="ligne" style={{ marginBottom: 2 }}>
                    <strong className="petit-titre">◆ {k.t.toFixed(2).replace(".", ",")} s</strong>
                    <button className="petit" onClick={() => allerA(place.debut + k.t)} title="Placer le curseur sur cette image clé">Aller</button>
                    <button className="petit danger" onClick={() => maj({ cles: c.cles!.length > 1 ? c.cles!.filter((_, q) => q !== n) : undefined }, `cle-suppr-${Date.now()}`)}>Retirer</button>
                  </div>
                  <Curseur nom="Moment" valeur={k.t} defaut={k.t} min={0} max={c.duree} unite="s" surChange={(v) => majCle({ t: round(v) }, "t")} />
                  <Curseur nom="Zoom" valeur={k.zoom} defaut={1} min={1} max={3} surChange={(v) => majCle({ zoom: round(v) }, "zoom")} />
                  <Curseur nom="Décalage ↔" valeur={k.x} defaut={0} min={-1} max={1} surChange={(v) => majCle({ x: round(v) }, "x")} />
                  <Curseur nom="Décalage ↕" valeur={k.y} defaut={0} min={-1} max={1} surChange={(v) => majCle({ y: round(v) }, "y")} />
                  {n < c.cles!.length - 1 && <ChoixCourbe valeur={k.courbe} surChange={(v) => majCle({ courbe: v === "douce" ? undefined : v }, `courbe-${Date.now()}`)} legende="Vers la suivante" />}
                </div>
              );
            })}
            <button className="petit" onClick={() => maj({ cles: undefined }, `cles-zero-${Date.now()}`)}>Retirer toutes les images clés</button>
          </>
        ) : (
          <>
            <Curseur nom="Zoom au début" valeur={c.cadrage?.zoomDebut} defaut={1} min={1} max={2} surChange={(v) => majCadrage({ zoomDebut: v }, "zoomDebut")} />
            <Curseur nom="Zoom à la fin" valeur={c.cadrage?.zoomFin ?? c.cadrage?.zoomDebut} defaut={1} min={1} max={2} surChange={(v) => majCadrage({ zoomFin: v }, "zoomFin")} />
            {(c.cadrage?.zoomFin ?? c.cadrage?.zoomDebut ?? 1) !== (c.cadrage?.zoomDebut ?? 1) && (
              <ChoixCourbe valeur={c.cadrage?.courbe} surChange={(v) => majCadrage({ courbe: v === "douce" ? undefined : v }, `courbe-${Date.now()}`)} legende="Mouvement" />
            )}
            <Curseur nom="Décalage ↔" valeur={c.cadrage?.x} defaut={0} min={-1} max={1} surChange={(v) => majCadrage({ x: v }, "x")} />
            <Curseur nom="Décalage ↕" valeur={c.cadrage?.y} defaut={0} min={-1} max={1} surChange={(v) => majCadrage({ y: v }, "y")} />
            <p className="aide petite">Pour un mouvement plus libre (zoom qui avance puis recule, recadrage au milieu du plan) : « ◆ Image clé au curseur ».</p>
          </>
        )}
      </Section>

      <Section titre="Raccord couleur (ce plan seulement)" actions={<button className="petit" onClick={() => maj({ correction: undefined }, `reset-${Date.now()}`)}>Zéro</button>}>
        <Curseur nom="Exposition" valeur={c.correction?.exposition} defaut={0} min={-2} max={2} unite="diaph" surChange={(v) => majCorr({ exposition: v }, "c-expo")} />
        <Curseur nom="Contraste" valeur={c.correction?.contraste} defaut={1} min={0.5} max={1.6} surChange={(v) => majCorr({ contraste: v }, "c-contraste")} />
        <Curseur nom="Saturation" valeur={c.correction?.saturation} defaut={1} min={0} max={2} surChange={(v) => majCorr({ saturation: v }, "c-sat")} />
        <Curseur nom="Température" valeur={c.correction?.temperature} defaut={0} min={-1} max={1} surChange={(v) => majCorr({ temperature: v }, "c-temp")} />
      </Section>

      {i < projet.clips.length - 1 && <ReglagesTransition projet={projet} i={i} modifier={modifier} titre="Transition vers le plan suivant" />}

      {c.type === "video" && (
        <Section titre="Dérushage">
          <p className="aide petite">Remplace ce plan par les morceaux trouvés dans la vidéo, entre son début et sa fin actuels.</p>
          <div className="ligne">
            <button disabled={Boolean(occupe)} onClick={() => outils.segments(i, "silences")}>Couper les silences</button>
            <button disabled={Boolean(occupe)} onClick={() => outils.segments(i, "plans")}>Découper en plans</button>
          </div>
        </Section>
      )}
      {t > place.debut && t < place.fin && <p className="aide petite">Le curseur est dans ce plan : S pour le couper à cet endroit.</p>}
    </>
  );
}

function ReglagesTransition({ projet, i, modifier, titre = "Transition" }: { projet: ProjetMontage; i: number; modifier: Modifier; titre?: string }) {
  const c = projet.clips[i];
  const tr = c.transition ?? { type: "Coupe", duree: 0 };
  const maj = (m: Partial<NonNullable<Clip["transition"]>>, cle: string) =>
    modifier((p) => ({ ...p, clips: p.clips.map((x, k) => (k === i ? { ...x, transition: { ...tr, ...m } } : x)) }), `${cle}-${c.id}`);
  const index = NOMS_TRANSITIONS.indexOf(tr.type);
  const def = TRANSITIONS.find((x) => x.name === tr.type);
  // réglages numériques et cases à cocher de la transition (les vecteurs restent à leur valeur par défaut)
  const reglables = Object.entries(def?.paramsTypes ?? {}).filter(([, ty]) => ["float", "int", "bool"].includes(ty));
  const voisin = (sens: number) => {
    const n = NOMS_TRANSITIONS[(index + sens + NOMS_TRANSITIONS.length) % NOMS_TRANSITIONS.length];
    maj({ type: n, duree: tr.duree || 0.6 }, `type-${Date.now()}`);
  };
  return (
    <Section titre={titre}>
      <Reglage nom="Type">
        <select value={tr.type} onChange={(e) => maj({ type: e.target.value, duree: e.target.value === "Coupe" ? 0 : tr.duree || 0.6, params: undefined }, `type-${Date.now()}`)}>
          <option value="Coupe">Coupe franche</option>
          {NOMS_TRANSITIONS.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </Reglage>
      <div className="ligne" style={{ marginTop: 6 }}>
        <button className="petit" onClick={() => voisin(-1)}>← précédente</button>
        <button className="petit" onClick={() => voisin(1)}>suivante →</button>
        <span className="aide petite" style={{ margin: 0 }}>pour essayer les {NOMS_TRANSITIONS.length} transitions</span>
      </div>
      {tr.type !== "Coupe" && <Curseur nom="Durée" valeur={tr.duree} defaut={0.6} min={0.1} max={2} unite="s" surChange={(v) => maj({ duree: v }, "duree-tr")} />}
      {tr.type !== "Coupe" && reglables.length > 0 && (
        <>
          <p className="aide petite">Réglages de {tr.type} (double-clic sur un nom : valeur d&apos;origine).</p>
          {reglables.map(([nom, ty]) => {
            const base = Number(def!.defaultParams[nom] ?? 0);
            const actuel = tr.params?.[nom];
            const poser = (v: unknown) => maj({ params: { ...(tr.params ?? {}), [nom]: v } }, `param-${nom}`);
            if (ty === "bool")
              return (
                <Reglage key={nom} nom={nom}>
                  <input type="checkbox" checked={Boolean(actuel ?? def!.defaultParams[nom])} onChange={(e) => poser(e.target.checked)} />
                </Reglage>
              );
            const borne = Math.max(1, Math.abs(base) * 3);
            return (
              <Curseur
                key={nom}
                nom={nom}
                valeur={typeof actuel === "number" ? actuel : undefined}
                defaut={base}
                min={base < 0 ? -borne : 0}
                max={borne}
                pas={ty === "int" ? 1 : 0.01}
                surChange={(v) => poser(ty === "int" ? Math.round(v) : v)}
              />
            );
          })}
        </>
      )}
    </Section>
  );
}

/** Choix de la courbe de vitesse d'un mouvement : chaque bouton dessine sa courbe. */
function ChoixCourbe({ valeur, surChange, legende }: { valeur: NomCourbe | undefined; surChange: (v: NomCourbe) => void; legende: string }) {
  const actuelle = valeur ?? "douce";
  return (
    <div className="choix-courbe" role="radiogroup" aria-label={`Courbe de vitesse : ${legende}`}>
      <span className="petit-titre">{legende}</span>
      {(Object.keys(COURBES) as NomCourbe[]).map((id) => {
        const k = COURBES[id];
        const pts = Array.from({ length: 25 }, (_, j) => {
          const u = j / 24;
          return `${(2 + u * 28).toFixed(1)},${(20 - k.f(u) * 18).toFixed(1)}`;
        }).join(" ");
        return (
          <button key={id} role="radio" aria-checked={actuelle === id} className={actuelle === id ? "actif" : ""} title={`${k.nom} : ${k.aide}`} aria-label={k.nom} onClick={() => surChange(id)}>
            <svg viewBox="0 0 32 22" width="32" height="22" aria-hidden="true"><polyline points={id === "palier" ? "2,20 29,20 30,2" : pts} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
          </button>
        );
      })}
    </div>
  );
}

/** Arrêt sur image et lecture à l'envers : ffmpeg fabrique le nouveau média, rangé à côté du rush. */
function OutilsPlan({ projet, i, t, modifier, choisir }: { projet: ProjetMontage; i: number; t: number; modifier: Modifier; choisir: (r: RefM | null) => void }) {
  const [etat, setEtat] = useState<string | null>(null);
  const c = projet.clips[i];
  const place = placerClips(projet.clips)[i];
  const v = c.vitesse ?? 1;
  const dedans = t > place.debut + 0.05 && t < place.fin - 0.05;
  const appel = (corps: object) =>
    fetch("/api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) })
      .then((x) => x.json())
      .catch(() => ({ ok: false, erreur: "le Studio ne répond pas" }));
  const figer = async () => {
    const ici = dedans ? t : place.debut;
    setEtat("Arrêt sur image…");
    const r = await appel({ action: "figer", source: c.source, t: (c.entree ?? 0) + (ici - place.debut) * v });
    if (!r.ok) return setEtat(`Impossible : ${r.erreur}`);
    const image: Clip = { id: nouvelId("gel", projet.clips.map((x) => x.id)), source: r.fichier, type: "image", duree: 1.5, ...(c.correction ? { correction: c.correction } : {}), ...(c.grade ? { grade: c.grade } : {}), ...(c.cadrage ? { cadrage: { ...c.cadrage, zoomDebut: c.cadrage.zoomFin ?? c.cadrage.zoomDebut, zoomFin: (c.cadrage.zoomFin ?? c.cadrage.zoomDebut ?? 1) * 1.04 } } : { cadrage: { zoomDebut: 1, zoomFin: 1.04 } }) };
    let index = 0;
    modifier((p) => {
      const res = insererAuCurseur(p, ici, image);
      index = res.index;
      return res.projet;
    }, `figer-${Date.now()}`);
    choisir({ type: "clip", index });
    setEtat("Arrêt sur image posé (1,5 s, léger zoom). Change sa durée dans ses réglages.");
  };
  const inverser = async () => {
    setEtat("Lecture à l'envers… (quelques secondes)");
    const r = await appel({ action: "inverser", source: c.source, entree: c.entree ?? 0, duree: c.duree * v });
    if (!r.ok) return setEtat(`Impossible : ${r.erreur}`);
    modifier((p) => ({ ...p, clips: p.clips.map((x, k) => (k === i ? { ...x, source: r.fichier, entree: 0, cles: x.cles?.map((q) => ({ ...q, t: round(x.duree - q.t) })).reverse() } : x)) }), `inverser-${Date.now()}`);
    setEtat("Le plan se lit à l'envers (l'original est gardé). Ctrl+Z pour revenir.");
  };
  const occupe = etat === "Arrêt sur image…" || etat?.startsWith("Lecture à l'envers…");
  return (
    <div className="ligne" style={{ flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
      <button className="petit" disabled={occupe} onClick={figer} title={dedans ? "Fige l'image sous le curseur et l'insère à cet endroit" : "Place le curseur dans le plan : l'image sous le curseur sera figée"}>❄ Arrêt sur image</button>
      <button className="petit" disabled={occupe || c.duree * v > 120} onClick={inverser} title="Fabrique le passage lu à l'envers (image et son)">⏪ À l&apos;envers</button>
      {etat && <p className="aide petite" style={{ margin: 0, flexBasis: "100%" }}>{etat}</p>}
    </div>
  );
}

/** Nettoie la voix d'un fichier (bruit de fond, graves parasites, compression, niveau), en local et sans crédits.
 *  Le fichier propre est rangé à côté de l'original, et remplace celui-ci partout dans le projet. */
function BoutonNettoyer({ source, video = false, modifier }: { source: string; video?: boolean; modifier: Modifier }) {
  const [etat, setEtat] = useState<string | null>(null);
  const deja = / \(voix (propre|très propre)\)\.[^.]+$/.test(source);
  const lancer = async (force: "leger" | "fort") => {
    setEtat("Nettoyage de la voix…");
    const r = await fetch("/api/son", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "nettoyer", source, force }) })
      .then((x) => x.json())
      .catch(() => ({ ok: false, erreur: "le Studio ne répond pas" }));
    if (!r.ok) return setEtat(`Impossible : ${r.erreur}`);
    const nouveau = r.fichier as string;
    modifier((p) => ({
      ...p,
      clips: p.clips.map((c) => (c.source === source ? { ...c, source: nouveau } : c)),
      voix: p.voix?.fichier === source ? { ...p.voix, fichier: nouveau } : p.voix,
      musique: p.musique?.fichier === source ? { ...p.musique, fichier: nouveau } : p.musique,
    }), `nettoyer-${Date.now()}`);
    setEtat(`Voix nettoyée : ${nouveau.split("/").pop()} (l'original est gardé). Ctrl+Z pour revenir.`);
  };
  return (
    <div className="nettoyer">
      <div className="ligne" style={{ marginBottom: 0 }}>
        <span className="petit-titre">Voix{video ? " du rush" : ""} :</span>
        <button className="petit" disabled={etat === "Nettoyage de la voix…"} onClick={() => lancer("leger")} title="Retire le souffle et le bruit de fond, coupe les graves parasites, égalise et met au niveau des réseaux (gratuit, sur ta machine)">✨ Nettoyer</button>
        <button className="petit" disabled={etat === "Nettoyage de la voix…"} onClick={() => lancer("fort")} title="Plus fort : pour un lieu bruyant (bar, rue). Peut rendre la voix un peu métallique.">Nettoyer fort</button>
        {deja && <span className="aide petite" style={{ margin: 0 }}>déjà nettoyée</span>}
      </div>
      {etat && <p className="aide petite" style={{ margin: "4px 0 0" }}>{etat}</p>}
    </div>
  );
}

// ------------------------------------------------------------------ B-roll / image dans l'image

const PRESENTATIONS = [
  { id: "plein", nom: "Plein écran", quoi: "plan de coupe : cache le plan principal", cadre: { taille: 1, x: 0.5, y: 0.5, arrondi: 0 } },
  { id: "coin-haut", nom: "Coin haut droit", quoi: "image dans l'image, sous la zone des pseudos", cadre: { taille: 0.36, x: 0.74, y: 0.24, arrondi: 0.06 } },
  { id: "coin-bas", nom: "Coin bas gauche", quoi: "image dans l'image, au-dessus des sous-titres", cadre: { taille: 0.36, x: 0.26, y: 0.6, arrondi: 0.06 } },
  { id: "centre", nom: "Au centre", quoi: "carte flottante au milieu", cadre: { taille: 0.62, x: 0.5, y: 0.45, arrondi: 0.05 } },
  { id: "rond", nom: "Rond", quoi: "bulle ronde en coin (réaction, logo)", cadre: { taille: 0.3, x: 0.76, y: 0.22, arrondi: 0.5 } },
] as const;

function ReglagesIncrustation({ projet, i, choisir, modifier, medias }: { projet: ProjetMontage; i: number; choisir: (r: RefM | null) => void; modifier: Modifier; medias: Media[] }) {
  const x = projet.incrustations![i];
  const maj = (m: Partial<typeof x>, cle: string) => modifier((p) => ({ ...p, incrustations: (p.incrustations ?? []).map((y, k) => (k === i ? { ...y, ...m } : y)) }), `broll-${x.id}-${cle}`);
  const majCadre = (m: Partial<NonNullable<typeof x.cadre>>, cle: string) => maj({ cadre: { ...(x.cadre ?? {}), ...m } }, cle);
  const dureeSource = useDuree(x.type === "video" ? x.source : null) ?? 0;
  const v = x.vitesse ?? 1;
  const maxDuree = x.type === "video" && dureeSource ? Math.max(0.2, (dureeSource - (x.entree ?? 0)) / v) : 60;
  const sources = medias.filter((m) => m.type === x.type && m.groupe !== "sfx");
  const taille = x.cadre?.taille ?? 1;
  return (
    <>
      <Section
        titre="B-roll"
        actions={
          <>
            <button className="petit" onClick={() => { const id = nouvelId("br", (projet.incrustations ?? []).map((y) => y.id)); modifier((p) => ({ ...p, incrustations: [...(p.incrustations ?? []), { ...x, id, debut: round(x.debut + x.duree) }] }), `broll-dup-${Date.now()}`); choisir({ type: "incrustation", index: (projet.incrustations ?? []).length }); }}>Dupliquer</button>
            <button className="petit danger" onClick={() => { modifier((p) => ({ ...p, incrustations: (p.incrustations ?? []).filter((_, k) => k !== i) }), `broll-suppr-${Date.now()}`); choisir(null); }}>Supprimer</button>
          </>
        }
      >
        <Reglage nom="Fichier">
          <select value={x.source} onChange={(e) => maj({ source: e.target.value }, `source-${Date.now()}`)}>
            {!sources.some((m) => m.chemin === x.source) && <option value={x.source}>{x.source}</option>}
            {sources.map((m) => <option key={m.chemin} value={m.chemin}>{m.chemin}</option>)}
          </select>
        </Reglage>
        <div className="ligne" style={{ marginBottom: 6 }}>
          {PRESENTATIONS.map((pr) => (
            <button key={pr.id} className="petit" title={pr.quoi} onClick={() => maj({ cadre: { ...pr.cadre } }, `pres-${Date.now()}`)}>{pr.nom}</button>
          ))}
        </div>
        <Curseur nom="Taille" valeur={taille} defaut={1} min={0.15} max={1} surChange={(t) => majCadre({ taille: round(t) }, "taille")} />
        {taille < 0.99 && (
          <>
            <Curseur nom="Position ↔" valeur={x.cadre?.x} defaut={0.5} min={0} max={1} surChange={(t) => majCadre({ x: round(t) }, "x")} />
            <Curseur nom="Position ↕" valeur={x.cadre?.y} defaut={0.5} min={0} max={1} surChange={(t) => majCadre({ y: round(t) }, "y")} />
            <Curseur nom="Arrondi" valeur={x.cadre?.arrondi} defaut={0.06} min={0} max={0.5} surChange={(t) => majCadre({ arrondi: round(t) }, "arrondi")} />
          </>
        )}
      </Section>
      <Section titre="Quand">
        <Curseur nom="Début" valeur={x.debut} defaut={x.debut} min={0} max={Math.max(x.debut + 5, dureeProjetSans(projet))} unite="s" surChange={(t) => maj({ debut: round(Math.max(0, t)) }, "debut")} />
        <Curseur nom="Durée" valeur={x.duree} defaut={Math.min(4, maxDuree)} min={0.2} max={maxDuree} unite="s" surChange={(t) => maj({ duree: round(Math.min(maxDuree, Math.max(0.2, t))) }, "duree")} />
        {x.type === "video" && (
          <>
            <Curseur nom="Début dans la vidéo" valeur={x.entree} defaut={0} min={0} max={Math.max(0.1, (dureeSource || 30) - 0.2)} unite="s" surChange={(t) => maj({ entree: round(Math.max(0, t)) }, "entree")} />
            <Curseur nom="Vitesse" valeur={x.vitesse} defaut={1} min={0.25} max={4} pas={0.05} unite="×" surChange={(t) => maj({ vitesse: t }, "vitesse")} />
            <Curseur nom="Son du B-roll" valeur={x.volume} defaut={0} min={0} max={1.5} surChange={(t) => maj({ volume: t }, "volume")} />
          </>
        )}
        <Curseur nom="Fondu" valeur={x.fondu} defaut={0} min={0} max={1.5} unite="s" surChange={(t) => maj({ fondu: t }, "fondu")} />
        <Curseur nom="Zoom au début" valeur={x.cadrage?.zoomDebut} defaut={1} min={1} max={2} surChange={(t) => maj({ cadrage: { ...(x.cadrage ?? {}), zoomDebut: t } }, "z0")} />
        <Curseur nom="Zoom à la fin" valeur={x.cadrage?.zoomFin ?? x.cadrage?.zoomDebut} defaut={1} min={1} max={2} surChange={(t) => maj({ cadrage: { ...(x.cadrage ?? {}), zoomFin: t } }, "z1")} />
        <p className="aide petite">Le B-roll reçoit l&apos;étalonnage du film. Il ne décale pas les plans : il se pose par-dessus.</p>
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ sous-titres

function ReglagesMot({ projet, i, choisir, modifier }: { projet: ProjetMontage; i: number; choisir: (r: RefM | null) => void; modifier: Modifier }) {
  const st = projet.sousTitres!;
  const m = st.mots[i];
  const maj = (mm: Partial<typeof m>, cle: string) => modifier((p) => ({ ...p, sousTitres: { ...p.sousTitres!, mots: p.sousTitres!.mots.map((x, k) => (k === i ? { ...x, ...mm } : x)) } }), `${cle}-${i}`);
  const accent = /^\*.+\*/.test(m.texte);
  return (
    <>
      <Section
        titre="Mot"
        actions={
          <>
            <button className="petit" disabled={i === 0} onClick={() => choisir({ type: "mot", index: i - 1 })}>←</button>
            <button className="petit" disabled={i === st.mots.length - 1} onClick={() => choisir({ type: "mot", index: i + 1 })}>→</button>
            <button className="petit danger" onClick={() => { modifier((p) => ({ ...p, sousTitres: { ...p.sousTitres!, mots: p.sousTitres!.mots.filter((_, k) => k !== i) } }), `suppr-mot-${Date.now()}`); choisir(null); }}>Supprimer</button>
          </>
        }
      >
        <Reglage nom="Texte">
          <input type="text" style={{ minWidth: 0 }} value={m.texte} onChange={(e) => maj({ texte: e.target.value }, "texte")} />
        </Reglage>
        <div className="ligne" style={{ marginTop: 6 }}>
          <button className="petit" onClick={() => maj({ texte: accent ? m.texte.replace(/\*/g, "") : `*${m.texte.replace(/([.,!?;:…]+)$/, "")}*${(m.texte.match(/[.,!?;:…]+$/) ?? [""])[0]}` }, `accent-${Date.now()}`)}>
            {accent ? "Retirer l'accent" : "Mettre en accent"}
          </button>
        </div>
        <Curseur nom="Début" valeur={m.debut} defaut={m.debut} min={0} max={Math.max(m.fin, 1)} pas={0.01} unite="s" surChange={(v) => maj({ debut: round(Math.min(v, m.fin - 0.02)) }, "debut")} />
        <Curseur nom="Fin" valeur={m.fin} defaut={m.fin} min={m.debut} max={m.fin + 2} pas={0.01} unite="s" surChange={(v) => maj({ fin: round(Math.max(v, m.debut + 0.02)) }, "fin")} />
      </Section>
      <button onClick={() => choisir({ type: "sous-titres" })}>Texte et style des sous-titres…</button>
    </>
  );
}

/** Toute la transcription en un texte : on corrige comme dans un document, puis « Appliquer ».
 *  Les mots gardent leur minutage ; un mot ajouté prend la place libre, un mot effacé disparaît. */
function TexteSousTitres({ mots, modifier, source }: { mots: { texte: string; debut: number; fin: number }[]; modifier: Modifier; source?: "voix" | "plans" }) {
  // montage par le texte : quand les mots viennent du son des plans, effacer un mot coupe aussi la vidéo
  const [couperVideo, setCouperVideo] = useState(true);
  const [bilan, setBilan] = useState<string | null>(null);
  const parLeTexte = source === "plans";
  // un retour à la ligne après chaque fin de phrase : le texte se lit comme un paragraphe
  const versTexte = (l: typeof mots) => l.map((m) => m.texte).join(" ").replace(/([.!?…]) /g, "$1\n");
  const origine = useMemo(() => versTexte(mots), [mots]);
  const [texte, setTexte] = useState(origine);
  const [base, setBase] = useState(origine);
  // les mots changent ailleurs (timeline, chat) : le texte suit, sauf si une correction est en cours
  if (origine !== base && texte === base) {
    setBase(origine);
    setTexte(origine);
  }
  const modifie = texte !== base;
  const id = useId();
  return (
    <Section
      titre="Texte (corriger la transcription)"
      actions={
        modifie ? (
          <>
            <button className="petit" onClick={() => setTexte(base)}>Annuler</button>
            <button
              className="petit principal"
              onClick={() => {
                const r = alignerTexte(mots, texte);
                const plages = parLeTexte && couperVideo ? plagesEffacees(mots, r.effaces) : [];
                modifier((p) => {
                  if (!p.sousTitres) return p;
                  const q = { ...p, sousTitres: { ...p.sousTitres, mots: r.mots } };
                  return plages.length ? couperPlages(q, plages) : q;
                }, `texte-st-${Date.now()}`);
                const s = plages.reduce((x, [a, b]) => x + b - a, 0);
                setBilan(plages.length ? `${plages.length} passage${plages.length > 1 ? "s" : ""} coupé${plages.length > 1 ? "s" : ""} dans la vidéo (${s.toFixed(1).replace(".", ",")} s en moins). Ctrl+Z pour revenir.` : null);
              }}
            >
              Appliquer
            </button>
          </>
        ) : undefined
      }
    >
      <label htmlFor={id} className="aide petite" style={{ display: "block", margin: "0 0 6px" }}>
        Corrige l&apos;orthographe, ajoute ou efface des mots, mets un *mot* entre étoiles pour l&apos;accent. Les minutages suivent.
      </label>
      <textarea id={id} className="texte-sous-titres" rows={7} value={texte} onChange={(e) => { setTexte(e.target.value); setBilan(null); }} spellCheck lang="fr" />
      {parLeTexte && (
        <label className="aide petite" style={{ display: "flex", gap: 6, alignItems: "center", margin: "6px 0 0" }}>
          <input type="checkbox" checked={couperVideo} onChange={(e) => setCouperVideo(e.target.checked)} />
          Montage par le texte : un passage effacé est aussi coupé dans la vidéo (les « euh », les reprises, les phrases ratées)
        </label>
      )}
      {bilan && <p className="aide petite" style={{ color: "var(--ok)" }}>{bilan}</p>}
    </Section>
  );
}

function ReglagesSousTitres({ projet, modifier, outils, occupe, alerteZones }: { projet: ProjetMontage; modifier: Modifier; outils: Outils; occupe: string | null; alerteZones?: string | null }) {
  const st = projet.sousTitres;
  const maj = (m: Partial<SousTitres>, cle: string) => modifier((p) => (p.sousTitres ? { ...p, sousTitres: { ...p.sousTitres, ...m } } : p), cle);
  const style = STYLES_SOUS_TITRES.find((s) => s.id === st?.style) ?? STYLES_SOUS_TITRES[0];
  return (
    <>
      <Section titre="Mots">
        <p className="aide petite">
          {st ? `${st.mots.length} mots horodatés${st.source === "plans" ? ", tirés du son des plans" : ", tirés de la voix (ils la suivent quand tu la décales)"}.` : "Pas encore de sous-titres."}{" "}
          Face caméra : transcris le son des plans. Voix off : transcris la piste Voix. Le moteur se choisit dans Réglages.
        </p>
        <div className="ligne">
          <button disabled={!projet.voix || Boolean(occupe)} onClick={() => outils.transcrire("voix")} title={projet.voix ? "" : "Ajoute d'abord une voix (onglet Médias)"}>Transcrire la voix</button>
          <button disabled={!projet.clips.some((c) => c.type === "video" && (c.volume ?? 1) > 0) || Boolean(occupe)} onClick={() => outils.transcrire("plans")}>Transcrire le son des plans</button>
          {st && (
            <>
              <button className="petit" onClick={() => modifier((p) => decalerMots(p, -0.05), "decaler")}>−0,05 s</button>
              <button className="petit" onClick={() => modifier((p) => decalerMots(p, 0.05), "decaler")}>+0,05 s</button>
            </>
          )}
        </div>
      </Section>
      {st && st.mots.length > 0 && <TexteSousTitres mots={st.mots} modifier={modifier} source={st.source} />}
      {st && (
        <Section titre="Style" actions={<button className="petit danger" onClick={() => modifier((p) => ({ ...p, sousTitres: undefined }), `suppr-st-${Date.now()}`)}>Retirer</button>}>
          <Reglage nom="Style">
            <select value={st.style} onChange={(e) => maj({ style: e.target.value, taille: undefined, y: undefined, couleur: undefined, accent: undefined, contour: undefined, police: undefined }, `style-${Date.now()}`)}>
              {CATEGORIES_STYLES.map((cat) => (
                <optgroup key={cat} label={cat}>
                  {STYLES_SOUS_TITRES.filter((s) => s.categorie === cat).map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}
                </optgroup>
              ))}
            </select>
          </Reglage>
          <p className="aide petite">{style.description}</p>
          {alerteZones && <p className="alerte-zones">{alerteZones}</p>}
          <Curseur nom="Hauteur" valeur={st.y} defaut={style.y} min={0.08} max={0.92} surChange={(v) => maj({ y: v }, "st-y")} />
          <Curseur nom="Taille" valeur={st.taille} defaut={style.taille} min={30} max={200} pas={1} unite="px" surChange={(v) => maj({ taille: v }, "st-taille")} />
          <Curseur nom="Mots par groupe" valeur={st.motsParGroupe} defaut={style.decoupe.maxMots} min={1} max={8} pas={1} surChange={(v) => maj({ motsParGroupe: v }, "st-groupe")} />
          <Reglage nom="Police">
            <select value={st.police ?? ""} onChange={(e) => maj({ police: e.target.value || undefined }, `st-police-${Date.now()}`)}>
              <option value="">Celle du style ({style.police})</option>
              {FAMILLES.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
            </select>
          </Reglage>
          <div className="reglage">
            <label>Couleurs</label>
            <span className="couleurs">
              <input type="color" title="Texte" value={st.couleur ?? style.couleurs.texte} onChange={(e) => maj({ couleur: e.target.value }, "st-couleur")} />
              <input type="color" title="Accent" value={st.accent ?? style.couleurs.motCle} onChange={(e) => maj({ accent: e.target.value }, "st-accent")} />
              <input type="color" title="Contour" value={st.contour ?? style.couleurs.contour ?? "#000000"} onChange={(e) => maj({ contour: e.target.value }, "st-contour")} />
              <span className="aide petite" style={{ margin: 0 }}>texte · accent · contour</span>
            </span>
          </div>
          <Reglage nom="Mots-clés">
            <input type="text" style={{ minWidth: 0 }} placeholder="vidéo, digital (mis en accent)" value={(st.motsCles ?? []).join(", ")} onChange={(e) => maj({ motsCles: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) }, "st-cles")} />
          </Reglage>
        </Section>
      )}
    </>
  );
}

// ------------------------------------------------------------------ sons

function ReglagesAudio({ projet, type, modifier, medias, t }: { projet: ProjetMontage; type: "voix" | "musique"; modifier: Modifier; medias: Media[]; t: number }) {
  const piste = projet[type];
  const maj = (m: Partial<PisteAudio>, cle: string) => modifier((p) => (p[type] ? { ...p, [type]: { ...p[type]!, ...m } } : p), `${type}-${cle}`);
  const sons = medias.filter((m) => m.type === "audio" && m.groupe !== "sfx");
  // durée réelle du fichier, pour borner « couper le début » et « garder »
  const [dureeFichier, setDureeFichier] = useState(0);
  const fichier = piste?.fichier;
  useEffect(() => {
    let vivant = true;
    if (fichier) dureeMedia(fichier, "audio").then((d) => vivant && setDureeFichier(d));
    return () => {
      vivant = false;
    };
  }, [fichier]);
  if (!piste)
    return (
      <Section titre={type === "voix" ? "Voix off" : "Musique"}>
        <p className="aide petite">Choisis un fichier son (ou dépose-le dans l&apos;onglet Médias).</p>
        <select aria-label="Fichier son" value="" onChange={(e) => e.target.value && modifier((p) => ({ ...p, [type]: { fichier: e.target.value, volume: type === "voix" ? 1 : 0.5, ...(type === "musique" ? { sousVoix: 0.2, fonduSortie: 0.8 } : {}) } }), `${type}-ajout-${Date.now()}`)}>
          <option value="">Choisir…</option>
          {sons.map((m) => <option key={m.chemin} value={m.chemin}>{m.chemin}</option>)}
        </select>
      </Section>
    );
  return (
    <Section titre={type === "voix" ? "Voix off" : "Musique"} actions={<button className="petit danger" onClick={() => modifier((p) => ({ ...p, [type]: undefined }), `${type}-suppr-${Date.now()}`)}>Retirer</button>}>
      <Reglage nom="Fichier">
        <select value={piste.fichier} onChange={(e) => maj({ fichier: e.target.value, entree: undefined, duree: undefined }, `fichier-${Date.now()}`)}>
          {!sons.some((m) => m.chemin === piste.fichier) && <option value={piste.fichier}>{piste.fichier}</option>}
          {sons.map((m) => <option key={m.chemin} value={m.chemin}>{m.chemin}</option>)}
        </select>
      </Reglage>
      <audio controls src={urlMedia(piste.fichier)} style={{ width: "100%", margin: "6px 0" }} />
      <BoutonNettoyer source={piste.fichier} modifier={modifier} />
      <Curseur nom="Commence à" valeur={piste.debut} defaut={0} min={0} max={Math.max(30, dureeProjetSans(projet) + 5)} unite="s" surChange={(v) => maj({ debut: round(v) }, "debut")} />
      <Curseur
        nom="Couper le début"
        valeur={piste.entree}
        defaut={0}
        min={0}
        max={Math.max(0.1, (dureeFichier || 60) - 0.2)}
        pas={0.05}
        unite="s"
        surChange={(v) => maj({ entree: v, duree: Math.min(piste.duree ?? (dureeFichier || 60), Math.max(0.1, (dureeFichier || 60) - v)) }, "entree")}
      />
      <Curseur
        nom="Garder"
        valeur={piste.duree}
        defaut={Math.max(0.1, (dureeFichier || 60) - (piste.entree ?? 0))}
        min={0.1}
        max={Math.max(0.2, (dureeFichier || 60) - (piste.entree ?? 0))}
        pas={0.05}
        unite="s"
        surChange={(v) => maj({ duree: v }, "duree")}
      />
      {dureeFichier > 0 && (
        <p className="aide petite">
          Fichier : {dureeFichier.toFixed(1).replace(".", ",")} s. Gardé : {(piste.duree ?? Math.max(0, dureeFichier - (piste.entree ?? 0))).toFixed(1).replace(".", ",")} s.
          {piste.duree || piste.entree ? " Double-clic sur un nom de réglage pour revenir au fichier entier." : " Tu peux aussi tirer les bords de la piste dans la timeline."}
        </p>
      )}
      <Curseur nom="Volume" valeur={piste.volume} defaut={1} min={0} max={1.5} surChange={(v) => maj({ volume: v }, "volume")} />
      {type === "musique" && (
        <Curseur nom="Sous la voix" valeur={piste.sousVoix ?? piste.volume} defaut={piste.volume ?? 1} min={0} max={1.5} surChange={(v) => maj({ sousVoix: v }, "sousVoix")} />
      )}
      <div className="section-titre" style={{ marginTop: 8 }}>
        <strong>Niveaux (images clés)</strong>
        <button
          className="petit"
          style={{ marginLeft: "auto" }}
          title="Pose un point de volume au curseur : baisse-le pour faire passer une phrase, remonte-le après"
          onClick={() => maj({ niveaux: [...(piste.niveaux ?? []).filter((n) => Math.abs(n.t - t) > 0.05), { t: round(t), v: 1 }].sort((a, b) => a.t - b.t) }, `niveau-${Date.now()}`)}
        >
          ◆ Point au curseur
        </button>
      </div>
      {(piste.niveaux ?? []).map((n, k) => (
        <div key={k} className="ligne niveau">
          <span className="petit-titre">◆ {n.t.toFixed(2).replace(".", ",")} s</span>
          <input type="range" min={0} max={1.5} step={0.01} value={n.v} aria-label={`Niveau à ${n.t.toFixed(1)} s`} onChange={(e) => maj({ niveaux: piste.niveaux!.map((x, q) => (q === k ? { ...x, v: Number(e.target.value) } : x)) }, `niveau-${k}`)} />
          <span className="aide petite" style={{ margin: 0 }}>{Math.round(n.v * 100)} %</span>
          <button className="petit danger" onClick={() => maj({ niveaux: piste.niveaux!.length > 1 ? piste.niveaux!.filter((_, q) => q !== k) : undefined }, `niveau-suppr-${Date.now()}`)} aria-label="Retirer ce point">×</button>
        </div>
      ))}
      {!(piste.niveaux ?? []).length && <p className="aide petite">Deux points suffisent pour une rampe : un à 100 % avant le passage, un à 20 % dedans.</p>}
      <Curseur nom="Fondu d'entrée" valeur={piste.fonduEntree} defaut={0} min={0} max={4} unite="s" surChange={(v) => maj({ fonduEntree: v }, "fe")} />
      <Curseur nom="Fondu de sortie" valeur={piste.fonduSortie} defaut={0} min={0} max={4} unite="s" surChange={(v) => maj({ fonduSortie: v }, "fs")} />
      {type === "musique" && <p className="aide petite">« Sous la voix » : volume de la musique pendant que la voix parle (elle remonte entre les phrases).</p>}
    </Section>
  );
}

function ReglagesBruitage({ projet, i, choisir, modifier, sons }: { projet: ProjetMontage; i: number; choisir: (r: RefM | null) => void; modifier: Modifier; sons: Son[] }) {
  const b = projet.bruitages![i];
  const maj = (m: Partial<typeof b>, cle: string) => modifier((p) => ({ ...p, bruitages: (p.bruitages ?? []).map((x, k) => (k === i ? { ...x, ...m } : x)) }), `${cle}-${b.id}`);
  const fichier = b.fichier ?? `sfx/${b.son}.wav`;
  return (
    <Section titre="Bruitage" actions={<button className="petit danger" onClick={() => { modifier((p) => ({ ...p, bruitages: (p.bruitages ?? []).filter((_, k) => k !== i) }), `suppr-b-${Date.now()}`); choisir(null); }}>Supprimer</button>}>
      <Reglage nom="Son">
        <select value={fichier} onChange={(e) => {
          const s = sons.find((x) => (x.fichier ?? `sfx/${x.son}.wav`) === e.target.value);
          if (s) maj({ son: s.son, fichier: s.fichier }, `son-${Date.now()}`);
        }}>
          {sons.map((s) => <option key={s.fichier ?? s.son} value={s.fichier ?? `sfx/${s.son}.wav`}>{s.nom}</option>)}
        </select>
      </Reglage>
      <audio controls src={urlMedia(fichier)} style={{ width: "100%", margin: "6px 0" }} />
      <Curseur nom="À" valeur={b.t} defaut={b.t} min={0} max={Math.max(b.t + 5, dureeProjetSans(projet))} unite="s" surChange={(v) => maj({ t: round(v) }, "t")} />
      <Curseur nom="Volume" valeur={b.volume} defaut={0.8} min={0} max={1.5} surChange={(v) => maj({ volume: v }, "volume")} />
    </Section>
  );
}

// ------------------------------------------------------------------ médias

/** Le dossier public/medias, tel que tu le ranges : un clic l'ouvre dans l'Explorateur,
 *  le Studio relit son contenu dès que tu reviens sur la fenêtre. */
function Medias({ projet, selection, choisir, modifier, t, medias, rechargerMedias, importer, sons, ouvrirVisionneuse }: {
  projet: ProjetMontage;
  selection: RefM | null;
  choisir: (r: RefM | null) => void;
  modifier: Modifier;
  t: number;
  medias: Media[];
  rechargerMedias: () => Promise<void>;
  importer: Importer;
  sons: Son[];
  ouvrirVisionneuse: (m: Media, plan?: number) => void;
}) {
  const [filtre, setFiltre] = useState<"tout" | "image" | "video" | "audio">("tout");
  const [dossier, setDossier] = useState<string>("tout");
  const [cherche, setCherche] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const apres = selection?.type === "clip" ? selection.index : null;
  const utilises = useMemo(() => new Set([...projet.clips.map((c) => c.source), projet.voix?.fichier, projet.musique?.fichier].filter(Boolean)), [projet]);

  const ouvrirDossier = async () => {
    const r = await fetch("/api/medias", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "ouvrir", dossier: dossier.startsWith("medias") ? dossier : "" }) })
      .then((x) => x.json())
      .catch(() => ({ ok: false, erreur: "le Studio ne répond pas" }));
    setInfo(r.ok ? `Dossier ouvert : ${r.dossier}. Range-y tes fichiers, ils apparaissent ici dès que tu reviens sur le Studio.` : `Impossible d'ouvrir le dossier : ${r.erreur}`);
  };

  const ajouter = async (m: Media) => {
    // une vidéo arrive entière : on la coupe ensuite (S, Q, W, ou « Couper les silences »)
    const duree = m.type === "video" ? Math.max(0.5, (await dureeMedia(m.chemin, "video")) || 4) : 3;
    const index = apres === null ? projet.clips.length : apres + 1;
    modifier((p) => ajouterClip(p, m.chemin, m.type as "image" | "video", duree, apres).projet, `ajout-${Date.now()}`);
    choisir({ type: "clip", index });
  };

  /** B-roll : posé au curseur, par-dessus, 4 s au plus (on l'ajuste ensuite). */
  const ajouterBroll = async (m: Media) => {
    const dureeFichier = m.type === "video" ? (await dureeMedia(m.chemin, "video")) || 4 : 4;
    const id = nouvelId("br", (projet.incrustations ?? []).map((x) => x.id));
    const index = (projet.incrustations ?? []).length;
    modifier((p) => ({ ...p, incrustations: [...(p.incrustations ?? []), { id, source: m.chemin, type: m.type as "video" | "image", debut: round(t), duree: round(Math.min(4, dureeFichier)), ...(m.type === "image" ? { cadrage: { zoomDebut: 1, zoomFin: 1.08 } } : {}) }] }), `broll-ajout-${Date.now()}`);
    choisir({ type: "incrustation", index });
  };

  const bruitageIci = (s: Son) => {
    const id = nouvelId("b", (projet.bruitages ?? []).map((b) => b.id));
    modifier((p) => ({ ...p, bruitages: [...(p.bruitages ?? []), { id, t: round(t), son: s.son, ...(s.fichier ? { fichier: s.fichier } : {}), volume: 0.8 }] }), `ajout-b-${Date.now()}`);
    choisir({ type: "bruitage", index: (projet.bruitages ?? []).length });
  };

  const sousDossiers = useMemo(() => [...new Set(medias.filter((m) => m.groupe === "medias" && m.dossier !== "medias" && m.dossier.startsWith("medias/")).map((m) => m.dossier))].sort(), [medias]);
  const q = cherche.trim().toLowerCase();
  const visibles = medias.filter(
    (m) =>
      m.groupe !== "sfx" &&
      (filtre === "tout" || m.type === filtre) &&
      (dossier === "tout" || (dossier === "exemples" ? m.groupe === "exemples" : m.dossier === dossier || m.dossier.startsWith(`${dossier}/`))) &&
      (!q || m.chemin.toLowerCase().includes(q)),
  );
  const mes = visibles.filter((m) => m.groupe === "medias");
  const exemples = visibles.filter((m) => m.groupe === "exemples");

  const carte = (m: Media) => (
    <div key={m.chemin} className={`media${utilises.has(m.chemin) ? " utilise" : ""}`}>
      <button className="media-ouvrir" onClick={() => ouvrirVisionneuse(m)} title="Ouvrir dans la visionneuse : regarder, marquer le passage (I/O), puis l'ajouter" aria-label={`Ouvrir ${m.chemin.split("/").pop()} dans la visionneuse`}>
        {m.type === "image" && <span className="media-vignette" style={{ backgroundImage: `url("${urlMedia(m.chemin)}")` }} />}
        {m.type === "video" && <video className="media-vignette" src={`${urlMedia(m.chemin)}#t=0.5`} preload="metadata" muted />}
        {m.type === "audio" && <span className="media-vignette son">♪</span>}
        <span className="media-lecture" aria-hidden="true">▶</span>
      </button>
      <div className="media-nom" title={`${m.chemin}${m.taille ? ` · ${poids(m.taille)}` : ""}`}>{m.chemin.split("/").pop()}</div>
      <div className="media-actions">
        {m.type !== "audio" ? (
          <>
            <button className="petit" onClick={() => ajouter(m)} aria-label={`Ajouter ${m.chemin.split("/").pop()} au montage`} title="À la suite des plans">+ Plan</button>
            <button className="petit" onClick={() => ajouterBroll(m)} aria-label={`Poser ${m.chemin.split("/").pop()} en B-roll au curseur`} title="Par-dessus, au curseur">+ B-roll</button>
          </>
        ) : (
          <>
            <button className="petit" onClick={() => { modifier((p) => ({ ...p, voix: { ...(p.voix ?? { volume: 1 }), fichier: m.chemin, entree: undefined, duree: undefined } }), `voix-${Date.now()}`); choisir({ type: "voix" }); }}>Voix</button>
            <button className="petit" onClick={() => { modifier((p) => ({ ...p, musique: { ...(p.musique ?? { volume: 0.5, sousVoix: 0.2, fonduSortie: 0.8 }), fichier: m.chemin, entree: undefined, duree: undefined } }), `musique-${Date.now()}`); choisir({ type: "musique" }); }}>Musique</button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      <div className="ligne">
        <button className="principal petit" onClick={ouvrirDossier} title="Ouvre public/medias dans l'Explorateur : range-y tes rushs, photos et sons">Ouvrir le dossier medias</button>
        <button className="petit" onClick={() => rechargerMedias()} title="Relire le dossier (fait tout seul quand tu reviens sur la fenêtre)">Rafraîchir</button>
        <label className="petit bouton-lien depot-bouton">
          <input type="file" multiple accept="video/*,image/*,audio/*" style={{ display: "none" }} onChange={(e) => { importer([...(e.target.files ?? [])], { dossier: dossier.startsWith("medias/") ? dossier.slice(7) : undefined }); e.target.value = ""; }} />
          Envoyer des fichiers…
        </label>
      </div>
      {info && <p className="aide petite">{info}</p>}
      <p className="aide petite">Glisse aussi des fichiers n&apos;importe où sur la page (ou sur la timeline pour les ajouter au montage). Ils sont rangés dans <code>public/medias</code>.</p>
      <div className="ligne">
        <input type="text" placeholder="Chercher un fichier…" aria-label="Chercher un média" value={cherche} onChange={(e) => setCherche(e.target.value)} style={{ minWidth: 0 }} />
        <select value={dossier} onChange={(e) => setDossier(e.target.value)} aria-label="Dossier">
          <option value="tout">Tous les dossiers</option>
          <option value="medias">medias (tout)</option>
          {sousDossiers.map((d) => <option key={d} value={d}>{d.replace(/^medias\//, "medias / ").replace(/\//g, " / ")}</option>)}
          <option value="exemples">Exemples du Studio</option>
        </select>
      </div>
      <div className="ligne" style={{ marginTop: 2 }}>
        {(["tout", "video", "image", "audio"] as const).map((f) => (
          <button key={f} className={`petit${filtre === f ? " actif" : ""}`} aria-pressed={filtre === f} onClick={() => setFiltre(f)}>
            {{ tout: "Tout", video: "Vidéos", image: "Photos", audio: "Sons" }[f]}
          </button>
        ))}
        <span className="aide petite" style={{ margin: 0 }}>{apres !== null ? `Les plans ajoutés vont après le clip ${apres + 1}.` : "Les plans ajoutés vont à la fin."}</span>
      </div>
      {mes.length === 0 && dossier !== "exemples" && (
        <p className="aide petite">
          Ton dossier medias est vide{q || filtre !== "tout" ? " pour ce filtre" : ""}. Clique « Ouvrir le dossier medias » et dépose-y tes rushs, ou glisse-les sur cette page.
        </p>
      )}
      {mes.length > 0 && <div className="medias">{mes.map(carte)}</div>}
      {exemples.length > 0 && (
        <details className="medias-exemples" open={dossier === "exemples" || mes.length === 0}>
          <summary>Exemples du Studio ({exemples.length})</summary>
          <div className="medias">{exemples.map(carte)}</div>
        </details>
      )}
      <div className="ligne">
        <a className="petit bouton-lien" href="/audio" target="_blank" rel="noreferrer" title="Chercher des sons, isoler une voix, transcrire — dans un onglet à part">
          Atelier son ↗
        </a>
        <span className="aide petite" style={{ margin: 0 }}>bibliothèque de bruitages, isoler une voix, transcrire</span>
      </div>
      <Section
        titre="Titres animés"
        actions={
          <button
            className="petit"
            onClick={() => {
              const id = nouvelId("t", (projet.titres ?? []).map((x) => x.id));
              modifier(
                (p) => ({ ...p, titres: [...(p.titres ?? []), { id, debut: round(t), fin: round(t + 3), texte: "Nouveau titre" }] }),
                `titre-ajout-${Date.now()}`,
              );
              choisir({ type: "titre", index: (projet.titres ?? []).length });
            }}
          >
            + Titre au curseur (T)
          </button>
        }
      >
        {(projet.titres ?? []).length === 0 ? (
          <p className="aide petite">Aucun titre. C&apos;est ce qui transforme un montage nu en montage animé : cartons, bas de casse, mentions.</p>
        ) : (
          <div className="moteur-choix">
            {(projet.titres ?? []).map((x, k) => (
              <button key={x.id} onClick={() => choisir({ type: "titre", index: k })} title={x.texte}>
                {x.texte.replace(/\*/g, "").replace(/\s+/g, " ").trim().slice(0, 24) || `Titre ${k + 1}`}
              </button>
            ))}
          </div>
        )}
      </Section>
      <Section titre={`Bruitages (ajoutés au curseur, ${t.toFixed(2).replace(".", ",")} s)`}>
        <div className="sons">
          {sons.map((s) => (
            <button key={s.fichier ?? s.son} className="petit" onClick={() => bruitageIci(s)} title={s.fichier ?? `sfx/${s.son}.wav`}>
              + {s.nom}
            </button>
          ))}
        </div>
        <p className="aide petite">D&apos;autres sons : page Audio (Openverse, earshot, ElevenLabs). Ils arrivent ici une fois dans la bibliothèque.</p>
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ moteur (dans l'éditeur)

/** Les looks, styles et transitions du moteur, appliqués d'un clic au projet ouvert.
 *  La planche complète avec aperçu isolé reste sur la page /moteur. */
function Moteur({ projet, selection, choisir, modifier }: {
  projet: ProjetMontage;
  selection: RefM | null;
  choisir: (r: RefM | null) => void;
  modifier: Modifier;
}) {
  const [vue, setVue] = useState<"looks" | "sous-titres" | "transitions">("looks");
  const [cherche, setCherche] = useState("");

  const lookActuel = projet.etalonnage?.look ?? null;
  const styleActuel = projet.sousTitres?.style;
  // la transition visée : celle choisie, sinon celle du plan choisi
  const iTransition = selection?.type === "transition" ? selection.index : selection?.type === "clip" ? selection.index : null;
  const transitionActuelle = iTransition !== null ? projet.clips[iTransition]?.transition?.type : undefined;

  const poserLook = (id: string | null) =>
    modifier((p) => ({ ...p, etalonnage: { ...(p.etalonnage ?? { intensite: 1 }), look: id } }), `look-${Date.now()}`);
  const poserStyle = (id: string) =>
    modifier((p) => (p.sousTitres ? { ...p, sousTitres: { ...p.sousTitres, style: id } } : p), `style-${Date.now()}`);
  const poserTransition = (nom: string) => {
    if (iTransition === null) return;
    modifier(
      (p) => ({
        ...p,
        clips: p.clips.map((c, k) =>
          k === iTransition ? { ...c, transition: nom === "Coupe" ? undefined : { type: nom, duree: c.transition?.duree ?? 0.6 } } : c,
        ),
      }),
      `transition-${Date.now()}`,
    );
    choisir({ type: "transition", index: iTransition });
  };

  const q = cherche.trim().toLowerCase();
  const transitions = ["Coupe", ...NOMS_TRANSITIONS].filter((n) => !q || n.toLowerCase().includes(q));

  return (
    <>
      <div className="ligne">
        {(["looks", "sous-titres", "transitions"] as const).map((v) => (
          <button key={v} className={`petit${vue === v ? " actif" : ""}`} onClick={() => setVue(v)}>
            {{ looks: `Looks (${LOOKS.length})`, "sous-titres": `Sous-titres (${STYLES_SOUS_TITRES.length})`, transitions: `Transitions (${NOMS_TRANSITIONS.length})` }[v]}
          </button>
        ))}
        <a className="petit bouton-lien" href="/moteur" target="_blank" rel="noreferrer" style={{ marginLeft: "auto" }} title="La planche complète, avec aperçu sur une image d'exemple">
          Planche ↗
        </a>
      </div>

      {vue === "looks" && (
        <>
          <p className="aide petite">Appliqué tout de suite à l&apos;ensemble du film. L&apos;intensité se règle dans l&apos;onglet Réglages.</p>
          <div className="moteur-choix">
            <button className={lookActuel === null ? "actif" : ""} onClick={() => poserLook(null)}>Aucun</button>
            {LOOKS.map((l) => (
              <button key={l.id} className={l.id === lookActuel ? "actif" : ""} onClick={() => poserLook(l.id)} title={l.description}>
                <span className="num">{l.numero}</span> {l.nom}
              </button>
            ))}
          </div>
        </>
      )}

      {vue === "sous-titres" &&
        (projet.sousTitres ? (
          <>
            <p className="aide petite">Change le style de tous les sous-titres du film.</p>
            <div className="moteur-choix">
              {STYLES_SOUS_TITRES.map((s) => (
                <button key={s.id} className={s.id === styleActuel ? "actif" : ""} onClick={() => poserStyle(s.id)} title={s.description}>
                  {s.nom}
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="aide">Pas encore de sous-titres. Transcris la voix depuis l&apos;onglet Réglages (élément « Voix off ») pour en obtenir.</p>
        ))}

      {vue === "transitions" &&
        (iTransition === null ? (
          <p className="aide">Choisis d&apos;abord une transition ou le plan qui la précède, dans la timeline ou dans l&apos;aperçu.</p>
        ) : (
          <>
            <p className="aide petite">
              S&apos;applique à la transition après le plan {iTransition + 1}
              {transitionActuelle ? ` (actuellement ${transitionActuelle})` : " (aucune pour l'instant)"}.
            </p>
            <div className="ligne">
              <input type="text" placeholder="Chercher (warp, zoom, glitch…)" value={cherche} onChange={(e) => setCherche(e.target.value)} style={{ minWidth: 0 }} />
              {cherche && <button className="petit" onClick={() => setCherche("")}>Effacer</button>}
            </div>
            <div className="moteur-choix">
              {transitions.map((n) => (
                <button key={n} className={n === (transitionActuelle ?? "Coupe") ? "actif" : ""} onClick={() => poserTransition(n)}>{n}</button>
              ))}
              {transitions.length === 0 && <p className="aide petite">Aucune transition de ce nom.</p>}
            </div>
          </>
        ))}
    </>
  );
}

// ------------------------------------------------------------------ titres animés

const POSITIONS = [
  { id: "haut", nom: "En haut" },
  { id: "centre", nom: "Au centre" },
  { id: "bas", nom: "En bas" },
] as const;
const STYLES_TITRE = [
  { id: "carte", nom: "Carte", quoi: "panneau sombre derrière le texte" },
  { id: "bandeau", nom: "Bandeau", quoi: "barre avec un trait de couleur à gauche" },
  { id: "nu", nom: "Nu", quoi: "texte seul avec une ombre portée" },
] as const;
const ANIMATIONS_TITRE = [
  { id: "ressort", nom: "Ressort" },
  { id: "fondu", nom: "Fondu" },
  { id: "glisse", nom: "Glissé" },
  { id: "machine", nom: "Machine à écrire" },
] as const;
const POLICES_TITRE = FAMILLES;
const Y_POSITION = { haut: 0.18, centre: 0.5, bas: 0.78 } as const;
/** Préréglages : des titres déjà composés, qu'on ajuste ensuite. */
const PRESETS_TITRE: { nom: string; quoi: string; reglages: Partial<TitreMontage> }[] = [
  { nom: "Accroche", quoi: "gros texte au centre, qui rebondit : les 2 premières secondes", reglages: { style: "nu", position: "centre", y: undefined, animation: "ressort", police: "Anton", taille: 1.5 } },
  { nom: "Bas de casse", quoi: "nom et fonction en bas, barre colorée", reglages: { style: "bandeau", position: "bas", y: undefined, animation: "glisse", police: "Montserrat", taille: 0.8 } },
  { nom: "Carton", quoi: "panneau au centre, entre deux parties", reglages: { style: "carte", position: "centre", y: undefined, animation: "fondu", police: "Montserrat", taille: 1 } },
  { nom: "Chiffre", quoi: "un chiffre énorme, tapé lettre par lettre", reglages: { style: "nu", position: "centre", y: undefined, animation: "machine", police: "Bebas Neue", taille: 2 } },
  { nom: "Question", quoi: "texte en haut, sous la zone des pseudos", reglages: { style: "carte", position: "haut", y: undefined, animation: "glisse", police: "Poppins", taille: 0.9 } },
];

function ReglagesTitre({ projet, i, choisir, modifier }: { projet: ProjetMontage; i: number; choisir: (r: RefM | null) => void; modifier: Modifier }) {
  const t = projet.titres![i];
  const maj = (m: Partial<TitreMontage>, cle: string) =>
    modifier((p) => ({ ...p, titres: (p.titres ?? []).map((x, k) => (k === i ? { ...x, ...m } : x)) }), `titre-${i}-${cle}`);
  return (
    <>
      <Section
        titre={`Titre ${i + 1}`}
        actions={
          <button
            className="petit danger"
            onClick={() => {
              modifier((p) => ({ ...p, titres: (p.titres ?? []).filter((_, k) => k !== i) }), `titre-suppr-${Date.now()}`);
              choisir(null);
            }}
          >
            Supprimer
          </button>
        }
      >
        <div className="ligne" style={{ marginBottom: 8 }}>
          <span className="aide petite" style={{ margin: 0 }}>Préréglages :</span>
          {PRESETS_TITRE.map((x) => (
            <button key={x.nom} className="petit" title={x.quoi} onClick={() => maj(x.reglages, `preset-${Date.now()}`)}>{x.nom}</button>
          ))}
        </div>
        <Reglage nom="Surtitre">
          <input type="text" value={t.surtitre ?? ""} placeholder="facultatif, en petites capitales" onChange={(e) => maj({ surtitre: e.target.value || undefined }, "surtitre")} />
        </Reglage>
        <Reglage nom="Texte" classe="haut">
          <ChampAccent long rows={3} valeur={t.texte} surChange={(v) => maj({ texte: v }, "texte")} placeholder={"Une ligne\nUne autre, avec un mot en couleur (bouton Accent)"} />
        </Reglage>
        <p className="aide petite">Retour à la ligne = nouvelle ligne. Sélectionne un mot puis « ★ Accent » : il prend la couleur d&apos;accent.</p>
      </Section>

      <Section titre="Quand">
        <Curseur nom="Début" valeur={t.debut} defaut={t.debut} min={0} max={Math.max(t.fin, 2)} pas={0.05} unite="s" surChange={(v) => maj({ debut: round(Math.min(v, t.fin - 0.2)) }, "debut")} />
        <Curseur nom="Fin" valeur={t.fin} defaut={t.fin} min={t.debut} max={t.fin + 8} pas={0.05} unite="s" surChange={(v) => maj({ fin: round(Math.max(v, t.debut + 0.2)) }, "fin")} />
      </Section>

      <Section titre="Allure">
        <Reglage nom="Style">
          <select value={t.style ?? "carte"} onChange={(e) => maj({ style: e.target.value as TitreMontage["style"] }, "style")}>
            {STYLES_TITRE.map((x) => <option key={x.id} value={x.id}>{x.nom} — {x.quoi}</option>)}
          </select>
        </Reglage>
        <Reglage nom="Position">
          <select value={typeof t.y === "number" ? "libre" : t.position ?? "centre"} onChange={(e) => e.target.value === "libre" ? maj({ y: Y_POSITION[t.position ?? "centre"] }, "position") : maj({ position: e.target.value as TitreMontage["position"], y: undefined }, "position")}>
            {POSITIONS.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
            <option value="libre">Libre (réglage fin)</option>
          </select>
        </Reglage>
        {typeof t.y === "number" && <Curseur nom="Hauteur" valeur={t.y} defaut={0.5} min={0.04} max={0.96} surChange={(v) => maj({ y: round(v) }, "y")} />}
        <Reglage nom="Animation">
          <select value={t.animation ?? "ressort"} onChange={(e) => maj({ animation: e.target.value as TitreMontage["animation"] }, "animation")}>
            {ANIMATIONS_TITRE.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
          </select>
        </Reglage>
        <Reglage nom="Police">
          <select value={t.police ?? "Montserrat"} onChange={(e) => maj({ police: e.target.value }, "police")}>
            {POLICES_TITRE.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
          </select>
        </Reglage>
        <Curseur nom="Taille" valeur={t.taille} defaut={1} min={0.4} max={2.2} pas={0.05} surChange={(v) => maj({ taille: v }, "taille")} />
        <div className="reglage">
          <label>Couleurs</label>
          <span className="couleurs">
            <input type="color" aria-label="Couleur du texte" title="Texte" value={t.couleur ?? "#ffffff"} onChange={(e) => maj({ couleur: e.target.value }, "couleur")} />
            <input type="color" aria-label="Couleur d'accent" title="Accent" value={t.accent ?? "#ffcf3f"} onChange={(e) => maj({ accent: e.target.value }, "accent")} />
            <span className="aide petite" style={{ margin: 0 }}>texte · accent</span>
          </span>
        </div>
      </Section>
    </>
  );
}
