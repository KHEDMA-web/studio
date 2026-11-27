"use client";
import { useEffect, useState } from "react";

// Ce que la timeline a besoin de savoir des fichiers : durée des vidéos, vignettes, forme d'onde des sons.
// Tout est calculé dans le navigateur et gardé en cache pour la session.

import { urlMedia as url } from "../../lib/url";

// ------------------------------------------------------------------ durée d'une vidéo ou d'un son

const durees = new Map<string, Promise<number>>();
export const dureeMedia = (chemin: string, type: "video" | "audio" = "video") => {
  if (!durees.has(chemin)) {
    durees.set(
      chemin,
      new Promise((ok) => {
        const el = document.createElement(type);
        el.preload = "metadata";
        el.onloadedmetadata = () => ok(Number.isFinite(el.duration) ? el.duration : 0);
        el.onerror = () => ok(0);
        el.src = url(chemin);
      }),
    );
  }
  return durees.get(chemin)!;
};

export const useDuree = (chemin: string | null | undefined, type: "video" | "audio" = "video") => {
  const [d, setD] = useState<number | null>(null);
  useEffect(() => {
    if (!chemin) return;
    let vivant = true;
    dureeMedia(chemin, type).then((x) => vivant && setD(x));
    return () => {
      vivant = false;
    };
  }, [chemin, type]);
  return d;
};

// ------------------------------------------------------------------ vignettes de vidéo

const vignettes = new Map<string, Promise<string>>();
let file: Promise<unknown> = Promise.resolve();
const lecteurs = new Map<string, HTMLVideoElement>();

const lecteur = (chemin: string) => {
  let v = lecteurs.get(chemin);
  if (!v) {
    v = document.createElement("video");
    v.muted = true;
    v.preload = "auto";
    v.crossOrigin = "anonymous";
    v.src = url(chemin);
    lecteurs.set(chemin, v);
  }
  return v;
};

const attendre = (v: HTMLVideoElement, evt: string) => new Promise<void>((ok) => v.addEventListener(evt, () => ok(), { once: true }));

/** Image de la vidéo à l'instant t (en secondes), en petite taille. Les demandes passent une par une. */
export const vignetteVideo = (chemin: string, t: number, hauteur = 96): Promise<string> => {
  const cle = `${chemin}@${t.toFixed(1)}`;
  if (!vignettes.has(cle)) {
    const p = file.then(async () => {
      const v = lecteur(chemin);
      if (v.readyState < 1) await attendre(v, "loadedmetadata");
      v.currentTime = Math.min(Math.max(0, t), Math.max(0, v.duration - 0.05));
      await attendre(v, "seeked");
      const c = document.createElement("canvas");
      c.height = hauteur;
      c.width = Math.round((hauteur * v.videoWidth) / Math.max(1, v.videoHeight));
      c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.7);
    });
    file = p.catch(() => null);
    vignettes.set(cle, p.catch(() => ""));
  }
  return vignettes.get(cle)!;
};

export const useVignettes = (chemin: string, type: "video" | "image", instants: number[]) => {
  const [images, setImages] = useState<string[]>([]);
  const cle = instants.map((t) => t.toFixed(1)).join(",");
  useEffect(() => {
    if (type === "image") {
      setImages(instants.map(() => url(chemin)));
      return;
    }
    let vivant = true;
    Promise.all(instants.map((t) => vignetteVideo(chemin, t))).then((r) => vivant && setImages(r));
    return () => {
      vivant = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chemin, type, cle]);
  return images;
};

// ------------------------------------------------------------------ forme d'onde

export type Onde = { pics: Float32Array; parSeconde: number; duree: number };
const ondes = new Map<string, Promise<Onde | null>>();

export const onde = (chemin: string): Promise<Onde | null> => {
  if (!ondes.has(chemin)) {
    ondes.set(
      chemin,
      (async () => {
        try {
          const brut = await fetch(url(chemin)).then((r) => r.arrayBuffer());
          const ctx = new OfflineAudioContext(1, 1, 44100);
          const audio = await ctx.decodeAudioData(brut);
          const parSeconde = 100;
          const n = Math.max(1, Math.ceil(audio.duration * parSeconde));
          const pics = new Float32Array(n);
          const pas = audio.sampleRate / parSeconde;
          for (let canal = 0; canal < audio.numberOfChannels; canal++) {
            const d = audio.getChannelData(canal);
            for (let i = 0; i < n; i++) {
              let max = 0;
              const fin = Math.min(d.length, (i + 1) * pas);
              for (let k = Math.floor(i * pas); k < fin; k += 4) max = Math.max(max, Math.abs(d[k]));
              pics[i] = Math.max(pics[i], max);
            }
          }
          return { pics, parSeconde, duree: audio.duration };
        } catch {
          return null;
        }
      })(),
    );
  }
  return ondes.get(chemin)!;
};

export const useOnde = (chemin: string | null | undefined) => {
  const [o, setO] = useState<Onde | null>(null);
  useEffect(() => {
    if (!chemin) {
      setO(null);
      return;
    }
    let vivant = true;
    onde(chemin).then((x) => vivant && setO(x));
    return () => {
      vivant = false;
    };
  }, [chemin]);
  return o;
};
