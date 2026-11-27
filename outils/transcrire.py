#!/usr/bin/env python3
"""Transcription horodatée au mot, pour les sous-titres et pour que le chat « lise » un rush.

Moteurs :
  local       faster-whisper (gratuit, hors ligne après le premier téléchargement du modèle)
  whisperx    WhisperX si installé (alignement plus précis, conseillé avec une carte NVIDIA)
  elevenlabs  ElevenLabs Scribe (payant : passe par outils/elevenlabs.py avec confirmation)

  python3 outils/transcrire.py rush.mp4 -o mots.json [--moteur local] [--modele small] [--langue fr]
Sortie : [{"texte": "Bonjour,", "debut": 0.72, "fin": 1.27}, ...]
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reglages import lire  # noqa: E402


def audio_16k(source: Path):
    """Décode n'importe quel média en mono 16 kHz avec ffmpeg (évite les soucis de version de PyAV)."""
    import numpy as np

    brut = subprocess.run(["ffmpeg", "-v", "error", "-i", str(source), "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"],
                          capture_output=True, check=True).stdout
    return np.frombuffer(brut, dtype=np.float32)


def nettoyer(mots_bruts: list[tuple[str, float, float]], audio=None) -> list[dict]:
    """Recolle les morceaux (« d » + « 'idées », ponctuation seule) et recale les débuts de mots
    sur l'énergie réelle de la voix : whisper place souvent le premier mot trop tôt."""
    import numpy as np

    mots: list[dict] = []
    for brut, d, f in mots_bruts:
        texte = brut.strip()
        if not texte:
            continue
        suite = mots and (not brut.startswith(" ") or texte[0] in "'’.,!?;:…)" or mots[-1]["texte"].endswith(("'", "’", "-")))
        if suite:
            mots[-1]["texte"] = (mots[-1]["texte"] + texte).replace(" !", "!").replace(" ?", "?")
            mots[-1]["fin"] = round(f, 3)
        else:
            mots.append({"texte": texte, "debut": round(d, 3), "fin": round(f, 3)})
    if audio is not None and len(audio):
        pas = 160  # 10 ms à 16 kHz
        n = len(audio) // pas
        rms = np.sqrt((audio[: n * pas].reshape(n, pas) ** 2).mean(1) + 1e-12)
        seuil = max(np.percentile(rms, 95) * 0.08, 1e-4)
        for m in mots:
            i0, i1 = int(m["debut"] * 100), max(int(m["debut"] * 100) + 1, int(m["fin"] * 100))
            fen = np.nonzero(rms[i0:i1] > seuil)[0]
            if len(fen) and fen[0] > 2:
                m["debut"] = round(min(m["fin"] - 0.05, (i0 + fen[0]) / 100), 3)
    return mots


def local(source: Path, modele: str, langue: str | None) -> list[dict]:
    from faster_whisper import WhisperModel

    try:
        import torch  # noqa: F401

        appareil = "cuda" if torch.cuda.is_available() else "cpu"
    except ImportError:
        appareil = "cpu"
    audio = audio_16k(source)
    m = WhisperModel(modele, device=appareil, compute_type="float16" if appareil == "cuda" else "int8")
    segments, _ = m.transcribe(audio, language=langue, word_timestamps=True, vad_filter=True, condition_on_previous_text=False)
    return nettoyer([(w.word, w.start, w.end) for s in segments for w in (s.words or [])], audio)


def whisperx(source: Path, modele: str, langue: str | None) -> list[dict]:
    import whisperx as wx  # type: ignore
    import torch

    appareil = "cuda" if torch.cuda.is_available() else "cpu"
    audio = wx.load_audio(str(source))
    m = wx.load_model(modele, appareil, compute_type="float16" if appareil == "cuda" else "int8", language=langue)
    res = m.transcribe(audio, batch_size=16)
    al, meta = wx.load_align_model(language_code=res["language"], device=appareil)
    res = wx.align(res["segments"], al, meta, audio, appareil)
    return [{"texte": w["word"], "debut": round(w["start"], 3), "fin": round(w["end"], 3)}
            for s in res["segments"] for w in s.get("words", []) if "start" in w]


def main():
    r = lire()["transcription"]
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source", type=Path)
    ap.add_argument("-o", "--sortie", type=Path, required=True)
    ap.add_argument("--moteur", choices=["local", "whisperx", "elevenlabs"], default=r.get("moteur", "local"))
    ap.add_argument("--modele", default=r.get("modeleLocal", "small"))
    ap.add_argument("--langue", default=r.get("langue", "fr"))
    ap.add_argument("--confirmer", action="store_true", help="obligatoire avec le moteur elevenlabs (payant)")
    a = ap.parse_args()
    if a.moteur == "elevenlabs":
        cmd = [sys.executable, str(Path(__file__).with_name("elevenlabs.py")), "transcrire", str(a.source), "-o", str(a.sortie), "--langue", a.langue]
        sys.exit(subprocess.call(cmd + (["--confirmer"] if a.confirmer else [])))
    mots = (whisperx if a.moteur == "whisperx" else local)(a.source, a.modele, a.langue)
    a.sortie.parent.mkdir(parents=True, exist_ok=True)
    a.sortie.write_text(json.dumps(mots, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({"ok": True, "mots": len(mots), "fichier": str(a.sortie), "moteur": a.moteur}, ensure_ascii=False))


if __name__ == "__main__":
    main()
