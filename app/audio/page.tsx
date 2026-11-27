"use client";
import { useEffect, useState } from "react";
import { Entete } from "../Entete";
import { outil, televerser } from "../../lib/client";
import { urlMedia } from "../../lib/url";
import { etiquette, useInstalles, type Installes } from "../composants/installes";

type Son = { id: string; nom?: string; fichier: string; duree: number; provenance: string; licence: string; auteur?: string; creditRequis?: boolean; commercial?: boolean };
type Resultat = { id: string; titre: string; auteur: string; licence: string; duree: number; source: string; ecoute: string; page: string; commercial: boolean; creditRequis: boolean };
type Confirmation = { action: string; cout: string; lancer: () => Promise<void> } | null;
type Msg = { t: string; err?: boolean } | null;

const pub = (chemin: string) => urlMedia(chemin.replace(/\\/g, "/").replace(/^public\//, ""));

/** Choix d'un fichier, au style du Studio (le champ natif du navigateur n'allait avec rien). */
function ChoixFichier({ f, setF }: { f: File | null; setF: (f: File | null) => void }) {
  return (
    <label className="bouton-lien" style={{ cursor: "pointer", maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
      <input type="file" accept="audio/*,video/*" style={{ display: "none" }} onChange={(e) => setF(e.target.files?.[0] ?? null)} />
      {f ? f.name : "Choisir un fichier…"}
    </label>
  );
}

export default function Audio() {
  const [biblio, setBiblio] = useState<Son[]>([]);
  const [confirmation, setConfirmation] = useState<Confirmation>(null);
  const [moteurs, setMoteurs] = useState({ bruitages: "earshot", separation: "local", transcription: "local", commercial: true, cle: false });
  const inst = useInstalles();

  const recharger = () => outil<Son[]>("sons", ["liste"]).then((r) => Array.isArray(r.json) && setBiblio(r.json));
  useEffect(() => {
    recharger();
    fetch("/api/reglages").then((x) => x.json()).then((r) =>
      setMoteurs({ bruitages: r.bruitages.moteur, separation: r.separation.moteur, transcription: r.transcription.moteur, commercial: r.openverse.usageCommercial, cle: r.elevenlabs.cleDefinie }),
    );
  }, []);

  /** Lance une action ElevenLabs : d'abord sans --confirmer pour afficher le coût, puis pour de vrai. */
  const payant = async (outilNom: string, args: string[], action: string, apres: (json: Record<string, unknown>) => Promise<void> | void, setMsg: (m: Msg) => void) => {
    const essai = await outil<Record<string, unknown>>(outilNom, args);
    if (essai.json?.confirmation_requise) {
      setConfirmation({
        action,
        cout: String(essai.json.cout_estime),
        lancer: async () => {
          setConfirmation(null);
          setMsg({ t: "Génération en cours…" });
          const r = await outil<Record<string, unknown>>(outilNom, [...args, "--confirmer"]);
          if (r.code !== 0 || r.json?.ok === false) return setMsg({ t: String(r.json?.erreur ?? r.texte), err: true });
          await apres(r.json);
        },
      });
      return;
    }
    if (essai.code !== 0 || essai.json?.ok === false) return setMsg({ t: String(essai.json?.erreur ?? essai.texte), err: true });
    await apres(essai.json);
  };

  return (
    <main className="page">
      <Entete titre="Son" />
      {confirmation && (
        <div className="carte confirmer" style={{ position: "sticky", top: 10, zIndex: 5 }}>
          <strong>{confirmation.action}</strong> consomme des crédits ElevenLabs : {confirmation.cout}.
          <div className="ligne" style={{ marginTop: 10, marginBottom: 0 }}>
            <button className="principal" onClick={confirmation.lancer}>Confirmer</button>
            <button onClick={() => setConfirmation(null)}>Annuler</button>
          </div>
        </div>
      )}
      <Recherche commercialParDefaut={moteurs.commercial} onAjout={recharger} />
      <Fabriquer moteurDefaut={moteurs.bruitages} cle={moteurs.cle} payant={payant} onAjout={recharger} />
      <Isoler moteurDefaut={moteurs.separation} cle={moteurs.cle} payant={payant} inst={inst} />
      <Transcrire moteurDefaut={moteurs.transcription} cle={moteurs.cle} payant={payant} inst={inst} />
      <Bibliotheque sons={biblio} />
    </main>
  );
}

type Payant = (o: string, a: string[], action: string, apres: (j: Record<string, unknown>) => Promise<void> | void, setMsg: (m: Msg) => void) => Promise<void>;

function Recherche({ commercialParDefaut, onAjout }: { commercialParDefaut: boolean; onAjout: () => void }) {
  const [q, setQ] = useState("");
  const [commercial, setCommercial] = useState(commercialParDefaut);
  const [res, setRes] = useState<Resultat[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  useEffect(() => setCommercial(commercialParDefaut), [commercialParDefaut]);
  const chercher = async () => {
    setMsg({ t: "Recherche sur Openverse…" });
    const r = await outil<Resultat[]>("sons", ["chercher", q, "--max", "20", ...(commercial ? ["--commercial"] : [])]);
    if (!Array.isArray(r.json)) return setMsg({ t: r.texte, err: true });
    setRes(r.json);
    setMsg(r.json.length ? null : { t: "Aucun résultat. Essaie en anglais (whoosh, swoosh, impact, click, riser…)." });
  };
  return (
    <section className="carte">
      <h2>Chercher des sons libres</h2>
      <p className="aide">Openverse : plus de 5 millions de sons sous licence libre (Freesound, Wikimedia…). Les mots-clés en anglais donnent plus de résultats.</p>
      <div className="ligne">
        <input type="text" value={q} placeholder="whoosh, impact, pluie, foule…" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && q && chercher()} />
        <button className="principal" disabled={!q} onClick={chercher}>Chercher</button>
        <label><input type="checkbox" checked={commercial} onChange={(e) => setCommercial(e.target.checked)} /> Usage commercial</label>
      </div>
      {msg && <div className={`message ${msg.err ? "erreur" : ""}`}>{msg.t}</div>}
      <div className="resultats">
        {res.map((s) => (
          <div className="resultat" key={s.id}>
            <div>
              <div className="titre">{s.titre}</div>
              <div className="meta">
                {s.auteur} · {s.source} · {s.duree ? `${s.duree.toFixed(1)} s · ` : ""}
                <span className={`badge ${s.creditRequis ? "alerte" : "ok"}`}>{s.licence}{s.creditRequis ? " · créditer l'auteur" : ""}</span>
              </div>
              <audio controls preload="none" src={s.ecoute} />
            </div>
            <button
              onClick={async () => {
                const r = await outil("sons", ["telecharger", s.id]);
                if (r.code === 0) { onAjout(); setMsg({ t: `« ${s.titre} » ajouté à ta bibliothèque.` }); } else setMsg({ t: r.texte, err: true });
              }}
            >
              Ajouter
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function Fabriquer({ moteurDefaut, cle, payant, onAjout }: { moteurDefaut: string; cle: boolean; payant: Payant; onAjout: () => void }) {
  const [texte, setTexte] = useState("");
  const [duree, setDuree] = useState("");
  const [moteur, setMoteur] = useState(moteurDefaut);
  const [msg, setMsg] = useState<Msg>(null);
  useEffect(() => setMoteur(moteurDefaut), [moteurDefaut]);
  const lancer = async () => {
    if (moteur === "earshot") {
      setMsg({ t: "earshot fabrique le son…" });
      const r = await outil<{ rapport?: string }>("sons", ["fabriquer", texte, ...(duree ? ["--duree", duree] : [])]);
      if (r.code !== 0) return setMsg({ t: r.texte, err: true });
      onAjout();
      return setMsg({ t: `Ajouté à ta bibliothèque. ${r.json?.rapport ?? ""}` });
    }
    const chemin = await outil<{ chemin: string }>("sons", ["chemin-libre", texte, "--ext", ".mp3"]);
    const sortie = chemin.json.chemin;
    await payant("elevenlabs", ["bruitage", texte, "-o", sortie, ...(duree ? ["--duree", duree] : [])], "Ce bruitage", async () => {
      await outil("sons", ["enregistrer", sortie, "--demande", texte]);
      onAjout();
      setMsg({ t: "Bruitage ElevenLabs ajouté à ta bibliothèque." });
    }, setMsg);
  };
  return (
    <section className="carte">
      <h2>Fabriquer un bruitage</h2>
      <p className="aide">Décris le son. earshot le fabrique gratuitement sur ta machine (en anglais, c'est plus précis) ; ElevenLabs génère un son réaliste contre des crédits.</p>
      <div className="ligne">
        <input type="text" value={texte} placeholder="a fast airy whoosh, a soft success chime, wooden door creak…" onChange={(e) => setTexte(e.target.value)} />
        <input type="number" style={{ width: 90 }} placeholder="durée s" value={duree} onChange={(e) => setDuree(e.target.value)} />
        <select value={moteur} onChange={(e) => setMoteur(e.target.value)}>
          <option value="earshot">earshot (gratuit)</option>
          <option value="elevenlabs" disabled={!cle}>ElevenLabs{cle ? "" : " (ajoute ta clé)"}</option>
        </select>
        <button className="principal" disabled={!texte} onClick={lancer}>Fabriquer</button>
      </div>
      {msg && <div className={`message ${msg.err ? "erreur" : ""}`}>{msg.t}</div>}
    </section>
  );
}

function Isoler({ moteurDefaut, cle, payant, inst }: { moteurDefaut: string; cle: boolean; payant: Payant; inst: Installes | null }) {
  const [f, setF] = useState<File | null>(null);
  const [moteur, setMoteur] = useState(moteurDefaut);
  const demucsAbsent = inst?.modules.demucs === false;
  useEffect(() => {
    if (demucsAbsent && moteur === "local" && cle) setMoteur("elevenlabs");
  }, [demucsAbsent, moteur, cle]);
  const impossible = (moteur === "local" && demucsAbsent) || (moteur === "elevenlabs" && !cle);
  const [msg, setMsg] = useState<Msg>(null);
  const [sorties, setSorties] = useState<string[]>([]);
  useEffect(() => setMoteur(moteurDefaut), [moteurDefaut]);
  const lancer = async () => {
    if (!f) return;
    setMsg({ t: "Envoi du fichier…" });
    const up = await televerser(f);
    const dossier = up.disque.replace(/\.[^.]+$/, "") + "-separe";
    if (moteur === "local") {
      setMsg({ t: "Demucs sépare la voix et le reste (quelques minutes sans carte graphique)…" });
      const r = await outil<{ pistes?: string[]; ok?: boolean }>("montage", ["separer", up.disque, "-o", dossier]);
      if (r.code !== 0) return setMsg({ t: r.texte, err: true });
      setSorties(r.json?.pistes ?? []);
      return setMsg({ t: "Séparation terminée." });
    }
    await payant("montage", ["separer", up.disque, "-o", dossier, "--moteur", "elevenlabs"], "Isoler la voix", () => {
      setSorties([`${dossier}/voix.mp3`]);
      setMsg({ t: "Voix isolée, bruit de fond retiré." });
    }, setMsg);
  };
  return (
    <section className="carte">
      <h2>Isoler la voix</h2>
      <p className="aide">Retire la musique et le bruit d'un rush. Demucs (local) sépare voix et accompagnement ; ElevenLabs Voice Isolator nettoie la parole.</p>
      <div className="ligne">
        <ChoixFichier f={f} setF={setF} />
        <select value={moteur} onChange={(e) => setMoteur(e.target.value)}>
          <option value="local" disabled={demucsAbsent}>{etiquette("Demucs (gratuit)", inst?.modules.demucs, "demucs")}</option>
          <option value="elevenlabs" disabled={!cle}>ElevenLabs{cle ? "" : " (ajoute ta clé dans Réglages)"}</option>
        </select>
        <button className="principal" disabled={!f || impossible} onClick={lancer}>Isoler</button>
      </div>
      {impossible && (
        <p className="aide petite">
          {demucsAbsent ? "Demucs n'est pas installé sur cette machine (pip install demucs, de préférence avec une carte NVIDIA)." : ""}
          {!cle ? " Ou ajoute une clé ElevenLabs dans Réglages pour utiliser Voice Isolator." : ""}
        </p>
      )}
      {msg && <div className={`message ${msg.err ? "erreur" : ""}`}>{msg.t}</div>}
      {sorties.map((s) => <div key={s} className="ligne"><audio controls src={pub(s)} /><span className="meta">{s}</span></div>)}
    </section>
  );
}

function Transcrire({ moteurDefaut, cle, payant, inst }: { moteurDefaut: string; cle: boolean; payant: Payant; inst: Installes | null }) {
  const [f, setF] = useState<File | null>(null);
  const [moteur, setMoteur] = useState(moteurDefaut);
  const [msg, setMsg] = useState<Msg>(null);
  const [mots, setMots] = useState<{ texte: string; debut: number }[]>([]);
  useEffect(() => setMoteur(moteurDefaut), [moteurDefaut]);
  const lancer = async () => {
    if (!f) return;
    setMsg({ t: "Envoi du fichier…" });
    const up = await televerser(f);
    const sortie = up.disque.replace(/\.[^.]+$/, "") + ".mots.json";
    const lire = async () => {
      const r = await fetch(pub(sortie));
      setMots(await r.json());
      setMsg({ t: `Transcription enregistrée : ${sortie}` });
    };
    if (moteur === "elevenlabs") return payant("transcrire", [up.disque, "-o", sortie, "--moteur", "elevenlabs"], "La transcription", lire, setMsg);
    setMsg({ t: "Transcription locale en cours…" });
    const r = await outil("transcrire", [up.disque, "-o", sortie, "--moteur", moteur]);
    if (r.code !== 0) return setMsg({ t: r.texte, err: true });
    await lire();
  };
  return (
    <section className="carte">
      <h2>Transcrire au mot</h2>
      <p className="aide">Pour les sous-titres animés, et pour que le chat puisse couper « la phrase où il dit… ».</p>
      <div className="ligne">
        <ChoixFichier f={f} setF={setF} />
        <select value={moteur} onChange={(e) => setMoteur(e.target.value)}>
          <option value="local" disabled={inst?.modules.faster_whisper === false}>{etiquette("Local (gratuit)", inst?.modules.faster_whisper, "faster_whisper")}</option>
          <option value="whisperx" disabled={inst?.modules.whisperx === false}>{etiquette("WhisperX (carte NVIDIA)", inst?.modules.whisperx, "whisperx")}</option>
          <option value="elevenlabs" disabled={!cle}>ElevenLabs Scribe{cle ? "" : " (ajoute ta clé)"}</option>
        </select>
        <button className="principal" disabled={!f} onClick={lancer}>Transcrire</button>
      </div>
      {msg && <div className={`message ${msg.err ? "erreur" : ""}`}>{msg.t}</div>}
      {mots.length > 0 && (
        <p style={{ lineHeight: 1.9 }}>
          {mots.map((m, i) => <span key={i} title={`${m.debut.toFixed(2)} s`} style={{ marginRight: 6 }}>{m.texte}</span>)}
        </p>
      )}
    </section>
  );
}

function Bibliotheque({ sons }: { sons: Son[] }) {
  const [credits, setCredits] = useState("");
  return (
    <section className="carte">
      <h2>Ma bibliothèque ({sons.length})</h2>
      <p className="aide">Chaque son garde sa provenance et sa licence. Utilise-les dans un projet avec leur chemin (sfx/bibliotheque/…).</p>
      <div className="resultats">
        {sons.map((s) => (
          <div className="resultat" key={s.id}>
            <div>
              <div className="titre">{s.nom ?? s.id}</div>
              <div className="meta">
                {s.provenance} · {s.duree?.toFixed(2)} s · {s.fichier} ·{" "}
                <span className={`badge ${s.creditRequis ? "alerte" : "ok"}`}>{s.licence}{s.creditRequis ? " · à créditer" : ""}</span>
              </div>
            </div>
            <audio controls preload="none" src={`/${s.fichier}`} />
          </div>
        ))}
      </div>
      <div className="ligne" style={{ marginTop: 12 }}>
        <button onClick={async () => setCredits((await outil("sons", ["credits"])).texte)}>Crédits à mettre en description</button>
      </div>
      {credits && <div className="message">{credits}</div>}
    </section>
  );
}
