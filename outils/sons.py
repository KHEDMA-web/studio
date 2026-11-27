#!/usr/bin/env python3
"""Bibliothèque de sons du Studio (public/sfx/bibliotheque + index.json).

Chaque son garde sa provenance et sa licence, pour savoir ce qu'on a le droit de publier
et qui créditer.

  python3 outils/sons.py chercher "whoosh" [--commercial] [--max 10]        # Openverse (gratuit, sans clé)
  python3 outils/sons.py telecharger OPENVERSE_ID [--nom whoosh-profond]
  python3 outils/sons.py fabriquer "un whoosh rapide et aérien" [--nom ...] [--duree 1.2]   # earshot, local, gratuit
  python3 outils/sons.py banque [--filtre whoosh]                           # banque de bruitages de film d'earshot
  python3 outils/sons.py rendre-banque whoosh_fast/crisp --duree 0.8 --apex 0.32 [--nom ...]
  python3 outils/sons.py importer fichier.wav --licence "perso" [--auteur moi]
  python3 outils/sons.py liste
  python3 outils/sons.py credits                                            # crédits à mettre en description
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import unicodedata
from datetime import date
from pathlib import Path

import requests

RACINE = Path(__file__).resolve().parent.parent
DOSSIER = RACINE / "public" / "sfx" / "bibliotheque"
INDEX = DOSSIER / "index.json"
OPENVERSE = "https://api.openverse.org/v1"
# licences qui autorisent l'usage commercial (vidéos clients, contenus monétisés)
COMMERCIAL = {"cc0", "pdm", "by", "by-sa"}


def slug(t: str) -> str:
    t = unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")[:48] or "son"


def lire_index() -> list[dict]:
    return json.loads(INDEX.read_text(encoding="utf-8")) if INDEX.exists() else []


def ecrire_index(sons: list[dict]):
    DOSSIER.mkdir(parents=True, exist_ok=True)
    INDEX.write_text(json.dumps(sons, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def duree(chemin: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(chemin)],
                         capture_output=True, text=True).stdout.strip()
    return round(float(out or 0), 3)


def ajouter(fichier: Path, **meta) -> dict:
    sons = [s for s in lire_index() if s["id"] != meta["id"]]
    entree = {"fichier": f"sfx/bibliotheque/{fichier.name}", "duree": duree(fichier), "ajoute": date.today().isoformat(), **meta}
    sons.append(entree)
    ecrire_index(sons)
    return entree


def nom_libre(base: str, ext: str) -> Path:
    DOSSIER.mkdir(parents=True, exist_ok=True)
    p, i = DOSSIER / f"{base}{ext}", 2
    while p.exists():
        p, i = DOSSIER / f"{base}-{i}{ext}", i + 1
    return p


# ---------------------------------------------------------------- Openverse

def chercher(q: str, commercial: bool, maximum: int, categorie: str | None = None) -> list[dict]:
    params = {"q": q, "page_size": maximum}
    if commercial:
        params["license_type"] = "commercial"
    if categorie:
        params["category"] = categorie
    r = requests.get(f"{OPENVERSE}/audio/", params=params, timeout=30)
    r.raise_for_status()
    res = []
    for a in r.json().get("results", []):
        res.append({
            "id": a["id"], "titre": a.get("title"), "auteur": a.get("creator"), "licence": f"{a['license']} {a.get('license_version') or ''}".strip(),
            "lienLicence": a.get("license_url"), "duree": round((a.get("duration") or 0) / 1000, 2), "source": a.get("source"),
            "page": a.get("foreign_landing_url"), "ecoute": a.get("url"), "attribution": a.get("attribution"),
            "commercial": a["license"] in COMMERCIAL, "creditRequis": a["license"] not in {"cc0", "pdm"},
        })
    return res


def telecharger(id_: str, nom: str | None) -> dict:
    r = requests.get(f"{OPENVERSE}/audio/{id_}/", timeout=30)
    r.raise_for_status()
    a = r.json()
    url = a["url"]
    ext = Path(url.split("?")[0]).suffix or ".mp3"
    cible = nom_libre(slug(nom or a.get("title") or id_), ext)
    with requests.get(url, stream=True, timeout=120) as f:
        f.raise_for_status()
        with open(cible, "wb") as out:
            shutil.copyfileobj(f.raw, out)
    return ajouter(cible, id=cible.stem, nom=nom or a.get("title"), provenance="openverse", sourceId=id_,
                   auteur=a.get("creator"), licence=f"{a['license']} {a.get('license_version') or ''}".strip(),
                   lienLicence=a.get("license_url"), page=a.get("foreign_landing_url"), attribution=a.get("attribution"),
                   commercial=a["license"] in COMMERCIAL, creditRequis=a["license"] not in {"cc0", "pdm"})


# ---------------------------------------------------------------- earshot (MIT, local)

def _earshot() -> str:
    exe = shutil.which("earshot")
    if not exe:
        raise SystemExit('earshot n\'est pas installé : pip install "earshot @ git+https://github.com/Leonxlnx/earshot"')
    return exe


def fabriquer(texte: str, nom: str | None, duree_s: float | None) -> dict:
    cible = nom_libre(slug(nom or texte), ".wav")
    cmd = [_earshot(), "make", texte, "-o", str(cible)]
    if duree_s:
        cmd += ["--dur", str(duree_s)]
    out = subprocess.run(cmd, capture_output=True, text=True)
    if out.returncode != 0 or not cible.exists():
        raise SystemExit(out.stderr or out.stdout)
    rapport = out.stdout.strip().splitlines()
    return ajouter(cible, id=cible.stem, nom=nom or texte, provenance="earshot", demande=texte,
                   rapport=rapport[0] if rapport else "", licence="généré (earshot, MIT)", commercial=True, creditRequis=False)


def banque(filtre: str | None) -> str:
    out = subprocess.run([_earshot(), "sfx", "list"], capture_output=True, text=True).stdout
    return "\n".join(l for l in out.splitlines() if not filtre or filtre in l)


def rendre_banque(id_: str, nom: str | None, duree_s: float | None, apex: float | None) -> dict:
    cible = nom_libre(slug(nom or id_.replace("/", "-")), ".wav")
    cmd = [_earshot(), "sfx", "render", id_, "-o", str(cible)]
    if duree_s:
        cmd += ["--dur", str(duree_s)]
    if apex is not None:
        cmd += ["--apex", str(apex)]
    out = subprocess.run(cmd, capture_output=True, text=True)
    if out.returncode != 0 or not cible.exists():
        raise SystemExit(out.stderr or out.stdout)
    return ajouter(cible, id=cible.stem, nom=nom or id_, provenance="earshot-banque", banqueId=id_, apex=apex,
                   licence="généré (earshot, MIT)", commercial=True, creditRequis=False)


def importer(fichier: Path, licence: str, auteur: str | None, nom: str | None) -> dict:
    cible = nom_libre(slug(nom or fichier.stem), fichier.suffix.lower())
    shutil.copy2(fichier, cible)
    return ajouter(cible, id=cible.stem, nom=nom or fichier.stem, provenance="import", auteur=auteur, licence=licence,
                   commercial=None, creditRequis=None)


def enregistrer(fichier: Path, provenance: str, licence: str, demande: str | None) -> dict:
    """Inscrit dans l'index un fichier déjà posé dans la bibliothèque (ex. bruitage ElevenLabs)."""
    fichier = fichier.resolve()
    if fichier.parent != DOSSIER.resolve():
        raise SystemExit("Le fichier doit être dans public/sfx/bibliotheque")
    return ajouter(fichier, id=fichier.stem, nom=demande or fichier.stem, provenance=provenance, demande=demande,
                   licence=licence, commercial=True, creditRequis=False)


def credits_a_publier() -> str:
    lignes = []
    for s in lire_index():
        if s.get("creditRequis"):
            lignes.append(s.get("attribution") or f"« {s.get('nom')} » par {s.get('auteur')}, licence {s.get('licence')} ({s.get('page')})")
    return "\n".join(lignes) or "Aucun crédit requis."


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("chercher"); p.add_argument("q"); p.add_argument("--commercial", action="store_true"); p.add_argument("--max", type=int, default=10); p.add_argument("--categorie")
    p = sub.add_parser("telecharger"); p.add_argument("id"); p.add_argument("--nom")
    p = sub.add_parser("fabriquer"); p.add_argument("texte"); p.add_argument("--nom"); p.add_argument("--duree", type=float)
    p = sub.add_parser("banque"); p.add_argument("--filtre")
    p = sub.add_parser("rendre-banque"); p.add_argument("id"); p.add_argument("--nom"); p.add_argument("--duree", type=float); p.add_argument("--apex", type=float)
    p = sub.add_parser("importer"); p.add_argument("fichier", type=Path); p.add_argument("--licence", required=True); p.add_argument("--auteur"); p.add_argument("--nom")
    p = sub.add_parser("enregistrer"); p.add_argument("fichier", type=Path); p.add_argument("--provenance", default="elevenlabs")
    p.add_argument("--licence", default="généré (ElevenLabs, selon ton forfait)"); p.add_argument("--demande")
    p = sub.add_parser("chemin-libre"); p.add_argument("nom"); p.add_argument("--ext", default=".mp3")
    sub.add_parser("liste")
    sub.add_parser("credits")
    a = ap.parse_args()
    if a.cmd == "chercher":
        res = chercher(a.q, a.commercial, a.max, a.categorie)
    elif a.cmd == "telecharger":
        res = telecharger(a.id, a.nom)
    elif a.cmd == "fabriquer":
        res = fabriquer(a.texte, a.nom, a.duree)
    elif a.cmd == "banque":
        print(banque(a.filtre)); return
    elif a.cmd == "rendre-banque":
        res = rendre_banque(a.id, a.nom, a.duree, a.apex)
    elif a.cmd == "importer":
        res = importer(a.fichier, a.licence, a.auteur, a.nom)
    elif a.cmd == "enregistrer":
        res = enregistrer(a.fichier, a.provenance, a.licence, a.demande)
    elif a.cmd == "chemin-libre":
        res = {"chemin": str(nom_libre(slug(a.nom), a.ext).relative_to(RACINE))}
    elif a.cmd == "liste":
        res = lire_index()
    else:
        print(credits_a_publier()); return
    print(json.dumps(res, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
