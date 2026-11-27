"use client";
import { useEffect, useState } from "react";
import { Entete } from "../Entete";
import { outil } from "../../lib/client";
import { TAILLES_WHISPER, etiquette, useInstalles } from "../composants/installes";

type R = {
  elevenlabs: { cle: string; cleDefinie: boolean; voixParDefaut: string; modeleVoix: string; modeleTranscription: string };
  transcription: { moteur: string; modeleLocal: string; langue: string };
  separation: { moteur: string };
  bruitages: { moteur: string };
  openverse: { usageCommercial: boolean };
};
type Voix = { id: string; nom: string; categorie: string };

export default function Reglages() {
  const [r, setR] = useState<R | null>(null);
  const [cle, setCle] = useState("");
  const [msg, setMsg] = useState<{ t: string; err?: boolean } | null>(null);
  const [voix, setVoix] = useState<Voix[]>([]);
  // relu à chaque visite : on vient peut-être d'installer un moteur
  const inst = useInstalles(true);

  const charger = () => fetch("/api/reglages").then((x) => x.json()).then(setR);
  useEffect(() => { charger(); }, []);

  const enregistrer = async (maj: Record<string, unknown>) => {
    const res = await fetch("/api/reglages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(maj) });
    if (res.ok) { await charger(); setMsg({ t: "Enregistré." }); }
  };

  const tester = async () => {
    setMsg({ t: "Connexion à ElevenLabs…" });
    const c = await outil<{ forfait?: string; restants?: number; limite?: number; erreur?: string }>("elevenlabs", ["credits"]);
    if (c.code !== 0 || !c.json || "erreur" in c.json) return setMsg({ t: c.json?.erreur ?? c.texte, err: true });
    setMsg({ t: `Clé valide. Forfait ${c.json.forfait} · ${c.json.restants?.toLocaleString("fr-FR")} crédits restants sur ${c.json.limite?.toLocaleString("fr-FR")}.` });
    const v = await outil<Voix[]>("elevenlabs", ["voix-liste"]);
    if (Array.isArray(v.json)) setVoix(v.json);
  };

  if (!r) return <main className="page"><Entete titre="Réglages" /></main>;
  return (
    <main className="page">
      <Entete titre="Réglages" />

      <section className="carte">
        <h2>ElevenLabs</h2>
        <p className="aide">La clé reste sur ton ordinateur (fichier .studio/reglages.json, exclu de git). Elle débloque : isoler une voix, bruitages IA, voix off, musique, transcription Scribe. Chaque génération payante te demande une confirmation avec le coût estimé.</p>
        <div className="ligne">
          <input type="password" placeholder={r.elevenlabs.cleDefinie ? `Clé enregistrée (${r.elevenlabs.cle})` : "Colle ta clé API ElevenLabs"} value={cle} onChange={(e) => setCle(e.target.value)} />
          <button className="principal" disabled={!cle} onClick={async () => { await enregistrer({ elevenlabs: { cle } }); setCle(""); }}>Enregistrer</button>
          {r.elevenlabs.cleDefinie && <button onClick={tester}>Tester la clé</button>}
          {r.elevenlabs.cleDefinie && <button onClick={() => enregistrer({ elevenlabs: { cle: "" } })}>Retirer</button>}
          <span className={`badge ${r.elevenlabs.cleDefinie ? "ok" : ""}`}>{r.elevenlabs.cleDefinie ? "Connectée" : "Non connectée"}</span>
        </div>
        <div className="ligne">
          <label>Voix par défaut</label>
          {voix.length ? (
            <select value={r.elevenlabs.voixParDefaut} onChange={(e) => enregistrer({ elevenlabs: { voixParDefaut: e.target.value } })}>
              <option value="">Choisir…</option>
              {voix.map((v) => <option key={v.id} value={v.id}>{v.nom} ({v.categorie})</option>)}
            </select>
          ) : (
            <span className="badge">{r.elevenlabs.voixParDefaut || "Teste la clé pour charger tes voix"}</span>
          )}
          <label>Modèle voix</label>
          <select value={r.elevenlabs.modeleVoix} onChange={(e) => enregistrer({ elevenlabs: { modeleVoix: e.target.value } })}>
            <option value="eleven_v3">eleven_v3 (expressif, balises [ ])</option>
            <option value="eleven_multilingual_v2">eleven_multilingual_v2</option>
            <option value="eleven_flash_v2_5">eleven_flash_v2_5 (rapide, moins cher)</option>
          </select>
        </div>
        {msg && <div className={`message ${msg.err ? "erreur" : ""}`}>{msg.t}</div>}
      </section>

      <section className="carte">
        <h2>Moteurs par défaut</h2>
        <p className="aide">« Local » est gratuit et tourne sur ta machine (plus rapide avec une carte NVIDIA). « ElevenLabs » est plus rapide mais consomme des crédits.</p>
        <div className="ligne">
          <label>Sous-titres</label>
          <select value={r.transcription.moteur} onChange={(e) => enregistrer({ transcription: { moteur: e.target.value } })}>
            <option value="local" disabled={inst?.modules.faster_whisper === false}>{etiquette("Local (faster-whisper)", inst?.modules.faster_whisper, "faster_whisper")}</option>
            <option value="whisperx" disabled={inst?.modules.whisperx === false}>{etiquette("Local précis (WhisperX, carte NVIDIA)", inst?.modules.whisperx, "whisperx")}</option>
            <option value="elevenlabs" disabled={!r.elevenlabs.cleDefinie}>ElevenLabs Scribe{r.elevenlabs.cleDefinie ? "" : " — clé ElevenLabs requise"}</option>
          </select>
          <label>Modèle local</label>
          <select value={r.transcription.modeleLocal} onChange={(e) => enregistrer({ transcription: { modeleLocal: e.target.value } })}>
            {["base", "small", "medium", "large-v3"].map((m) => (
              <option key={m} value={m}>{m}{inst && !inst.whisper[m] ? ` — à télécharger au premier usage (${TAILLES_WHISPER[m]})` : inst ? " — téléchargé" : ""}</option>
            ))}
          </select>
          <label>Langue</label>
          <input type="text" style={{ minWidth: 60, flex: 0 }} value={r.transcription.langue} onChange={(e) => enregistrer({ transcription: { langue: e.target.value } })} />
        </div>
        <div className="ligne">
          <label>Isoler la voix</label>
          <select value={r.separation.moteur} onChange={(e) => enregistrer({ separation: { moteur: e.target.value } })}>
            <option value="local" disabled={inst?.modules.demucs === false}>{etiquette("Local (Demucs)", inst?.modules.demucs, "demucs")}</option>
            <option value="elevenlabs" disabled={!r.elevenlabs.cleDefinie}>ElevenLabs Voice Isolator{r.elevenlabs.cleDefinie ? "" : " — clé ElevenLabs requise"}</option>
          </select>
          <label>Bruitages</label>
          <select value={r.bruitages.moteur} onChange={(e) => enregistrer({ bruitages: { moteur: e.target.value } })}>
            <option value="earshot" disabled={inst?.modules.earshot === false}>{etiquette("earshot (gratuit, local)", inst?.modules.earshot, "earshot")}</option>
            <option value="elevenlabs" disabled={!r.elevenlabs.cleDefinie}>ElevenLabs Sound Effects{r.elevenlabs.cleDefinie ? "" : " — clé ElevenLabs requise"}</option>
          </select>
        </div>
        {inst && (
          <p className="aide petite">
            Sur cette machine : {[
              ["transcription locale", inst.modules.faster_whisper],
              ["WhisperX", inst.modules.whisperx],
              ["Demucs", inst.modules.demucs],
              ["coupe des silences", inst.modules.auto_editor],
              ["détection de plans", inst.modules.scenedetect],
              ["earshot", inst.modules.earshot],
              ["ffmpeg", inst.ffmpeg],
            ].map(([n, ok]) => `${n} ${ok ? "✓" : "✗"}`).join(" · ")}
            {r.separation.moteur === "local" && !inst.modules.demucs ? " — « Isoler la voix » en local ne marchera pas tant que Demucs n'est pas installé." : ""}
          </p>
        )}
      </section>

      <section className="carte">
        <h2>Sons libres (Openverse)</h2>
        <div className="ligne">
          <label><input type="checkbox" checked={r.openverse.usageCommercial} onChange={(e) => enregistrer({ openverse: { usageCommercial: e.target.checked } })} /> Ne montrer que les sons utilisables pour des vidéos clients (usage commercial)</label>
        </div>
      </section>
    </main>
  );
}
