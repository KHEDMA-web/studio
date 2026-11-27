import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";

// Tout ce qu'on a fabriqué : les projets (montages, stories, posts) et les fichiers sortis
// dans public/exports. Sert la page Bibliothèque, pour ne plus perdre une vidéo finie.

type Sortie = { fichier: string; url: string; type: "video" | "image"; taille: number; date: number };
type Entree = {
  id: string;
  nom: string;
  genre: "montage" | "publication" | "modele";
  sorte: string; // « Montage », « Story », « Post », « Carrousel »…
  modifie: number;
  sorties: Sortie[];
  // pour un projet pas encore exporté : sa première image, et de quoi le décrire
  apercu?: { url: string; type: "video" | "image"; t: number } | null;
  infos?: string;
};

const enc = (chemin: string) => "/" + chemin.split("/").map(encodeURIComponent).join("/");

const typeDe = (f: string): "video" | "image" | null =>
  /\.(mp4|mov|webm|m4v)$/i.test(f) ? "video" : /\.(png|jpe?g|webp)$/i.test(f) ? "image" : null;

/** Les fichiers de public/exports, rangés par identifiant de projet. */
async function sorties(racine: string) {
  const parId = new Map<string, Sortie[]>();
  const dossier = path.join(racine, "public", "exports");
  const parcourir = async (rel: string) => {
    let entrees;
    try {
      entrees = await fs.readdir(path.join(dossier, rel), { withFileTypes: true });
    } catch {
      return; // pas encore d'export
    }
    for (const e of entrees) {
      const relatif = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        await parcourir(relatif);
        continue;
      }
      const type = typeDe(e.name);
      if (!type) continue;
      const st = await fs.stat(path.join(dossier, relatif));
      // « demo-montage.mp4 » ou « demo-story/diapo-1.png » → projet « demo-montage » / « demo-story »
      const id = relatif.includes("/") ? relatif.split("/")[0] : relatif.replace(/\.[^.]+$/, "").replace(/_whatsapp$/, "");
      const l = parId.get(id) ?? [];
      l.push({ fichier: relatif, url: `/exports/${relatif}`, type, taille: st.size, date: st.mtimeMs });
      parId.set(id, l);
    }
  };
  await parcourir("");
  return parId;
}

export async function GET() {
  const racine = process.cwd();
  const parId = await sorties(racine);
  const entrees: Entree[] = [];

  let dossiers: string[] = [];
  try {
    dossiers = (await fs.readdir(path.join(racine, "projects"), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    /* aucun projet */
  }

  for (const id of dossiers) {
    for (const [nomFichier, genre] of [["projet.json", "montage"], ["publication.json", "publication"], ["modele.json", "modele"]] as const) {
      const chemin = path.join(racine, "projects", id, nomFichier);
      let brut: string;
      try {
        brut = await fs.readFile(chemin, "utf8");
      } catch {
        continue;
      }
      let d: {
        nom?: string;
        mode?: string;
        type?: string;
        format?: { largeur: number; hauteur: number };
        clips?: { source: string; type: "video" | "image"; duree: number; entree?: number; vitesse?: number }[];
        titres?: unknown[];
        diapos?: { photo?: string }[];
      } = {};
      try {
        d = JSON.parse(brut);
      } catch {
        continue; // fichier abîmé : on l'ignore plutôt que de casser la page
      }
      const st = await fs.stat(chemin);
      const sorte =
        genre === "modele"
          ? "Motion design (modèle)"
          : genre === "montage"
          ? d.mode === "mixte"
            ? "Montage + motion"
            : "Montage"
          : d.type === "story"
            ? "Story"
            : d.type === "carrousel"
              ? "Carrousel"
              : "Post";
      const l = (parId.get(id) ?? []).sort((a, b) => b.date - a.date);
      const premier = d.clips?.[0];
      const photo = d.diapos?.find((x) => x.photo)?.photo;
      const apercu = premier
        ? { url: enc(premier.source), type: premier.type, t: (premier.entree ?? 0) + Math.min(0.5, premier.duree / 2) }
        : photo
          ? { url: enc(photo), type: "image" as const, t: 0 }
          : null;
      const duree = (d.clips ?? []).reduce((s, c) => s + c.duree, 0);
      const ratio = d.format ? (d.format.largeur === d.format.hauteur ? "1:1" : d.format.largeur > d.format.hauteur ? "horizontal" : "vertical") : "";
      const infos = genre === "montage"
        ? [d.clips?.length ? `${d.clips.length} plan${d.clips.length > 1 ? "s" : ""}` : null, duree ? `${Math.round(duree)} s` : null, d.titres?.length ? `${d.titres.length} titre${d.titres.length > 1 ? "s" : ""}` : null, ratio].filter(Boolean).join(" · ")
        : genre === "publication" && d.diapos ? `${d.diapos.length} diapo${d.diapos.length > 1 ? "s" : ""}` : undefined;
      entrees.push({ id, nom: d.nom ?? id, genre, sorte, modifie: st.mtimeMs, sorties: l, apercu, infos });
    }
  }

  // les exports dont le projet a disparu : on les montre quand même, c'est du travail fini
  for (const [id, l] of parId) {
    if (entrees.some((e) => e.id === id)) continue;
    entrees.push({ id, nom: id, genre: "montage", sorte: "Projet supprimé", modifie: Math.max(...l.map((s) => s.date)), sorties: l.sort((a, b) => b.date - a.date) });
  }

  entrees.sort((a, b) => Math.max(b.modifie, b.sorties[0]?.date ?? 0) - Math.max(a.modifie, a.sorties[0]?.date ?? 0));
  return NextResponse.json(entrees);
}
