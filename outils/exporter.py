#!/usr/bin/env python3
"""Export final d'une composition : rendu Remotion, puis son normalisé pour les réseaux.

  python3 outils/exporter.py montage --projet projects/demo-montage/projet.json -o exports/demo.mp4 [--whatsapp]
  python3 outils/exporter.py barbacane-keynote --modele projects/x/modele.json -o exports/x.mp4
  python3 outils/exporter.py publication --publication projects/demo-story/publication.json -o exports/demo-story/
  --progression : écrit l'avancement en JSON, une ligne à la fois ({"progression": 0.42, "etape": "rendu"}), pour le Studio

Le son est ramené à -14 LUFS (niveau TikTok, Instagram, YouTube) avec un plafond à -1 dBTP,
pour éviter la saturation quand la voix, la musique et les bruitages s'additionnent.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
PROGRESSION = False  # --progression : le Studio lit l'avancement sur la sortie standard
_tranche = (0.0, 1.0)  # part de l'avancement total couverte par le rendu en cours


def annoncer(progression: float, etape: str, reste: str | None = None):
    if PROGRESSION:
        print(json.dumps({"progression": round(min(1.0, max(0.0, progression)), 4), "etape": etape, "reste": reste}, ensure_ascii=False), flush=True)


def remotion() -> list[str]:
    """La CLI Remotion lancée par Node directement : marche aussi sous Windows, où « npx » n'est pas un .exe."""
    cli = RACINE / "node_modules" / "@remotion" / "cli" / "remotion-cli.js"
    if not cli.exists():
        raise SystemExit("Remotion n'est pas installé : lance « npm install » dans le dossier du Studio.")
    return [shutil.which("node") or "node", str(cli)]


def lancer_remotion(cmd: list[str]):
    """Lance une commande Remotion en lisant son avancement (« Rendered 12/300 », « Encoded 40/300 »)."""
    a, b = _tranche
    proc = subprocess.Popen(cmd, cwd=RACINE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    fin = []
    for ligne in proc.stdout:
        ligne = ligne.strip()
        fin = (fin + [ligne])[-30:]
        m = re.match(r"Rendered (\d+)/(\d+)(?:, time remaining: (.+))?", ligne)
        if m:
            annoncer(a + (b - a) * 0.9 * int(m[1]) / max(1, int(m[2])), "rendu", m[3])
            continue
        m = re.match(r"Encoded (\d+)/(\d+)", ligne)
        if m:
            annoncer(a + (b - a) * (0.9 + 0.1 * int(m[1]) / max(1, int(m[2]))), "encodage")
    if proc.wait() != 0:
        raise SystemExit("Le rendu Remotion a échoué :\n" + "\n".join(l for l in fin if l))


_PUBLIC: Path | None = None  # dossier public « léger » passé à Remotion (voir public_leger)


def public_leger(dossier: Path) -> Path:
    """Remotion copie tout le dossier public dans son paquet à chaque rendu : avec des rushs dans
    public/medias, ce serait des gigaoctets recopiés à chaque export. On lui donne à la place un dossier
    fait de liens vers les sous-dossiers de public/ (jonctions sous Windows, sans droits administrateur) :
    Remotion recopie les liens, pas les fichiers."""
    cible = dossier / "public"
    cible.mkdir()
    source = RACINE / "public"
    for e in source.iterdir():
        dest = cible / e.name
        try:
            if e.is_dir():
                if os.name == "nt":
                    import _winapi
                    _winapi.CreateJunction(str(e.resolve()), str(dest))
                else:
                    os.symlink(e.resolve(), dest, target_is_directory=True)
            else:
                shutil.copy2(e, dest)
        except OSError:
            # lien impossible (disque réseau…) : on copie, comme Remotion l'aurait fait
            (shutil.copytree if e.is_dir() else shutil.copy2)(e, dest)
    return cible


def option_public() -> list[str]:
    return [f"--public-dir={_PUBLIC}"] if _PUBLIC else []


def option_gl() -> list[str]:
    """Moteur graphique du rendu. Sous Windows, « angle » passe par la puce graphique : mesuré deux fois plus
    rapide que le réglage par défaut (60 images en 23 s au lieu de 50 s sur un i5 + Intel UHD 620).
    STUDIO_GL permet d'en imposer un autre (swiftshader, egl, vulkan…)."""
    gl = os.environ.get("STUDIO_GL") or ("angle" if os.name == "nt" else "")
    return [f"--gl={gl}"] if gl else []


def navigateur() -> list[str]:
    exe = os.environ.get("STUDIO_CHROME")
    return [f"--browser-executable={exe}"] if exe else []


def rendre(compo: str, props: Path | None, sortie: Path, concurrence: int | None):
    cmd = [*remotion(), "render", compo, str(sortie), "--timeout=90000", *option_public(), *navigateur()]
    cmd += option_gl()
    if props:
        cmd.append(f"--props={props}")
    if concurrence:
        cmd.append(f"--concurrency={concurrence}")
    lancer_remotion(cmd)


def normaliser(source: Path, sortie: Path, lufs: float = -14.0):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(source), "-c:v", "copy",
                    "-af", f"loudnorm=I={lufs}:TP=-1.0:LRA=11", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(sortie)], check=True)


def whatsapp(source: Path, sortie: Path):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(source), "-c:v", "libx264", "-preset", "veryfast", "-crf", "26",
                    "-vf", "scale=720:-2", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(sortie)], check=True)


def exporter_publication(chemin: Path, dossier: Path, video: bool | None):
    """Une image par diapo (PNG 1080 de large) et, si la publication est animée, une vidéo par diapo
    (une story = une vidéo ; un carrousel peut mélanger images et vidéos)."""
    global _tranche
    pub = json.loads(chemin.read_text(encoding="utf-8"))
    dossier.mkdir(parents=True, exist_ok=True)
    fichiers = []
    video = pub.get("animee", False) if video is None else video
    with tempfile.TemporaryDirectory() as d:
        for i, diapo in enumerate(pub["diapos"]):
            base = dossier / f"{i + 1:02d}-{diapo['gabarit']}"
            props = Path(d) / f"p{i}.json"
            props.write_text(json.dumps({"publication": pub, "diapo": i, "figee": True}, ensure_ascii=False), encoding="utf-8")
            derniere = round(pub["dureeDiapo"] * 30) - 1
            part = 1 / len(pub["diapos"])
            annoncer(i * part, "image", None)
            cmd = [*remotion(), "still", "publication", f"{base}.png", f"--props={props}", f"--frame={derniere}", "--log=error", *option_public(), *navigateur()]
            cmd += option_gl()
            lancer_remotion(cmd)
            fichiers.append(str(base) + ".png")
            if video:
                props.write_text(json.dumps({"publication": pub, "diapo": i, "figee": False}, ensure_ascii=False), encoding="utf-8")
                brut = Path(d) / f"v{i}.mp4"
                _tranche = (i * part + part * 0.1, (i + 1) * part)
                rendre("publication", props, brut, None)
                if pub.get("musique"):
                    normaliser(brut, Path(f"{base}.mp4"))
                else:
                    shutil.copy(brut, f"{base}.mp4")
                fichiers.append(str(base) + ".mp4")
    print(json.dumps({"ok": True, "fichiers": fichiers}, ensure_ascii=False))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("composition")
    ap.add_argument("-o", "--sortie", type=Path, required=True)
    ap.add_argument("--publication", type=Path, help="publication (story, post, carrousel) : -o est alors un dossier")
    ap.add_argument("--images-seules", action="store_true")
    ap.add_argument("--projet", type=Path, help="projet de montage (props de la composition « montage »)")
    ap.add_argument("--modele", type=Path, help="projet fabriqué à partir d'un modèle (props : template + mood)")
    ap.add_argument("--whatsapp", action="store_true", help="ajoute une version légère 720p")
    ap.add_argument("--format", help="autre format que celui du projet, ex. 1080x1350 (les plans sont recadrés au centre)")
    ap.add_argument("--concurrence", type=int)
    ap.add_argument("--progression", action="store_true", help="avancement en JSON ligne par ligne (pour le Studio)")
    a = ap.parse_args()
    global PROGRESSION, _tranche, _PUBLIC
    PROGRESSION = a.progression
    with tempfile.TemporaryDirectory() as racine_temp:
        _PUBLIC = public_leger(Path(racine_temp))
        try:
            exporter(a)
        finally:
            # les liens d'abord : effacer le dossier temporaire ne doit jamais toucher aux vrais fichiers
            for lien in _PUBLIC.iterdir():
                if lien.is_symlink() or (os.name == "nt" and lien.is_junction()):
                    os.unlink(lien) if lien.is_symlink() else os.rmdir(lien)


def exporter(a):
    global _tranche
    if a.publication:
        exporter_publication(a.publication, a.sortie, False if a.images_seules else None)
        return
    props = None
    with tempfile.TemporaryDirectory() as d:
        if a.projet:
            props = Path(d) / "props.json"
            projet = json.loads(a.projet.read_text(encoding="utf-8"))
            if a.format:
                l, h = (int(x) for x in a.format.lower().split("x"))
                projet["format"] = {**projet["format"], "largeur": l, "hauteur": h}
            props.write_text(json.dumps({"projet": projet}, ensure_ascii=False), encoding="utf-8")
        elif a.modele:
            # un projet-modèle porte le template complet ; l'ambiance se charge par son nom
            tpl = json.loads(a.modele.read_text(encoding="utf-8"))
            mood = json.loads(Path("moods", f"{tpl.get('mood', 'studio-clair')}.json").read_text(encoding="utf-8"))
            props = Path(d) / "props.json"
            props.write_text(json.dumps({"template": tpl, "mood": mood}, ensure_ascii=False), encoding="utf-8")
        brut = Path(d) / "brut.mp4"
        _tranche = (0.0, 0.92 if a.whatsapp else 0.97)
        annoncer(0, "préparation")
        rendre(a.composition, props, brut, a.concurrence)
        a.sortie.parent.mkdir(parents=True, exist_ok=True)
        annoncer(_tranche[1], "son")
        normaliser(brut, a.sortie)
    if a.whatsapp:
        annoncer(0.97, "version WhatsApp")
        whatsapp(a.sortie, a.sortie.with_name(a.sortie.stem + "_whatsapp.mp4"))
    print(json.dumps({"ok": True, "fichier": str(a.sortie)}))


def _arret(*_):
    # arrêt demandé par le Studio : on sort proprement pour que les fichiers temporaires soient effacés
    raise SystemExit("Export annulé.")


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, _arret)
    if not shutil.which("ffmpeg"):
        raise SystemExit("ffmpeg est requis")
    main()
