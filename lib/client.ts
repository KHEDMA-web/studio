"use client";

export type ReponseOutil<T = unknown> = { code: number; json: T; texte: string };

export const outil = async <T = Record<string, unknown>>(nom: string, args: string[]) => {
  const r = await fetch("/api/outil", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ outil: nom, args }) });
  return (await r.json()) as ReponseOutil<T>;
};

export type Envoi = { ok: boolean; public: string; disque: string; erreur?: string };

/** Envoie un fichier dans public/medias (ou un sous-dossier), en flux : pas de limite de taille.
 *  `progres` reçoit la part envoyée (0..1). */
export const televerser = (f: File, o: { dossier?: string; progres?: (p: number) => void } = {}) =>
  new Promise<Envoi>((resolve) => {
    const x = new XMLHttpRequest();
    x.open("POST", "/api/televerser");
    x.setRequestHeader("Content-Type", "application/octet-stream");
    x.setRequestHeader("x-nom", encodeURIComponent(f.name));
    if (o.dossier) x.setRequestHeader("x-dossier", encodeURIComponent(o.dossier));
    x.upload.onprogress = (e) => e.lengthComputable && o.progres?.(e.loaded / e.total);
    const echec = (erreur: string) => resolve({ ok: false, public: "", disque: "", erreur });
    x.onload = () => {
      try {
        const r = JSON.parse(x.responseText) as Envoi;
        resolve(r.ok ? r : { ...r, erreur: r.erreur ?? `Envoi refusé (${x.status})` });
      } catch {
        echec(`Envoi refusé (${x.status})`);
      }
    };
    x.onerror = () => echec("Le Studio ne répond pas : envoi impossible.");
    x.onabort = () => echec("Envoi annulé.");
    x.send(f);
  });

export const poids = (o: number) => (o > 1e9 ? `${(o / 1e9).toFixed(1).replace(".", ",")} Go` : o > 1e6 ? `${Math.round(o / 1e6)} Mo` : `${Math.max(1, Math.round(o / 1e3))} ko`);
