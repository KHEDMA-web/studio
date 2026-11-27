import { execFile } from "node:child_process";
import path from "node:path";

// Lance un outil Python du dossier outils/ et renvoie sa sortie JSON.
// Liste blanche : l'interface ne peut appeler que ces scripts.
export const OUTILS = {
  elevenlabs: "outils/elevenlabs.py",
  sons: "outils/sons.py",
  transcrire: "outils/transcrire.py",
  montage: "outils/montage.py",
  looks: "outils/looks.py",
  exporter: "outils/exporter.py",
} as const;

export type NomOutil = keyof typeof OUTILS;
export const RACINE = process.cwd();
export const PYTHON = process.env.STUDIO_PYTHON || (process.platform === "win32" ? "py" : "python3");

/** Environnement des outils Python : UTF-8 partout. Sans ça, Windows lit et écrit les fichiers en cp1252
 *  (accents des sous-titres abîmés, export qui plante sur un emoji ou un guillemet typographique). */
export const ENV_PYTHON = { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" };

export const lancerOutil = (outil: NomOutil, args: string[], o: { timeoutMs?: number; signal?: AbortSignal } = {}) =>
  new Promise<{ code: number; json: unknown; texte: string; arrete?: boolean }>((resolve) => {
    execFile(
      PYTHON,
      [path.join(RACINE, OUTILS[outil]), ...args],
      { cwd: RACINE, timeout: o.timeoutMs ?? 15 * 60 * 1000, maxBuffer: 32 * 1024 * 1024, env: ENV_PYTHON, signal: o.signal, windowsHide: true },
      (err, stdout, stderr) => {
        if (o.signal?.aborted) return resolve({ code: 1, json: null, texte: "Arrêté.", arrete: true });
        const code = err && "code" in err && typeof err.code === "number" ? err.code : err ? 1 : 0;
        const texte = (stdout || "").trim();
        let json: unknown = null;
        try {
          json = JSON.parse(texte);
        } catch {
          const derniere = texte.split("\n").filter(Boolean).pop() ?? "";
          try {
            json = JSON.parse(derniere);
          } catch {
            json = null;
          }
        }
        // en cas d'échec, le message utile est sur la sortie d'erreur (SystemExit, traceback)
        resolve({ code, json, texte: code === 0 ? texte || (stderr || "").trim() : [(stderr || "").trim(), texte].filter(Boolean).join("\n") });
      },
    );
  });
