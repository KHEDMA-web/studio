#!/usr/bin/env python3
"""Moteur de looks du Studio.

Chaque look est une recette de couleur (fonction RGB -> RGB, valeurs 0..1 encodées sRGB).
On la « cuit » en LUT 3D .cube de 33 points : le même fichier sert dans le Studio (effet
`lut` de Remotion), dans ffmpeg (`lut3d`) et dans DaVinci / Premiere.
Les effets qui ne tiennent pas dans une LUT (grain, vignette, halo, aberration) sont
décrits dans `extras` et appliqués par le moteur Remotion.

Usage :
  python3 outils/looks.py                      # cuit les 34 looks
  python3 outils/looks.py --planche sortie.png # + planche comparative sur les échantillons
  python3 outils/looks.py --depuis-image ref.jpg --nom "Mon look" [--cible image_du_rush.jpg]
"""
from __future__ import annotations

import argparse
import json
import re
import unicodedata
from pathlib import Path

import numpy as np
from skimage import color as skc

RACINE = Path(__file__).resolve().parent.parent
DOSSIER_CUBES = RACINE / "public" / "looks"
INDEX_JSON = RACINE / "engine" / "etalonnage" / "looks.json"
TAILLE = 33
LUMA = np.array([0.2126, 0.7152, 0.0722])


# ---------------------------------------------------------------- outils de couleur

def hexa(h: str) -> np.ndarray:
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def luma(x):
    return x @ LUMA


def sat(x, s):
    l = luma(x)[..., None]
    return l + (x - l) * s


def courbe_s(x, k, pivot=0.5):
    """Courbe en S autour d'un pivot : k > 1 plus de contraste, k < 1 moins."""
    x = np.clip(x, 0, 1)
    bas = x < pivot
    y = np.empty_like(x)
    y[bas] = pivot * (x[bas] / pivot) ** k
    y[~bas] = 1 - (1 - pivot) * ((1 - x[~bas]) / (1 - pivot)) ** k
    return y


def niveaux(x, noir_in=0.0, blanc_in=1.0, gamma=1.0, noir_out=0.0, blanc_out=1.0):
    y = np.clip((x - noir_in) / (blanc_in - noir_in), 0, 1) ** (1 / gamma)
    return noir_out + y * (blanc_out - noir_out)


def gains(x, r, g, b):
    return x * np.array([r, g, b])


def virage(x, ombres=None, hautes=None, a_ombres=0.0, a_hautes=0.0):
    """Split toning : teinte les ombres et les hautes lumières sans toucher la luminance moyenne."""
    l = np.clip(luma(x), 0, 1)[..., None]
    y = x.copy()
    if ombres:
        c = hexa(ombres)
        y = y + a_ombres * (1 - l) ** 2 * (c - c @ LUMA)
    if hautes:
        c = hexa(hautes)
        y = y + a_hautes * l ** 2 * (c - c @ LUMA)
    return y


def melange(x, y, a):
    return x + (y - x) * a


def degrade(x, arrets):
    """Gradient map : la luminance va chercher sa couleur le long d'une rampe."""
    l = np.clip(luma(x), 0, 1)
    pos = np.array([p for p, _ in arrets])
    cols = np.array([hexa(c) for _, c in arrets])
    return np.stack([np.interp(l, pos, cols[:, i]) for i in range(3)], axis=-1)


def vers_hsv(x):
    return skc.rgb2hsv(np.clip(x, 0, 1).reshape(-1, 1, 3)).reshape(-1, 3)


def depuis_hsv(h):
    return skc.hsv2rgb(np.clip(h, 0, 1).reshape(-1, 1, 3)).reshape(-1, 3)


def _poids_teinte(h, centre, largeur):
    d = np.abs(((h * 360 - centre + 180) % 360) - 180)
    return np.exp(-((d / largeur) ** 2))


def teinte_ciblee(x, centre, largeur, decalage=0.0, s=1.0, v=1.0):
    """Agit seulement sur une famille de teintes (centre et largeur en degrés)."""
    hsv = vers_hsv(x)
    w = _poids_teinte(hsv[:, 0], centre, largeur) * np.clip(hsv[:, 1] * 3, 0, 1)
    hsv[:, 0] = (hsv[:, 0] + w * decalage / 360) % 1
    hsv[:, 1] = hsv[:, 1] * (1 + w * (s - 1))
    hsv[:, 2] = hsv[:, 2] * (1 + w * (v - 1))
    return depuis_hsv(hsv)


def attirer_teintes(x, ancres, force):
    """Rapproche chaque teinte de l'ancre la plus proche (palettes complémentaire, analogue)."""
    hsv = vers_hsv(x)
    h = hsv[:, 0] * 360
    meilleur = None
    for a in ancres:
        d = ((a - h + 180) % 360) - 180
        meilleur = d if meilleur is None else np.where(np.abs(d) < np.abs(meilleur), d, meilleur)
    hsv[:, 0] = ((h + meilleur * force) % 360) / 360
    return depuis_hsv(hsv)


def superposition(base, calque):
    return np.where(calque < 0.5, 2 * base * calque, 1 - 2 * (1 - base) * (1 - calque))


# ---------------------------------------------------------------- les 34 looks

def look(id_, nom, categorie, description, extras=None):
    def deco(f):
        LOOKS.append(dict(id=id_, nom=nom, categorie=categorie, description=description,
                          extras=extras or {}, fn=f))
        return f
    return deco


LOOKS: list[dict] = []


@look("teal-orange", "Teal & orange", "Cinéma", "Ombres bleu canard, peaux et lumières orangées : le look blockbuster.",
      {"vignette": 0.2, "grain": 0.04})
def _(x):
    y = courbe_s(x, 1.15)
    y = virage(y, "#0f6b78", "#ffa24c", 0.45, 0.35)
    y = teinte_ciblee(y, 30, 25, s=1.25)
    y = teinte_ciblee(y, 120, 50, decalage=50, s=0.8)
    y = teinte_ciblee(y, 220, 40, decalage=-25, s=1.1)
    return sat(y, 1.05)


@look("cross-process", "Cross-processed", "Cinéma", "Pellicule développée dans le mauvais bain : hautes lumières jaune-vert, ombres bleues.",
      {"grain": 0.06, "vignette": 0.25})
def _(x):
    r = courbe_s(x[:, 0], 1.35)
    g = courbe_s(x[:, 1], 1.25) ** 0.92
    b = niveaux(x[:, 2], noir_out=0.18, blanc_out=0.82)
    return sat(np.stack([r, g, b], -1), 1.15)


@look("desature", "Désaturé", "Tons", "Couleurs retenues, image sobre et réaliste.", {"grain": 0.03})
def _(x):
    return gains(courbe_s(sat(x, 0.45), 1.1), 0.98, 1.0, 1.03)


@look("technicolor", "Technicolor", "Cinéma", "Trichromie des années 50 : rouges profonds, primaires éclatantes.", {"grain": 0.03})
def _(x):
    r, g, b = x[:, 0], x[:, 1], x[:, 2]
    mr = 1 - (r - (g + b) / 2)
    mg = 1 - (g - (r + b) / 2)
    mb = 1 - (b - (r + g) / 2)
    t = np.stack([r * mg * mb, g * mr * mb, b * mr * mg], -1)
    y = melange(x, t, 0.55)
    return sat(courbe_s(y, 1.18), 1.2)


@look("duotone", "Duotone", "Palettes", "Deux couleurs seulement : bleu nuit dans les ombres, pêche dans les lumières.")
def _(x):
    return degrade(courbe_s(x, 1.1), [(0, "#1c1a4a"), (1, "#ffc46b")])


@look("lavis-rouge", "Lavis rouge", "Teintes", "Toute l'image baigne dans le rouge : tension, danger, club.",
      {"vignette": 0.35})
def _(x):
    y = gains(sat(x, 0.35), 1.25, 0.8, 0.8)
    return melange(y, degrade(x, [(0, "#120000"), (0.6, "#c2272d"), (1, "#ffd9cc")]), 0.45)


@look("sans-blanchiment", "Sans blanchiment", "Cinéma", "Bleach bypass : contraste dur, couleurs lavées, aspect métallique.",
      {"grain": 0.05})
def _(x):
    l = luma(x)[..., None]
    y = melange(x, superposition(x, l), 0.7)
    return courbe_s(sat(y, 0.55), 1.15)


@look("hyper-sature", "Hyper-saturé", "Tons", "Couleurs poussées au maximum sans brûler les aplats.")
def _(x):
    hsv = vers_hsv(x)
    hsv[:, 1] = 1 - (1 - hsv[:, 1]) ** 2.2
    return courbe_s(depuis_hsv(hsv), 1.08)


@look("negatif-couleur", "Négatif couleur", "Effets spéciaux", "Image inversée avec le masque orangé d'une pellicule négative.")
def _(x):
    y = 1 - x
    return y * np.array([0.95, 0.72, 0.5]) + np.array([0.05, 0.03, 0.0])


@look("ambre-chaud", "Ambre chaud", "Teintes", "Lumière dorée de fin de journée, chaleureuse et douce.",
      {"vignette": 0.2, "halo": 0.15})
def _(x):
    y = gains(x, 1.12, 1.0, 0.78)
    y = virage(y, "#4a2a12", "#ffb347", 0.25, 0.3)
    return sat(courbe_s(y, 1.05), 1.05)


@look("pastel", "Pastel", "Palettes", "Noirs levés, contraste doux, teintes rose et lavande.")
def _(x):
    y = niveaux(x, gamma=1.1, noir_out=0.12, blanc_out=0.97)
    y = sat(courbe_s(y, 0.85), 0.75)
    return virage(y, "#9bb7ff", "#ffc7d9", 0.2, 0.25)


@look("bleu-froid", "Bleu froid", "Teintes", "Ambiance froide et clinique, ombres bleues.", {"vignette": 0.2})
def _(x):
    y = gains(x, 0.88, 0.98, 1.15)
    y = virage(y, "#1d3d7a", "#cfe6ff", 0.35, 0.15)
    return courbe_s(sat(y, 0.85), 1.08)


@look("vert-matrix", "Vert Matrix", "Teintes", "Vert numérique dans toute l'image, contraste froid.",
      {"grain": 0.04, "vignette": 0.35})
def _(x):
    y = gains(sat(x, 0.5), 0.82, 1.08, 0.78)
    y = virage(y, "#0b2a12", "#c9ffb0", 0.4, 0.2)
    return courbe_s(y, 1.2)


@look("teinte-jaune", "Teinte jaune", "Teintes", "Dominante jaune chaude et poussiéreuse.", {"grain": 0.04})
def _(x):
    y = gains(sat(x, 0.9), 1.1, 1.02, 0.65)
    y = virage(y, "#5a4410", "#ffd34d", 0.2, 0.35)
    return courbe_s(y, 1.1)


@look("high-key", "High-key aérien", "Tons", "Lumineux, aéré, presque surexposé : mode, beauté, lifestyle.",
      {"halo": 0.3})
def _(x):
    y = niveaux(x, gamma=1.45, noir_out=0.06)
    y = sat(courbe_s(y, 0.85), 0.85)
    return virage(y, None, "#fff4e6", 0, 0.2)


@look("lavis-magenta", "Lavis magenta", "Teintes", "Dominante magenta, néons et nuits urbaines.", {"vignette": 0.3})
def _(x):
    y = gains(sat(x, 0.6), 1.12, 0.82, 1.1)
    return melange(y, degrade(x, [(0, "#14001a"), (0.55, "#b8357a"), (1, "#ffe0f0")]), 0.35)


@look("complementaire", "Palette complémentaire", "Palettes", "Toutes les teintes tirées vers l'or et le bleu violet, deux pôles opposés.")
def _(x):
    y = attirer_teintes(x, [45, 225], 0.7)
    return courbe_s(sat(y, 1.15), 1.1)


@look("analogue", "Palette analogue", "Palettes", "Teintes voisines rouge-orange-jaune, harmonie chaude.")
def _(x):
    # les teintes sont ramenées dans une bande de ±50° autour de l'orange ;
    # celles qui en sont loin perdent leur saturation (pas de cassure dans les bleus)
    hsv = vers_hsv(x)
    d = ((hsv[:, 0] * 360 - 25 + 180) % 360) - 180
    hsv[:, 0] = ((25 + 50 * np.tanh(d / 50)) % 360) / 360
    hsv[:, 1] *= 0.3 + 0.7 * np.exp(-((np.maximum(np.abs(d) - 50, 0) / 60) ** 2))
    return sat(depuis_hsv(hsv), 1.1)


@look("monochrome", "Palette monochrome", "Palettes", "Une seule teinte (bleu acier) déclinée en valeurs.")
def _(x):
    hsv = vers_hsv(x)
    hsv[:, 0] = 205 / 360
    hsv[:, 1] = 0.2 + 0.55 * hsv[:, 1]
    return courbe_s(depuis_hsv(hsv), 1.08)


@look("virage-partiel", "Split toning", "Palettes", "Ombres bleues, hautes lumières orangées, couleurs d'origine gardées.")
def _(x):
    return virage(x, "#1f4e8c", "#ffb84d", 0.6, 0.5)


@look("noirs-ecrases", "Noirs écrasés", "Tons", "Ombres bouchées, contraste fort, image dense.", {"vignette": 0.25})
def _(x):
    y = courbe_s(niveaux(x, noir_in=0.09), 1.12)
    l = luma(y)[..., None]
    return melange(y, np.repeat(l, 3, -1), (1 - np.clip(l, 0, 1)) ** 3 * 0.5)


@look("noirs-leves", "Noirs levés", "Tons", "Noirs délavés façon matte, rendu doux et nostalgique.", {"grain": 0.04})
def _(x):
    y = sat(niveaux(x, noir_out=0.11, blanc_out=0.95), 0.92)
    return virage(y, "#3c4b5a", None, 0.15, 0)


@look("pellicule-tirage", "Émulation tirage film", "Cinéma", "Copie d'exploitation cinéma : pied et épaule doux, ombres cyan, lumières chaudes.",
      {"grain": 0.05, "halo": 0.15, "couleurHalo": "#ff6a3d"})
def _(x):
    y = niveaux(courbe_s(x, 1.25), noir_out=0.02, blanc_out=0.96)
    y = virage(y, "#1a5560", "#ffcf8a", 0.25, 0.2)
    y = teinte_ciblee(y, 0, 25, s=1.15)
    y = teinte_ciblee(y, 110, 40, decalage=12, s=0.85)
    return sat(y, 1.05)


@look("kodachrome", "Kodachrome", "Cinéma", "Rouges et jaunes intenses, bleus profonds, contraste riche.", {"grain": 0.05})
def _(x):
    y = courbe_s(x, 1.3)
    y = teinte_ciblee(y, 5, 25, s=1.35, v=0.95)
    y = teinte_ciblee(y, 50, 20, s=1.25)
    y = teinte_ciblee(y, 220, 35, s=1.2, v=0.9)
    y = teinte_ciblee(y, 110, 35, decalage=-10, s=0.95)
    return gains(y, 1.05, 1.0, 0.94)


@look("verts-fuji", "Verts Fuji", "Cinéma", "Verts tirés vers le cyan, peaux rosées, douceur japonaise.", {"grain": 0.04})
def _(x):
    y = teinte_ciblee(x, 110, 45, decalage=25, s=0.8)
    y = teinte_ciblee(y, 25, 20, decalage=-6)
    y = virage(y, "#1d4a4a", "#f4f0e0", 0.2, 0.1)
    return sat(courbe_s(y, 0.95), 0.92)


@look("nuit-americaine", "Nuit américaine", "Effets spéciaux", "Day for night : une scène de jour transformée en nuit bleutée.",
      {"vignette": 0.4, "grain": 0.04})
def _(x):
    y = niveaux(x, gamma=0.55) * 0.62
    y = gains(sat(y, 0.35), 0.7, 0.9, 1.35)
    return courbe_s(y, 1.1)


@look("infrarouge", "Infrarouge", "Effets spéciaux", "Fausses couleurs façon Aerochrome : la végétation devient rose-rouge, le ciel bleu profond.")
def _(x):
    r, g, b = x[:, 0], x[:, 1], x[:, 2]
    # estimation de l'infrarouge : forte sur la végétation, faible sur l'eau et le ciel
    ir = np.clip(0.45 * r + 1.8 * g * np.clip((g - b) * 5, 0, 1), 0, 1)
    y = np.stack([ir, r, 0.9 * g], -1)  # couches de l'Aerochrome : IR→rouge, rouge→vert, vert→bleu
    return courbe_s(sat(y, 1.3), 1.12)


@look("neo-noir", "Néo-noir", "Cinéma", "Presque noir et blanc, seuls le cyan et le magenta survivent.",
      {"vignette": 0.45, "grain": 0.06})
def _(x):
    hsv = vers_hsv(x)
    garde = np.maximum(_poids_teinte(hsv[:, 0], 300, 35), _poids_teinte(hsv[:, 0], 185, 30))
    hsv[:, 1] = hsv[:, 1] * (0.15 + 0.85 * garde)
    y = courbe_s(niveaux(depuis_hsv(hsv), noir_in=0.05), 1.35)
    return virage(y, "#0b1a2e", None, 0.35, 0)


@look("vintage-70", "Vintage années 70", "Cinéma", "Tons bruns et crème, verts olive, pellicule fanée.",
      {"grain": 0.09, "vignette": 0.3})
def _(x):
    y = gains(niveaux(x, noir_out=0.08, blanc_out=0.92), 1.08, 1.0, 0.78)
    y = virage(sat(y, 0.78), "#3b2a1a", "#ffe0a6", 0.3, 0.3)
    y = teinte_ciblee(y, 110, 45, decalage=-20, s=0.8)
    return courbe_s(y, 0.95)


@look("vert-malade", "Vert malade", "Teintes", "Vert-jaune maladif façon thriller, malaise garanti.", {"vignette": 0.3})
def _(x):
    y = gains(sat(x, 0.55), 0.92, 1.06, 0.8)
    y = virage(y, "#1e2b14", "#d7e08a", 0.3, 0.35)
    return courbe_s(y, 1.15)


@look("vision-nocturne", "Vision nocturne", "Effets spéciaux", "Intensificateur de lumière : phosphore vert, grain fort.",
      {"grain": 0.25, "vignette": 0.6, "halo": 0.4, "couleurHalo": "#7dff8a"})
def _(x):
    l = niveaux(luma(x), noir_in=0.02, blanc_in=0.85, gamma=0.95)
    return degrade(np.repeat(l[:, None], 3, -1), [(0, "#000d03"), (0.45, "#0f7a22"), (0.8, "#5fe36b"), (1, "#e0ffd9")])


@look("thermique", "Thermique", "Effets spéciaux", "Caméra thermique : la luminosité devient une carte de chaleur.")
def _(x):
    return degrade(x, [(0, "#000010"), (0.2, "#2b0a6b"), (0.4, "#9b1a8a"), (0.6, "#ff3d2e"),
                       (0.8, "#ffb11a"), (1, "#ffffe0")])


@look("tons-terre", "Tons terre", "Palettes", "Bruns, ocres et olives, bleus éteints : naturel et brut.", {"grain": 0.03})
def _(x):
    y = teinte_ciblee(x, 110, 45, decalage=-35, s=0.6)
    y = teinte_ciblee(y, 215, 40, s=0.45)
    y = gains(sat(y, 0.8), 1.05, 1.0, 0.88)
    return virage(courbe_s(y, 1.05), "#2e2418", None, 0.2, 0)


@look("hautes-lumieres-brulees", "Hautes lumières brûlées", "Tons", "Surexposition assumée, blancs qui débordent, ambiance rêve ou souvenir.",
      {"halo": 0.6, "seuilHalo": 0.6})
def _(x):
    y = np.clip(x * 1.5 + 0.04, 0, 1)
    return gains(sat(courbe_s(y, 0.9), 0.85), 1.04, 1.0, 0.95)


# ---------------------------------------------------------------- cuisson en .cube

def grille(taille=TAILLE):
    v = np.linspace(0, 1, taille)
    b, g, r = np.meshgrid(v, v, v, indexing="ij")  # R varie le plus vite dans un .cube
    return np.stack([r.ravel(), g.ravel(), b.ravel()], -1)


def ecrire_cube(chemin: Path, titre: str, valeurs: np.ndarray, taille=TAILLE):
    lignes = [f'TITLE "{titre}"', f"LUT_3D_SIZE {taille}", "DOMAIN_MIN 0 0 0", "DOMAIN_MAX 1 1 1", ""]
    lignes += [f"{r:.6f} {g:.6f} {b:.6f}" for r, g, b in np.clip(valeurs, 0, 1)]
    chemin.write_text("\n".join(lignes) + "\n", encoding="utf-8")


def cuire_tous():
    DOSSIER_CUBES.mkdir(parents=True, exist_ok=True)
    INDEX_JSON.parent.mkdir(parents=True, exist_ok=True)
    g = grille()
    index = []
    for i, l in enumerate(LOOKS, 1):
        ecrire_cube(DOSSIER_CUBES / f"{l['id']}.cube", l["nom"], l["fn"](g.copy()))
        index.append({k: l[k] for k in ("id", "nom", "categorie", "description", "extras")}
                     | {"numero": i, "fichier": f"looks/{l['id']}.cube"})
    # les looks importés depuis une image de référence sont conservés
    if INDEX_JSON.exists():
        index += [l for l in json.loads(INDEX_JSON.read_text(encoding="utf-8")) if l.get("source") == "reference"]
    INDEX_JSON.write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(LOOKS)} looks cuits dans {DOSSIER_CUBES.relative_to(RACINE)}")


# ---------------------------------------------------------------- look depuis une image

def _stats_lab(img):
    lab = skc.rgb2lab(img).reshape(-1, 3)
    return lab.mean(0), lab.std(0) + 1e-6


def look_depuis_image(reference: Path, nom: str, cible: Path | None, force: float):
    """Transfert de couleur (Reinhard, espace Lab) : la LUT rapproche les statistiques de
    couleur d'un rush (ou d'une image neutre moyenne) de celles de l'image de référence."""
    from PIL import Image

    def charger(p):
        im = Image.open(p).convert("RGB")
        im.thumbnail((512, 512))
        return np.asarray(im, dtype=float) / 255

    m_ref, s_ref = _stats_lab(charger(reference))
    if cible:
        m_src, s_src = _stats_lab(charger(cible))
    else:  # image « moyenne » neutre
        m_src, s_src = np.array([52.0, 2.0, 6.0]), np.array([24.0, 10.0, 14.0])
    g = grille()
    lab = skc.rgb2lab(g.reshape(-1, 1, 3)).reshape(-1, 3)
    out = (lab - m_src) / s_src * s_ref + m_ref
    out = lab + (out - lab) * force
    rgb = skc.lab2rgb(out.reshape(-1, 1, 3)).reshape(-1, 3)
    slug = re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", nom).encode("ascii", "ignore").decode().lower()).strip("-")
    DOSSIER_CUBES.mkdir(parents=True, exist_ok=True)
    ecrire_cube(DOSSIER_CUBES / f"{slug}.cube", nom, rgb)
    index = json.loads(INDEX_JSON.read_text(encoding="utf-8")) if INDEX_JSON.exists() else []
    index = [l for l in index if l["id"] != slug]
    index.append(dict(id=slug, nom=nom, categorie="Mes looks", source="reference",
                      description=f"Créé depuis {reference.name}", extras={}, numero=len(index) + 1,
                      fichier=f"looks/{slug}.cube"))
    INDEX_JSON.write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Look « {nom} » → public/looks/{slug}.cube")
    return slug


# ---------------------------------------------------------------- planche de contrôle

def appliquer_cube(img, chemin: Path):
    """Applique un .cube (interpolation trilinéaire) : sert à vérifier les fichiers cuits."""
    lignes = [l for l in chemin.read_text(encoding="utf-8").splitlines() if re.match(r"^[-0-9.]+ [-0-9.]+ [-0-9.]+$", l)]
    t = int(round(len(lignes) ** (1 / 3)))
    lut = np.array([[float(v) for v in l.split()] for l in lignes]).reshape(t, t, t, 3)  # [b][g][r]
    p = np.clip(img, 0, 1) * (t - 1)
    i0 = np.floor(p).astype(int)
    i1 = np.minimum(i0 + 1, t - 1)
    f = p - i0
    out = 0
    for db in (0, 1):
        for dg in (0, 1):
            for dr in (0, 1):
                ir = i1[..., 0] if dr else i0[..., 0]
                ig = i1[..., 1] if dg else i0[..., 1]
                ib = i1[..., 2] if db else i0[..., 2]
                w = (f[..., 0] if dr else 1 - f[..., 0]) * (f[..., 1] if dg else 1 - f[..., 1]) * (f[..., 2] if db else 1 - f[..., 2])
                out = out + lut[ib, ig, ir] * w[..., None]
    return out


def planche(sortie: Path):
    from PIL import Image, ImageDraw, ImageFont

    ech = RACINE / "public" / "echantillons"
    sources = [ech / "paysage.jpg", ech / "coffee.png", ech / "chelsea.png", ech / "rocket.png"]
    h = 150
    imgs = []
    for s in sources:
        im = Image.open(s).convert("RGB")
        im = im.resize((int(im.width * h / im.height), h), Image.LANCZOS)
        imgs.append(np.asarray(im, dtype=float) / 255)
    largeur = sum(i.shape[1] for i in imgs) + 6 * (len(imgs) - 1)
    entete = 34
    colonnes = 2
    cel_w, cel_h = largeur + 24, h + entete + 18
    index = json.loads(INDEX_JSON.read_text(encoding="utf-8"))
    lignes_n = (len(index) + 1 + colonnes - 1) // colonnes
    W, H = cel_w * colonnes + 24, cel_h * lignes_n + 90
    toile = Image.new("RGB", (W, H), (18, 18, 20))
    d = ImageDraw.Draw(toile)
    try:
        f_t = ImageFont.truetype("/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf", 34)
        f = ImageFont.truetype("/usr/share/fonts/opentype/inter/Inter-SemiBold.otf", 19)
        f_c = ImageFont.truetype("/usr/share/fonts/opentype/inter/Inter-Regular.otf", 15)
    except OSError:
        f_t = f = f_c = ImageFont.load_default()
    d.text((24, 26), "Studio · les 34 looks (LUT seule, sans grain ni vignette)", font=f_t, fill=(240, 240, 240))
    elements = [dict(id="original", nom="Original", categorie="", numero=0)] + index
    for k, l in enumerate(elements):
        cx, cy = 24 + (k % colonnes) * cel_w, 90 + (k // colonnes) * cel_h
        etiquette = f"{l['numero']:02d}  {l['nom']}" if l["numero"] else "Original"
        d.text((cx, cy + 4), etiquette, font=f, fill=(245, 245, 245))
        if l.get("categorie"):
            d.text((cx + 8 + d.textlength(etiquette, font=f), cy + 8), l["categorie"], font=f_c, fill=(150, 150, 160))
        x = cx
        for im in imgs:
            res = im if l["id"] == "original" else appliquer_cube(im, RACINE / "public" / l["fichier"])
            toile.paste(Image.fromarray((np.clip(res, 0, 1) * 255).astype(np.uint8)), (x, cy + entete))
            x += im.shape[1] + 6
    toile.save(sortie)
    print(f"Planche → {sortie}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--planche", type=Path)
    ap.add_argument("--depuis-image", type=Path)
    ap.add_argument("--nom")
    ap.add_argument("--cible", type=Path)
    ap.add_argument("--force", type=float, default=1.0)
    a = ap.parse_args()
    if a.depuis_image:
        look_depuis_image(a.depuis_image, a.nom or a.depuis_image.stem, a.cible, a.force)
    else:
        cuire_tous()
    if a.planche:
        planche(a.planche)
