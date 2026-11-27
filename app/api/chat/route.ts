import { NextResponse } from "next/server";
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { ProjetMontageSchema, PublicationSchema, TemplateSchema } from "../../../engine/schema";
import { FICHIER, ecrireSession, lireSession, preparerAtelier, type Genre } from "../../../lib/atelier-chat";
import { ecrireAtomique, instantane } from "../../../lib/projets";

export const dynamic = "force-dynamic";
export const maxDuration = 600;

// Le chat du Studio passe par Claude Code (commande `claude`), donc par ton abonnement, sans clé d'API :
// la variable ANTHROPIC_API_KEY est retirée de l'environnement pour que la facturation API ne s'active pas.
// - Claude travaille dans un dossier à part (.studio/chat/…) sur une copie du projet : il ne peut pas toucher au code.
// - Le message lui arrive par l'entrée standard (sous Windows, un message passé en argument serait coupé aux espaces).
// - La conversation reprend d'un message à l'autre (--resume), jusqu'à « Nouvelle conversation ».
type Reponse = { ok: boolean; texte: string; sessionId: string | null; sessionInconnue?: boolean };

const lancerClaude = (prompt: string, cwd: string, sessionId: string | null) =>
  new Promise<Reponse>((resolve) => {
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    const args = ["-p", "--output-format", "json", "--permission-mode", "acceptEdits", "--allowedTools", "Read", "Edit", "Write", "Glob", "Grep"];
    if (sessionId) args.push("--resume", sessionId);
    const proc = spawn(process.env.STUDIO_CLAUDE || "claude", args, { cwd, env, shell: process.platform === "win32", windowsHide: true });
    let out = "";
    let err = "";
    const minuteur = setTimeout(() => proc.kill(), 5 * 60 * 1000);
    proc.stdout.on("data", (c) => (out += c));
    proc.stderr.on("data", (c) => (err += c));
    proc.stdin.on("error", () => {});
    proc.stdin.end(prompt, "utf8");
    proc.on("error", () => {
      clearTimeout(minuteur);
      resolve({ ok: false, sessionId: null, texte: "Claude Code est introuvable. Installe-le et connecte-toi une fois avec ton abonnement (commande « claude » dans un terminal)." });
    });
    proc.on("close", (code) => {
      clearTimeout(minuteur);
      try {
        const j = JSON.parse(out);
        resolve({ ok: !j.is_error && code === 0, texte: j.result ?? err, sessionId: j.session_id ?? null });
      } catch {
        const texte = (err || out || `Claude Code s'est arrêté (code ${code}).`).slice(0, 800);
        resolve({ ok: false, texte, sessionId: null, sessionInconnue: Boolean(sessionId) && /session|conversation/i.test(texte) });
      }
    });
  });

// Ce que le chat sait de chaque genre de projet.
const GENRES = {
  publication: {
    schema: PublicationSchema,
    contexte: "Fichier à modifier : publication.json (une story, un post ou un carrousel ; schéma PublicationSchema). Gabarits et chartes : reference/studio.md et reference/chartes/.",
    regles: "*mot* = mot mis en accent.",
  },
  montage: {
    schema: ProjetMontageSchema,
    contexte: [
      "Fichier à modifier : projet.json (un montage vidéo ; schéma ProjetMontageSchema, détails dans reference/studio.md, section « Projet de montage »).",
      "Les clips s'enchaînent dans l'ordre du tableau ; la transition d'un clip mène au suivant et le chevauche de sa durée. Temps en secondes.",
      "Transitions : reference/transitions.txt. Looks : reference/looks.json. Styles de sous-titres : reference/styles-sous-titres.json. Médias : reference/medias.txt. Bruitages : reference/sons.txt.",
    ].join("\n"),
    regles: "Garde les horodatages des mots de sous-titres (debut, fin) sauf demande explicite : tu peux corriger leur texte. Un mot entre *étoiles* passe en couleur d'accent.",
  },
  modele: {
    schema: TemplateSchema,
    contexte: [
      "Fichier à modifier : modele.json (une vidéo fabriquée à partir d'un modèle de motion design ; schéma TemplateSchema).",
      "Tu ne peux toucher QUE pistes.titres[] et pistes.pastilles[] : leurs champs texte, surtitre, icone, debut et fin.",
      "Tout le reste appartient au modèle et doit rester identique au caractère près : format, mood, ressorts, medias,",
      "et les autres pistes (camera, disposition, morph, ecranPatron, telephoneEquipe, grandMoment, lien, bruitages).",
      "Les temps sont en secondes. Un titre peut commencer avant 0 (il entre depuis le hors-champ).",
    ].join("\n"),
    regles:
      "*mot* = mot mis en accent. Un retour à la ligne dans un texte s'écrit \\n. " +
      "Ne change ni l'ordre ni le nombre des titres et pastilles sans demande explicite.",
  },
} as const;

/** Sérialisation stable : l'ordre des clés ne compte pas, seules les valeurs comptent.
 *  Sans ça, un fichier réécrit par Claude avec les clés dans un autre ordre passerait pour modifié. */
const stable = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
};

/** Ce qui appartient au modèle et que le chat n'a pas le droit de changer. */
const choregraphie = (o: unknown) => {
  const d = JSON.parse(JSON.stringify(o)) as { pistes?: Record<string, unknown> };
  if (d.pistes) {
    delete d.pistes.titres;
    delete d.pistes.pastilles;
  }
  return stable(d);
};

export async function POST(req: Request) {
  const { id, message, refs, genre: g, nouvelle } = (await req.json()) as {
    id: string;
    message: string;
    genre?: string;
    nouvelle?: boolean;
    refs: { etiquette: string; chemin: string; valeur: string }[];
  };
  if (!/^[\w-]+$/.test(id) || typeof message !== "string") return NextResponse.json({ ok: false, reponse: "Requête invalide" }, { status: 400 });
  const genre: Genre = g === "montage" ? "montage" : g === "modele" ? "modele" : "publication";
  const conf = GENRES[genre];

  let atelier;
  try {
    atelier = await preparerAtelier(genre, id);
  } catch {
    return NextResponse.json({ ok: false, reponse: "Projet introuvable : enregistre-le d'abord." });
  }
  // projet-modèle déverrouillé : le chat peut tout changer, pas seulement les textes
  let libre = false;
  if (genre === "modele") {
    try {
      libre = Boolean(JSON.parse(atelier.contenu).libre);
    } catch {
      /* fichier illisible : on reste prudent */
    }
  }

  if (nouvelle) await ecrireSession(genre, id, null);
  const session = await lireSession(genre, id);

  const elements = (refs ?? []).map((r) => `- ${r.etiquette} = ${r.chemin}, valeur actuelle : ${r.valeur}`).join("\n");
  const prompt = [
    "Tu es le chat du Studio d'Anis (consignes : CLAUDE.md de ce dossier). Réponds en français.",
    genre === "modele" && libre
      ? [
          "Fichier à modifier : modele.json (une vidéo de motion design, schéma TemplateSchema).",
          "Ce projet est DÉVERROUILLÉ : tu peux changer la chorégraphie aussi — ressorts, pistes camera,",
          "disposition, morph, ecranPatron, telephoneEquipe, grandMoment, lien, bruitages, et les médias.",
          "Va doucement : ces pistes sont calées à l'image près. Change le moins de valeurs possible,",
          "explique ce que tu as touché, et garde le JSON conforme au schéma.",
        ].join("\n")
      : conf.contexte,
    session ? "Le fichier reflète l'état actuel du projet : relis-le avant de le modifier." : "",
    elements ? `Éléments désignés par Anis :\n${elements}` : "",
    `Demande d'Anis : ${message}`,
    `Règles : modifie seulement ${FICHIER[genre]} et garde-le valide. ${conf.regles} N'invente aucun avis client, note ou chiffre présenté comme réel.`,
    "Termine par une ou deux phrases courtes qui disent ce que tu as changé.",
  ].filter(Boolean).join("\n\n");

  let r = await lancerClaude(prompt, atelier.dossier, session);
  if (!r.ok && r.sessionInconnue) {
    // conversation introuvable (Claude Code réinstallé, historique effacé…) : on repart d'une nouvelle
    await ecrireSession(genre, id, null);
    r = await lancerClaude(prompt, atelier.dossier, null);
  }
  if (r.sessionId) await ecrireSession(genre, id, r.sessionId);

  // la copie modifiée doit rester conforme ; sinon le projet ne bouge pas
  let nouveau: string;
  try {
    nouveau = await fs.readFile(path.join(atelier.dossier, FICHIER[genre]), "utf8");
    const verifie = conf.schema.safeParse(JSON.parse(nouveau));
    if (!verifie.success) {
      const detail = verifie.error.issues
        .slice(0, 3)
        .map((i: { path: PropertyKey[]; message: string }) => `${i.path.join(".")} : ${i.message}`)
        .join(" ; ");
      return NextResponse.json({ ok: false, reponse: `La modification proposée cassait le projet (${detail}) : rien n'a changé. Reformule ta demande.` });
    }
    // un modèle se remplit, il ne se réécrit pas — sauf si Anis a déverrouillé la chorégraphie
    if (genre === "modele" && !libre && choregraphie(JSON.parse(nouveau)) !== choregraphie(JSON.parse(atelier.contenu))) {
      return NextResponse.json({
        ok: false,
        reponse: "Cette modification touchait à la chorégraphie du modèle (caméra, morphs, écrans, sons…) : rien n'a changé. Dans un modèle, le chat ne peut changer que les textes et les minutages des titres et des pastilles.",
      });
    }
  } catch {
    return NextResponse.json({ ok: false, reponse: "La copie du projet est devenue illisible : rien n'a changé. Reformule ta demande." });
  }
  if (nouveau !== atelier.contenu) {
    // le projet a-t-il bougé dans le Studio pendant que Claude travaillait ? on ne l'écrase pas
    const actuel = await fs.readFile(atelier.source, "utf8");
    if (actuel !== atelier.contenu) {
      return NextResponse.json({ ok: false, reponse: "Le projet a été modifié dans le Studio pendant que Claude travaillait : sa proposition n'a pas été appliquée. Renvoie ta demande." });
    }
    // l'état d'avant le chat est toujours gardé, quel que soit l'intervalle des instantanés
    await instantane(id, genre, atelier.contenu, 0, "avant-chat");
    await ecrireAtomique(atelier.source, nouveau);
  }
  return NextResponse.json({ ok: r.ok, reponse: r.texte, modifie: nouveau !== atelier.contenu });
}
