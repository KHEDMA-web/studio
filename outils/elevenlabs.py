#!/usr/bin/env python3
"""ElevenLabs depuis le Studio : isoler une voix, bruitages, voix off, musique, transcription.

Toute action qui consomme des crédits affiche d'abord son coût estimé et ne part qu'avec
--confirmer. Sans ce drapeau, rien n'est envoyé (code de sortie 2).

  python3 outils/elevenlabs.py credits
  python3 outils/elevenlabs.py voix-liste
  python3 outils/elevenlabs.py isoler rush.mp4 -o voix_propre.mp3 [--confirmer]
  python3 outils/elevenlabs.py bruitage "porte en bois qui grince" --duree 2 -o porte.mp3 [--boucle] [--confirmer]
  python3 outils/elevenlabs.py voix "Bonjour et bienvenue." --voix VOICE_ID -o voix.mp3 [--mots mots.json] [--confirmer]
  python3 outils/elevenlabs.py musique "tech house énergique 124 bpm" --duree 30 -o musique.mp3 [--confirmer]
  python3 outils/elevenlabs.py transcrire rush.mp4 -o mots.json [--confirmer]
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reglages import cle_elevenlabs, lire  # noqa: E402

API = "https://api.elevenlabs.io"


class Erreur(Exception):
    pass


def _entetes(json_=True):
    cle = cle_elevenlabs()
    if not cle:
        raise Erreur("Aucune clé ElevenLabs : ajoute-la dans Réglages (ou python3 outils/reglages.py cle-elevenlabs TA_CLE).")
    h = {"xi-api-key": cle}
    if json_:
        h["Content-Type"] = "application/json"
    return h


def _verifier(r: requests.Response):
    if r.status_code >= 400:
        try:
            detail = r.json().get("detail")
        except ValueError:
            detail = r.text[:300]
        raise Erreur(f"ElevenLabs a refusé la requête ({r.status_code}) : {detail}")
    return r


def duree_media(chemin: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(chemin)],
                         capture_output=True, text=True, check=True).stdout.strip()
    return float(out or 0)


def credits() -> dict:
    r = _verifier(requests.get(f"{API}/v1/user/subscription", headers=_entetes(False), timeout=30)).json()
    return {"forfait": r.get("tier"), "utilises": r.get("character_count"), "limite": r.get("character_limit"),
            "restants": (r.get("character_limit") or 0) - (r.get("character_count") or 0),
            "renouvellement": r.get("next_character_count_reset_unix")}


def voix_liste() -> list[dict]:
    r = _verifier(requests.get(f"{API}/v2/voices", headers=_entetes(False), params={"page_size": 100}, timeout=30)).json()
    return [{"id": v["voice_id"], "nom": v["name"], "categorie": v.get("category"),
             "langues": [l.get("language") for l in (v.get("verified_languages") or [])]} for v in r.get("voices", [])]


# Estimations de coût (crédits). Tarifs publiés par ElevenLabs, à vérifier sur ton forfait.
def estimer(action: str, **k) -> str:
    if action == "bruitage":
        return "100 crédits (durée automatique)" if not k.get("duree") else f"≈ {round(20 * k['duree'])} crédits ({k['duree']} s × 20)"
    if action == "voix":
        return f"≈ {len(k['texte'])} crédits (1 par caractère sur la plupart des modèles)"
    if action in ("isoler", "transcrire", "musique"):
        return f"facturé à la durée : {k['duree']:.1f} s de média (voir le tarif de ton forfait)"
    return "inconnu"


def isoler(source: Path, sortie: Path):
    with open(source, "rb") as f:
        r = _verifier(requests.post(f"{API}/v1/audio-isolation", headers=_entetes(False), files={"audio": (source.name, f)}, timeout=600))
    sortie.write_bytes(r.content)


def bruitage(texte: str, sortie: Path, duree: float | None, boucle: bool, influence: float):
    corps = {"text": texte, "prompt_influence": influence, "model_id": "eleven_text_to_sound_v2", "loop": boucle}
    if duree:
        corps["duration_seconds"] = duree
    r = _verifier(requests.post(f"{API}/v1/sound-generation", headers=_entetes(), json=corps, timeout=300))
    sortie.write_bytes(r.content)


def voix(texte: str, voix_id: str, sortie: Path, mots: Path | None, modele: str):
    import base64

    url = f"{API}/v1/text-to-speech/{voix_id}/with-timestamps"
    r = _verifier(requests.post(url, headers=_entetes(), json={"text": texte, "model_id": modele}, timeout=300)).json()
    sortie.write_bytes(base64.b64decode(r["audio_base64"]))
    if mots:
        al = r.get("alignment") or {}
        chars, debuts, fins = al.get("characters", []), al.get("character_start_times_seconds", []), al.get("character_end_times_seconds", [])
        liste, courant, d0 = [], "", None
        for c, d, f in zip(chars, debuts, fins):
            if c.isspace():
                if courant:
                    liste.append({"texte": courant, "debut": round(d0, 3), "fin": round(fin_prec, 3)})
                courant, d0 = "", None
            else:
                courant += c
                d0 = d if d0 is None else d0
                fin_prec = f
        if courant:
            liste.append({"texte": courant, "debut": round(d0, 3), "fin": round(fin_prec, 3)})
        mots.write_text(json.dumps(liste, ensure_ascii=False, indent=1), encoding="utf-8")


def musique(texte: str, sortie: Path, duree: float):
    corps = {"prompt": texte, "music_length_ms": int(duree * 1000)}
    r = _verifier(requests.post(f"{API}/v1/music", headers=_entetes(), json=corps, timeout=900))
    sortie.write_bytes(r.content)


def transcrire(source: Path, sortie: Path, langue: str | None):
    modele = lire()["elevenlabs"].get("modeleTranscription", "scribe_v2")
    donnees = {"model_id": modele, "timestamps_granularity": "word", "tag_audio_events": "false"}
    if langue:
        donnees["language_code"] = langue
    with open(source, "rb") as f:
        r = _verifier(requests.post(f"{API}/v1/speech-to-text", headers=_entetes(False), data=donnees,
                                    files={"file": (source.name, f)}, timeout=900)).json()
    mots = [{"texte": w["text"], "debut": round(w["start"], 3), "fin": round(w["end"], 3)}
            for w in r.get("words", []) if w.get("type") == "word"]
    sortie.write_text(json.dumps(mots, ensure_ascii=False, indent=1), encoding="utf-8")
    return mots


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("credits")
    sub.add_parser("voix-liste")
    for nom in ("isoler", "transcrire"):
        p = sub.add_parser(nom)
        p.add_argument("source", type=Path)
        p.add_argument("-o", "--sortie", type=Path, required=True)
        p.add_argument("--langue", default=None)
        p.add_argument("--confirmer", action="store_true")
    p = sub.add_parser("bruitage")
    p.add_argument("texte")
    p.add_argument("-o", "--sortie", type=Path, required=True)
    p.add_argument("--duree", type=float)
    p.add_argument("--boucle", action="store_true")
    p.add_argument("--influence", type=float, default=0.3)
    p.add_argument("--confirmer", action="store_true")
    p = sub.add_parser("voix")
    p.add_argument("texte")
    p.add_argument("--voix", default=None)
    p.add_argument("-o", "--sortie", type=Path, required=True)
    p.add_argument("--mots", type=Path)
    p.add_argument("--confirmer", action="store_true")
    p = sub.add_parser("musique")
    p.add_argument("texte")
    p.add_argument("-o", "--sortie", type=Path, required=True)
    p.add_argument("--duree", type=float, default=30)
    p.add_argument("--confirmer", action="store_true")
    a = ap.parse_args()

    try:
        if a.cmd == "credits":
            print(json.dumps(credits(), ensure_ascii=False, indent=2))
            return
        if a.cmd == "voix-liste":
            print(json.dumps(voix_liste(), ensure_ascii=False, indent=2))
            return
        _entetes()  # pas de clé : on s'arrête avant d'annoncer un coût
        k = {}
        if a.cmd in ("isoler", "transcrire"):
            k["duree"] = duree_media(a.source)
        elif a.cmd == "bruitage":
            k["duree"] = a.duree
        elif a.cmd == "voix":
            k["texte"] = a.texte
        elif a.cmd == "musique":
            k["duree"] = a.duree
        cout = estimer(a.cmd, **k)
        if not a.confirmer:
            print(json.dumps({"confirmation_requise": True, "action": a.cmd, "cout_estime": cout}, ensure_ascii=False))
            sys.exit(2)
        a.sortie.parent.mkdir(parents=True, exist_ok=True)
        if a.cmd == "isoler":
            isoler(a.source, a.sortie)
        elif a.cmd == "transcrire":
            transcrire(a.source, a.sortie, a.langue or lire()["transcription"].get("langue"))
        elif a.cmd == "bruitage":
            bruitage(a.texte, a.sortie, a.duree, a.boucle, a.influence)
        elif a.cmd == "voix":
            vid = a.voix or lire()["elevenlabs"].get("voixParDefaut")
            if not vid:
                raise Erreur("Choisis une voix (--voix ID) ou une voix par défaut dans Réglages.")
            voix(a.texte, vid, a.sortie, a.mots, lire()["elevenlabs"].get("modeleVoix", "eleven_v3"))
        elif a.cmd == "musique":
            musique(a.texte, a.sortie, a.duree)
        print(json.dumps({"ok": True, "fichier": str(a.sortie), "cout_estime": cout}, ensure_ascii=False))
    except Erreur as e:
        print(json.dumps({"ok": False, "erreur": str(e)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == "__main__":
    main()
