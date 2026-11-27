"use client";
import { useEffect, useState } from "react";

// Ce qui est installé sur la machine (route /api/installes), pour griser les moteurs absents.
export type Installes = { python: boolean; modules: Record<string, boolean>; whisper: Record<string, boolean>; ffmpeg: boolean };

export const TAILLES_WHISPER: Record<string, string> = { base: "0,15 Go", small: "0,5 Go", medium: "1,5 Go", "large-v3": "3 Go" };
export const INSTALLER: Record<string, string> = {
  whisperx: "pip install whisperx (carte NVIDIA conseillée)",
  demucs: "pip install demucs",
  auto_editor: "pip install auto-editor",
  earshot: "pip install -r requirements.txt",
};

export function useInstalles(forcer = false) {
  const [v, setV] = useState<Installes | null>(null);
  useEffect(() => {
    fetch(`/api/installes${forcer ? "?forcer=1" : ""}`)
      .then((r) => r.json())
      .then(setV)
      .catch(() => setV(null));
  }, [forcer]);
  return v;
}

/** Libellé d'une option selon l'installation : « (pas installé : pip install …) ». */
export const etiquette = (nom: string, present: boolean | undefined, module: string) =>
  present === false ? `${nom} — pas installé (${INSTALLER[module] ?? `pip install ${module}`})` : nom;
