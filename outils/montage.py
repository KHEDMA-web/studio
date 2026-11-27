#!/usr/bin/env python3
"""Outils de dérushage : découper un rush en plans, couper les silences, séparer voix et musique.

  python3 outils/montage.py plans rush.mp4 -o plans.json [--seuil 27]          # PySceneDetect
  python3 outils/montage.py silences rush.mp4 -o garder.json [--marge 0.12]     # auto-editor
  python3 outils/montage.py vers-clips plans.json --source projets/x/rush.mp4 --projet projects/x/projet.json
  python3 outils/montage.py separer rush.mp4 -o dossier/ [--moteur local|elevenlabs] [--confirmer]
  python3 outils/montage.py ralenti plan.mp4 -o plan_ralenti.mp4 [--facteur 2] [--fps 60]
  python3 outils/montage.py cues projects/x/projet.json -o docs/cues.json       # export pour le skill Real SFX
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from fractions import Fraction
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))


def plans(source: Path, seuil: float, duree_min: float) -> list[dict]:
    from scenedetect import ContentDetector, detect

    scenes = detect(str(source), ContentDetector(threshold=seuil, min_scene_len=max(1, int(duree_min * 30))))
    if not scenes:
        d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(source)],
                                 capture_output=True, text=True).stdout or 0)
        return [{"debut": 0.0, "fin": round(d, 3)}]
    return [{"debut": round(a.seconds, 3), "fin": round(b.seconds, 3)} for a, b in scenes]


def auto_editor() -> list[str]:
    """auto-editor installé par pip : on le lance avec ce Python-ci (sous Windows, son exécutable
    n'est souvent pas dans le PATH). Sinon, l'exécutable autonome s'il existe."""
    import importlib.util

    if importlib.util.find_spec("auto_editor"):
        return [sys.executable, "-m", "auto_editor"]
    if shutil.which("auto-editor"):
        return ["auto-editor"]
    raise SystemExit("auto-editor n'est pas installé : pip install auto-editor")


def silences(source: Path, marge: float, seuil: str | None) -> list[dict]:
    with tempfile.TemporaryDirectory() as d:
        sortie = Path(d) / "tl.v3"
        cmd = [*auto_editor(), str(source), "--export", "v3", "--margin", f"{marge}sec", "-o", str(sortie), "--no-open"]
        if seuil:
            cmd += ["--edit", f"audio:threshold={seuil}"]
        subprocess.run(cmd, check=True, capture_output=True)
        tl = json.loads(sortie.read_text(encoding="utf-8"))
    tb = Fraction(tl["timebase"])
    pistes = tl.get("v") or tl.get("a") or [[]]
    return [{"debut": round(float(s["offset"] / tb), 3), "fin": round(float((s["offset"] + s["dur"]) / tb), 3)} for s in pistes[0]]


def vers_clips(segments: list[dict], source: str, type_: str, prefixe: str) -> list[dict]:
    return [{"id": f"{prefixe}-{i + 1}", "source": source, "type": type_, "entree": s["debut"], "duree": round(s["fin"] - s["debut"], 3)}
            for i, s in enumerate(segments) if s["fin"] - s["debut"] > 0.05]


def separer(source: Path, dossier: Path, moteur: str, confirmer: bool):
    dossier.mkdir(parents=True, exist_ok=True)
    if moteur == "elevenlabs":
        cmd = [sys.executable, str(Path(__file__).with_name("elevenlabs.py")), "isoler", str(source), "-o", str(dossier / "voix.mp3")]
        sys.exit(subprocess.call(cmd + (["--confirmer"] if confirmer else [])))
    try:
        import demucs  # noqa: F401
    except ImportError:
        raise SystemExit("Demucs n'est pas installé : pip install demucs (avec une carte NVIDIA, installe torch CUDA d'abord).")
    subprocess.run([sys.executable, "-m", "demucs", "--two-stems", "vocals", "-o", str(dossier), str(source)], check=True)
    print(json.dumps({"ok": True, "dossier": str(dossier), "pistes": [str(p) for p in dossier.rglob("*.wav")]}, ensure_ascii=False))


def ralenti(source: Path, sortie: Path, facteur: float, fps: int):
    """Ralenti fluide : images intermédiaires calculées (interpolation de mouvement ffmpeg, sans carte graphique).
    Avec une carte NVIDIA, RIFE donne un meilleur résultat sur les mouvements rapides (à brancher ici)."""
    filtre = f"setpts={facteur}*PTS,minterpolate=fps={fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(source), "-an", "-vf", filtre, "-c:v", "libx264", "-crf", "18",
                    "-preset", "veryfast", str(sortie)], check=True)
    print(json.dumps({"ok": True, "fichier": str(sortie)}))


# Correspondance entre les bruitages du Studio et les types d'événements du skill Real SFX
TYPES_REAL_SFX = {"clic": "click", "tic": "tick", "carillon": "chime", "scintillement": "chime", "frappe-clavier": "key",
                  "whoosh-montee": "whoosh", "whoosh-descente": "whoosh", "swish": "whoosh", "swish-long": "whoosh",
                  "impact-grave": "hit", "impact-moyen": "hit", "impact-leger": "thump"}


def cues(projet: Path) -> list[dict]:
    p = json.loads(projet.read_text(encoding="utf-8"))
    bruitages = p.get("bruitages") or p.get("pistes", {}).get("bruitages", [])
    res = []
    for b in bruitages:
        t = TYPES_REAL_SFX.get(b["son"]) or ("pop" if b["son"].startswith("note") else None)
        if t:
            res.append({"t": round(b["t"], 3), "type": t, "g": round(min(1.0, b.get("volume", 1.0)), 2)})
    return sorted(res, key=lambda c: c["t"])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("plans"); p.add_argument("source", type=Path); p.add_argument("-o", "--sortie", type=Path, required=True)
    p.add_argument("--seuil", type=float, default=27.0); p.add_argument("--duree-min", type=float, default=0.5)
    p = sub.add_parser("silences"); p.add_argument("source", type=Path); p.add_argument("-o", "--sortie", type=Path, required=True)
    p.add_argument("--marge", type=float, default=0.12); p.add_argument("--seuil")
    p = sub.add_parser("vers-clips"); p.add_argument("segments", type=Path); p.add_argument("--source", required=True)
    p.add_argument("--type", default="video"); p.add_argument("--projet", type=Path, required=True); p.add_argument("--prefixe", default="plan")
    p = sub.add_parser("separer"); p.add_argument("source", type=Path); p.add_argument("-o", "--sortie", type=Path, required=True)
    p.add_argument("--moteur", choices=["local", "elevenlabs"], default="local"); p.add_argument("--confirmer", action="store_true")
    p = sub.add_parser("ralenti"); p.add_argument("source", type=Path); p.add_argument("-o", "--sortie", type=Path, required=True)
    p.add_argument("--facteur", type=float, default=2.0); p.add_argument("--fps", type=int, default=60)
    p = sub.add_parser("cues"); p.add_argument("projet", type=Path); p.add_argument("-o", "--sortie", type=Path, required=True)
    a = ap.parse_args()

    if a.cmd in ("plans", "silences"):
        seg = plans(a.source, a.seuil, a.duree_min) if a.cmd == "plans" else silences(a.source, a.marge, a.seuil)
        a.sortie.parent.mkdir(parents=True, exist_ok=True)
        a.sortie.write_text(json.dumps(seg, indent=1), encoding="utf-8")
        print(json.dumps({"ok": True, "segments": len(seg), "fichier": str(a.sortie)}))
    elif a.cmd == "vers-clips":
        projet = json.loads(a.projet.read_text(encoding="utf-8")) if a.projet.exists() else {
            "id": a.projet.parent.name, "nom": a.projet.parent.name, "mode": "montage",
            "format": {"largeur": 1080, "hauteur": 1920, "fps": 30}, "clips": []}
        projet["clips"] += vers_clips(json.loads(a.segments.read_text(encoding="utf-8")), a.source, a.type, a.prefixe)
        a.projet.parent.mkdir(parents=True, exist_ok=True)
        a.projet.write_text(json.dumps(projet, ensure_ascii=False, indent=2), encoding="utf-8")
        print(json.dumps({"ok": True, "clips": len(projet["clips"])}))
    elif a.cmd == "ralenti":
        ralenti(a.source, a.sortie, a.facteur, a.fps)
    elif a.cmd == "separer":
        separer(a.source, a.sortie, a.moteur, a.confirmer)
    else:
        c = cues(a.projet)
        a.sortie.parent.mkdir(parents=True, exist_ok=True)
        a.sortie.write_text(json.dumps(c, indent=1), encoding="utf-8")
        print(json.dumps({"ok": True, "cues": len(c), "fichier": str(a.sortie)}))


if __name__ == "__main__":
    main()
