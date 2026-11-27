"""Banque de bruitages du studio, synthétisés une fois (aucun crédit). Lancer : python3 scripts/make_sfx.py"""
import numpy as np, soundfile as sf, os
sr = 44100
rng = np.random.default_rng(5)
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "sfx")
os.makedirs(OUT, exist_ok=True)
base = 440 * 2 ** ((6 - 9) / 12)  # tonique F#4, accordée sur la musique Barbacane
note = lambda st: base * 2 ** (st / 12)
def env(n, a=0.003, d=0.2):
    t = np.arange(n) / sr
    return np.minimum(1, t / a) * np.exp(-t / d)
def save(name, x):
    x = np.asarray(x, dtype=float); x = x / max(1e-9, np.abs(x).max()) * 0.9
    sf.write(os.path.join(OUT, name + ".wav"), x, sr)
def click():
    n = int(0.09 * sr); t = np.arange(n) / sr
    x = rng.standard_normal(n) * np.exp(-t * 400) * 0.5 + np.sin(2 * np.pi * 3100 * t) * np.exp(-t * 600) * 0.6
    k = int(0.055 * sr); x[k:] += rng.standard_normal(n - k) * np.exp(-(t[k:] - t[k]) * 500) * 0.25
    return x
def tick(f=2600):
    n = int(0.04 * sr); t = np.arange(n) / sr
    return np.sin(2 * np.pi * f * t) * np.exp(-t * 260) + rng.standard_normal(n) * np.exp(-t * 700) * 0.3
def blip(st, d=0.18):
    n = int(0.5 * sr); t = np.arange(n) / sr; f = note(st)
    return env(n, 0.004, d) * (np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * 2 * f * t))
def chime():
    n = int(1.4 * sr); t = np.arange(n) / sr
    a = env(n, 0.002, 0.5) * (np.sin(2 * np.pi * note(12) * t) + 0.3 * np.sin(2 * np.pi * note(24) * t))
    b = np.zeros(n); k = int(0.11 * sr)
    b[k:] = env(n - k, 0.002, 0.6) * (np.sin(2 * np.pi * note(19) * t[:n - k]) + 0.3 * np.sin(2 * np.pi * note(31) * t[:n - k]))
    return a + b
def thump(f0=95):
    n = int(0.45 * sr); t = np.arange(n) / sr; f = f0 * np.exp(-t * 7) + 40
    return np.sin(2 * np.pi * np.cumsum(f) / sr) * np.exp(-t * 8)
def whoosh(d=0.5, up=True):
    n = int(d * sr); x = rng.standard_normal(n); t = np.arange(n) / sr; e = np.sin(np.pi * t / d) ** 2
    y = np.zeros(n); a = 0.0
    for i in range(n):
        k = i / n if up else 1 - i / n; c = 0.02 + 0.35 * k; a += c * (x[i] - a); y[i] = a
    return y * e
def swish(d=0.3):
    n = int(d * sr); x = rng.standard_normal(n); t = np.arange(n) / sr; e = np.sin(np.pi * t / d) ** 1.5
    return (np.convolve(x, np.ones(30) / 30, "same") - np.convolve(x, np.ones(300) / 300, "same")) * e
def shimmer(d=1.4):
    n = int(d * sr); t = np.arange(n) / sr; s = np.zeros(n)
    for i, st in enumerate([12, 15, 19, 24]): s += np.sin(2 * np.pi * note(st) * t + i) * env(n, 0.02 + i * 0.03, 0.5)
    return s
def typing(chars=36, d=1.2):
    n = int((d + 0.05) * sr); x = np.zeros(n)
    for i in range(chars):
        k = tick(2200 + (i * 131) % 900); j = int(i * d / chars * sr); x[j:j + len(k)] += k * 0.6
    return x
save("clic", click()); save("tic", tick()); save("carillon", chime())
save("impact-grave", thump(85)); save("impact-moyen", thump(120)); save("impact-leger", thump(150))
save("whoosh-montee", whoosh(0.55, True)); save("whoosh-descente", whoosh(0.5, False))
save("swish", swish(0.32)); save("swish-long", swish(0.9)); save("scintillement", shimmer(1.4))
save("frappe-clavier", typing())
for st in [0, 3, 5, 7, 10, 12, 15, 19]: save(f"note-{st}", blip(st))
print(sorted(os.listdir(OUT)))
