"""Réglages locaux du Studio (clés d'API, moteurs par défaut).

Le fichier .studio/reglages.json reste sur ta machine : il est exclu de git et n'est jamais
envoyé ailleurs que vers l'API concernée. La variable d'environnement ELEVENLABS_API_KEY,
si elle existe, passe avant le fichier.
"""
from __future__ import annotations

import json
import os
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
FICHIER = RACINE / ".studio" / "reglages.json"

DEFAUTS = {
    "elevenlabs": {"cle": "", "voixParDefaut": "", "modeleVoix": "eleven_v3", "modeleTranscription": "scribe_v2"},
    "transcription": {"moteur": "local", "modeleLocal": "small", "langue": "fr"},
    "separation": {"moteur": "local"},  # local = Demucs, elevenlabs = Voice Isolator
    "bruitages": {"moteur": "earshot"},  # earshot (gratuit, local) ou elevenlabs (crédits)
    "openverse": {"usageCommercial": True},
}


def lire() -> dict:
    data = json.loads(FICHIER.read_text(encoding="utf-8")) if FICHIER.exists() else {}
    fusion = {k: {**v, **data.get(k, {})} for k, v in DEFAUTS.items()}
    return fusion


def ecrire(maj: dict) -> dict:
    actuel = lire()
    for k, v in maj.items():
        if isinstance(v, dict):
            actuel.setdefault(k, {}).update(v)
        else:
            actuel[k] = v
    FICHIER.parent.mkdir(parents=True, exist_ok=True)
    FICHIER.write_text(json.dumps(actuel, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    try:
        FICHIER.chmod(0o600)
    except OSError:
        pass
    return actuel


def cle_elevenlabs() -> str:
    return os.environ.get("ELEVENLABS_API_KEY") or lire()["elevenlabs"].get("cle", "")


def masque(cle: str) -> str:
    return f"{cle[:4]}…{cle[-4:]}" if len(cle) > 10 else ("(vide)" if not cle else "…")


if __name__ == "__main__":
    import sys

    if len(sys.argv) >= 3 and sys.argv[1] == "cle-elevenlabs":
        ecrire({"elevenlabs": {"cle": sys.argv[2].strip()}})
        print(f"Clé ElevenLabs enregistrée ({masque(sys.argv[2].strip())}) dans {FICHIER.relative_to(RACINE)}")
    else:
        r = lire()
        r["elevenlabs"]["cle"] = masque(r["elevenlabs"]["cle"])
        print(json.dumps(r, ensure_ascii=False, indent=2))
