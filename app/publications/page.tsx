"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Entete } from "../Entete";
import { televerser } from "../../lib/client";
import { ChampAccent } from "../composants/ChampAccent";
import { lireRef, type Ref } from "../../lib/elements";
import { Chat } from "./Chat";
import { BarreExport, useExport } from "../composants/Export";
import { CHARTES, FORMATS } from "../../engine/publications/chartes";
import { GABARITS, type Diapo, type Publication } from "../../engine/schema";

const Apercu = dynamic(() => import("./Apercu"), { ssr: false });

const NOMS: Record<Diapo["gabarit"], string> = {
  couverture: "Couverture (photo + titre)",
  citation: "Citation",
  chiffre: "Chiffre clé",
  liste: "Liste (3 à 5 points)",
  evenement: "Événement (date, lieu)",
  produit: "Produit / plat / offre",
  appel: "Appel à l'action",
};

type Champ = { cle: string; nom: string; long?: boolean; accent?: boolean };
const CHAMPS: Record<Diapo["gabarit"], Champ[]> = {
  couverture: [{ cle: "surtitre", nom: "Surtitre" }, { cle: "titre", nom: "Titre", accent: true, long: true }, { cle: "texte", nom: "Texte", long: true }, { cle: "bouton", nom: "Bouton" }],
  citation: [{ cle: "titre", nom: "Citation", accent: true, long: true }, { cle: "auteur", nom: "Auteur" }, { cle: "texte", nom: "Précision sous l'auteur" }],
  chiffre: [{ cle: "surtitre", nom: "Surtitre" }, { cle: "chiffre", nom: "Chiffre (ex. +120, 4,8/5)" }, { cle: "legende", nom: "Légende", accent: true }, { cle: "texte", nom: "Petite ligne" }],
  liste: [{ cle: "surtitre", nom: "Surtitre" }, { cle: "titre", nom: "Titre", accent: true, long: true }],
  evenement: [{ cle: "surtitre", nom: "Surtitre" }, { cle: "titre", nom: "Titre", accent: true, long: true }, { cle: "lieu", nom: "Lieu" }, { cle: "bouton", nom: "Bouton" }],
  produit: [{ cle: "titre", nom: "Nom", accent: true }, { cle: "prix", nom: "Prix" }, { cle: "badge", nom: "Badge" }, { cle: "texte", nom: "Description", long: true }],
  appel: [{ cle: "surtitre", nom: "Surtitre" }, { cle: "titre", nom: "Titre", accent: true, long: true }, { cle: "texte", nom: "Texte" }, { cle: "bouton", nom: "Bouton" }],
};
const AVEC_PHOTO: Diapo["gabarit"][] = ["couverture", "citation", "evenement", "produit"];

const vierge = (): Publication => ({
  id: `publication-${Date.now().toString(36)}`, nom: "Nouvelle publication", type: "post", format: "portrait", charte: CHARTES[0].id,
  compte: "@moncompte", animee: false, dureeDiapo: 5, guides: false,
  diapos: [{ id: "d1", gabarit: "couverture", surtitre: "Nouveau", titre: "Un titre *fort*", texte: "Une phrase qui donne envie.", bouton: "En savoir plus" }],
});

export default function Publications() {
  const [liste, setListe] = useState<{ id: string; nom: string; type: string }[]>([]);
  const [pub, setPub] = useState<Publication | null>(null);
  const [medias, setMedias] = useState<string[]>([]);
  const [figee, setFigee] = useState(false);
  const [msg, setMsg] = useState<{ t: string; err?: boolean } | null>(null);
  const [exports, setExports] = useState<string[]>([]);
  const [puce, setPuce] = useState<{ ref: Ref; n: number } | null>(null);
  const [claudeTravaille, setClaudeTravaille] = useState(false); // l'éditeur est bloqué pendant que Claude modifie
  // diapo en cours d'édition : l'aperçu s'y place
  const [diapoActive, setDiapoActive] = useState<number | null>(null);
  const [etat, setEtat] = useState<{ t: string; err?: boolean }>({ t: "À jour" });
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  const courant = useRef<Publication | null>(null);
  courant.current = pub;
  // une modification de l'utilisateur (et pas un chargement) déclenche l'enregistrement automatique
  const aSauver = useRef(false);

  const chargerListe = () => fetch("/api/publications").then((r) => r.json()).then(setListe);
  useEffect(() => {
    chargerListe();
    fetch("/api/medias").then((r) => r.json()).then(setMedias);
    // la publication demandée dans l'adresse, sinon la dernière modifiée, sinon une nouvelle
    const voulu = new URLSearchParams(location.search).get("id");
    fetch("/api/publications")
      .then((r) => r.json())
      .then((l: { id: string }[]) => voulu ?? l[0]?.id ?? null)
      .then((id) => (id ? fetch(`/api/publications?id=${id}`).then((r) => (r.ok ? r.json() : vierge())) : vierge()))
      .then(setPub)
      .catch(() => setPub(vierge()));
  }, []);

  const changer = (fn: (p: Publication) => Publication) => {
    aSauver.current = true;
    setPub((p) => (p ? fn(p) : p));
  };
  const maj = (m: Partial<Publication>) => changer((p) => ({ ...p, ...m }));
  const majDiapo = (i: number, m: Partial<Diapo>) => {
    setDiapoActive(i);
    changer((p) => ({ ...p, diapos: p.diapos.map((d, k) => (k === i ? { ...d, ...m } : d)) }));
  };
  const deplacer = (i: number, sens: number) =>
    changer((p) => {
      if (!p) return p;
      const d = [...p.diapos];
      const j = i + sens;
      if (j < 0 || j >= d.length) return p;
      [d[i], d[j]] = [d[j], d[i]];
      return { ...p, diapos: d };
    });

  const enregistrer = useCallback(async (version?: Publication) => {
    const contenu = version ?? courant.current;
    if (!contenu) return false;
    if (minuteur.current) clearTimeout(minuteur.current);
    minuteur.current = null;
    setEtat({ t: "Enregistrement…" });
    try {
      const j = await fetch("/api/publications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(contenu) }).then((r) => r.json());
      setEtat(j.ok ? { t: "Enregistré" } : { t: `Non enregistré : ${j.erreur}`, err: true });
      if (j.ok) chargerListe();
      return Boolean(j.ok);
    } catch {
      setEtat({ t: "Non enregistré : le Studio ne répond pas", err: true });
      return false;
    }
  }, []);

  // enregistrement automatique, comme dans le montage : plus de bouton à ne pas oublier
  useEffect(() => {
    if (!pub || !aSauver.current || claudeTravaille) return;
    aSauver.current = false;
    setEtat({ t: "Modifié" });
    if (minuteur.current) clearTimeout(minuteur.current);
    minuteur.current = setTimeout(() => enregistrer(), 800);
  }, [pub, claudeTravaille, enregistrer]);

  // fermeture de l'onglet avec une modification pas encore partie : on l'envoie quand même
  useEffect(() => {
    const avant = (e: BeforeUnloadEvent) => {
      if (!minuteur.current || !courant.current) return;
      const corps = JSON.stringify(courant.current);
      if (corps.length < 60000) fetch("/api/publications", { method: "POST", headers: { "Content-Type": "application/json" }, body: corps, keepalive: true }).catch(() => {});
      else e.preventDefault();
    };
    window.addEventListener("beforeunload", avant);
    return () => window.removeEventListener("beforeunload", avant);
  }, []);

  /** Change de publication : celle en cours part d'abord. */
  const ouvrir = async (id: string) => {
    if (minuteur.current) await enregistrer();
    const p = await fetch(`/api/publications?id=${id}`).then((r) => (r.ok ? r.json() : null));
    if (p) {
      setPub(p);
      setDiapoActive(null);
      setEtat({ t: "À jour" });
    }
  };

  const exp = useExport("publication", pub?.id ?? null);
  const exporter = async () => {
    if (!pub || !(await enregistrer())) return;
    await exp.lancer();
  };
  // fichiers produits : affichés dans la planche « Fichiers exportés »
  useEffect(() => {
    if (exp.tache?.etat === "fini") setExports(exp.tache.fichiers);
  }, [exp.tache?.etat, exp.tache?.fichiers]);

  const charte = useMemo(() => CHARTES.find((c) => c.id === pub?.charte), [pub?.charte]);
  if (!pub) return <main className="page"><Entete titre="Stories & posts" /><p className="aide">Chargement…</p></main>;

  return (
    <main className="page" style={{ maxWidth: 1320 }}>
      <Entete titre="Stories & posts" />
      <div className="ligne">
        <select value={pub.id} onChange={(e) => ouvrir(e.target.value)} aria-label="Publication ouverte">
          {!liste.find((l) => l.id === pub.id) && <option value={pub.id}>{pub.nom} (nouvelle)</option>}
          {liste.map((l) => <option key={l.id} value={l.id}>{l.id === pub.id ? pub.nom : l.nom}</option>)}
        </select>
        <button onClick={async () => { if (minuteur.current) await enregistrer(); const n = vierge(); aSauver.current = true; setPub(n); setDiapoActive(0); }}>+ Nouvelle</button>
        <span className={`badge${etat.err ? " alerte" : etat.t === "Enregistré" ? " ok" : ""}`} role="status" title={etat.t}>{etat.t.slice(0, 40)}</span>
        <button className="principal" style={{ marginLeft: "auto" }} disabled={exp.enCours} onClick={exporter}>{exp.enCours ? "Export en cours…" : "Exporter"}</button>
        {msg && <span className={`message ${msg.err ? "erreur" : ""}`} style={{ marginTop: 0 }}>{msg.t}</span>}
      </div>
      {exp.tache && exp.tache.etat !== "fini" && <BarreExport tache={exp.tache} annuler={exp.annuler} fermer={exp.fermer} />}
      {exports.length > 0 && (
        <div className="carte">
          <h2>Fichiers exportés</h2>
          <div className="ligne">
            {exports.map((f) => (f.endsWith(".png") ? <a key={f} href={f} target="_blank" rel="noreferrer"><img src={f} alt="" style={{ height: 160, borderRadius: 8 }} /></a> : <a key={f} href={f} target="_blank" rel="noreferrer" className="badge">{f.split("/").pop()}</a>))}
          </div>
        </div>
      )}

      <div className="pub-grille">
        <div className="pub-gauche">
        <div className={claudeTravaille ? "verrouille editeur-pub" : ""}>
          <section className="carte">
            <h2>Publication</h2>
            <div className="ligne">
              <input type="text" aria-label="Nom de la publication" value={pub.nom} onChange={(e) => maj({ nom: e.target.value })} />
            </div>
            <div className="ligne">
              <label>Type</label>
              <select value={pub.type} onChange={(e) => {
                const type = e.target.value as Publication["type"];
                maj({ type, format: type === "story" ? "story" : pub.format === "story" ? "portrait" : pub.format, animee: type === "story" ? true : pub.animee });
              }}>
                <option value="story">Story / Reel</option>
                <option value="post">Post</option>
                <option value="carrousel">Carrousel</option>
              </select>
              <label>Format</label>
              <select value={pub.format} onChange={(e) => maj({ format: e.target.value as Publication["format"] })}>
                {Object.entries(FORMATS).map(([id, f]) => <option key={id} value={id}>{f.nom}</option>)}
              </select>
              <label>Compte</label>
              <input type="text" style={{ minWidth: 160, flex: 0 }} value={pub.compte ?? ""} onChange={(e) => maj({ compte: e.target.value })} />
            </div>
            <div className="ligne">
              <label><input type="checkbox" checked={pub.animee} onChange={(e) => maj({ animee: e.target.checked })} /> Animée (vidéo)</label>
              <label>Durée par diapo</label>
              <input type="number" style={{ width: 80 }} min={2} max={15} value={pub.dureeDiapo} onChange={(e) => maj({ dureeDiapo: Number(e.target.value) || 5 })} />
              <label><input type="checkbox" checked={Boolean(pub.guides)} onChange={(e) => maj({ guides: e.target.checked })} /> Zones sûres</label>
              <label><input type="checkbox" checked={figee} onChange={(e) => setFigee(e.target.checked)} /> Aperçu figé (image finale)</label>
            </div>
          </section>

          <section className="carte">
            <h2>Charte</h2>
            <p className="aide">La même charte habille tes vidéos (look, sous-titres, mouvement), tes stories et tes posts.</p>
            <div className="grille" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))" }}>
              {CHARTES.map((c) => (
                <button key={c.id} onClick={() => maj({ charte: c.id })} style={{ textAlign: "left", padding: 12, borderColor: pub.charte === c.id ? "var(--accent)" : undefined, background: c.couleurs.fond, color: c.couleurs.texte }}>
                  <div style={{ fontFamily: `"${c.polices.titre.famille}"`, fontWeight: c.polices.titre.graisse, fontSize: 22, textTransform: c.polices.titre.majuscules ? "uppercase" : "none" }}>{c.nom}</div>
                  <div style={{ display: "flex", gap: 4, marginTop: 8 }}>
                    {[c.couleurs.texte, c.couleurs.accent, c.couleurs.accent2 ?? c.couleurs.fond2].map((x, i) => <span key={i} style={{ width: 18, height: 18, borderRadius: 4, background: x, border: "1px solid rgba(0,0,0,0.15)" }} />)}
                  </div>
                </button>
              ))}
            </div>
            {charte && <p className="aide" style={{ marginTop: 12, marginBottom: 0 }}>{charte.description} Look photo : {charte.photo.look ?? "aucun"}, sous-titres : {charte.sousTitres}.</p>}
          </section>

          <section className="carte">
            <h2>Diapos ({pub.diapos.length})</h2>
            {pub.diapos.map((d, i) => (
              <div key={d.id} className={`pub-diapo${diapoActive === i ? " active" : ""}`} onFocusCapture={() => setDiapoActive(i)}>
                <div className="ligne">
                  <strong>{i + 1}.</strong>
                  <select value={d.gabarit} onChange={(e) => majDiapo(i, { gabarit: e.target.value as Diapo["gabarit"] })}>
                    {GABARITS.map((g) => <option key={g} value={g}>{NOMS[g]}</option>)}
                  </select>
                  <button onClick={() => deplacer(i, -1)} disabled={i === 0}>↑</button>
                  <button onClick={() => deplacer(i, 1)} disabled={i === pub.diapos.length - 1}>↓</button>
                  <button onClick={() => maj({ diapos: pub.diapos.filter((_, k) => k !== i) })} disabled={pub.diapos.length === 1}>Supprimer</button>
                </div>
                {CHAMPS[d.gabarit].map((c) => (
                  <div className="ligne" key={c.cle}>
                    <label style={{ width: 170 }}>{c.nom}</label>
                    {c.accent ? (
                      <ChampAccent long={c.long} valeur={(d as unknown as Record<string, string>)[c.cle] ?? ""} surChange={(v) => majDiapo(i, { [c.cle]: v } as Partial<Diapo>)} />
                    ) : c.long ? (
                      <textarea rows={2} value={(d as unknown as Record<string, string>)[c.cle] ?? ""} onChange={(e) => majDiapo(i, { [c.cle]: e.target.value } as Partial<Diapo>)} />
                    ) : (
                      <input type="text" value={(d as unknown as Record<string, string>)[c.cle] ?? ""} onChange={(e) => majDiapo(i, { [c.cle]: e.target.value } as Partial<Diapo>)} />
                    )}
                  </div>
                ))}
                {d.gabarit === "liste" && (
                  <div className="ligne">
                    <label style={{ width: 170 }}>Points (un par ligne)</label>
                    <textarea rows={4} value={(d.points ?? []).join("\n")} onChange={(e) => majDiapo(i, { points: e.target.value.split("\n") })} />
                  </div>
                )}
                {d.gabarit === "evenement" && (
                  <div className="ligne">
                    <label style={{ width: 170 }}>Date</label>
                    <input type="text" style={{ minWidth: 70, flex: 0 }} placeholder="jour" value={d.date?.jour ?? ""} onChange={(e) => majDiapo(i, { date: { jour: e.target.value, mois: d.date?.mois ?? "", heure: d.date?.heure } })} />
                    <input type="text" style={{ minWidth: 90, flex: 0 }} placeholder="mois" value={d.date?.mois ?? ""} onChange={(e) => majDiapo(i, { date: { jour: d.date?.jour ?? "", mois: e.target.value, heure: d.date?.heure } })} />
                    <input type="text" style={{ minWidth: 90, flex: 0 }} placeholder="heure" value={d.date?.heure ?? ""} onChange={(e) => majDiapo(i, { date: { jour: d.date?.jour ?? "", mois: d.date?.mois ?? "", heure: e.target.value } })} />
                  </div>
                )}
                {AVEC_PHOTO.includes(d.gabarit) && (
                  <div className="ligne">
                    <label style={{ width: 170 }}>Photo</label>
                    <select value={d.photo ?? ""} onChange={(e) => majDiapo(i, { photo: e.target.value || undefined })}>
                      <option value="">Aucune</option>
                      {medias.map((m) => <option key={m} value={m}>{m.split("/").pop()}</option>)}
                    </select>
                    <label className="bouton-lien petit" style={{ cursor: "pointer" }}>
                      <input type="file" accept="image/*" style={{ display: "none" }} onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        const up = await televerser(f);
                        if (up.ok) { setMedias((m) => [up.public, ...m]); majDiapo(i, { photo: up.public }); }
                        else setMsg({ t: `Photo non envoyée : ${up.erreur}`, err: true });
                      }} />
                      Envoyer une photo…
                    </label>
                  </div>
                )}
              </div>
            ))}
            <div className="ligne">
              <select defaultValue="" onChange={(e) => {
                if (!e.target.value) return;
                maj({ diapos: [...pub.diapos, { id: `d${Date.now().toString(36)}`, gabarit: e.target.value as Diapo["gabarit"], titre: "Nouveau *titre*" }] });
                setDiapoActive(pub.diapos.length);
                e.target.value = "";
              }}>
                <option value="">+ Ajouter une diapo…</option>
                {GABARITS.map((g) => <option key={g} value={g}>{NOMS[g]}</option>)}
              </select>
            </div>
          </section>
        </div>
        </div>

        <div className="pub-droite">
          <div
            className="apercu-cliquable"
            onClickCapture={(e) => {
              const cible = (e.target as HTMLElement).closest("[data-el]");
              if (!cible) return;
              e.stopPropagation();
              setPuce((p) => ({ ref: lireRef(cible.getAttribute("data-el")!), n: (p?.n ?? 0) + 1 }));
            }}
          >
            <Apercu pub={pub} figee={figee} diapoActive={diapoActive} />
          </div>
          <p className="aide" style={{ marginTop: 10, color: "var(--doux)", fontSize: 13 }}>
            {pub.type === "story" ? "Chaque diapo devient une story séparée à l'export." : pub.type === "carrousel" ? "Chaque diapo devient une image du carrousel (ou une vidéo si « Animée »)." : "Le post utilise la première diapo."}
          </p>
        </div>

        {/* le chat : sa colonne à lui. Un clic dans l'aperçu y pose l'élément cité. */}
        <div className="pub-chat">
          <Chat pub={pub} setPub={setPub} enregistrer={enregistrer} puce={puce} surOccupe={setClaudeTravaille} recharger={async () => setPub(await fetch(`/api/publications?id=${pub.id}`).then((r) => r.json()))} />
        </div>
      </div>
    </main>
  );
}
