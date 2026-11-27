"use client";
import { useState } from "react";
import { appliquer, chemin, etiquette, remplacable, valeur, type Ref } from "../../lib/elements";
import { ChatStudio, type AdaptateurChat } from "../composants/ChatStudio";
import type { Publication } from "../../engine/schema";

const ADAPTATEUR: AdaptateurChat<Publication, Ref> = {
  etiquette: (r) => etiquette(r),
  chemin,
  valeur: (p, r) => `« ${valeur(p, r)} »`,
  rapide: (p, r, v) => (remplacable(r) ? appliquer(p, r, v) : null),
};

/** Chat de la publication : un clic dans l'aperçu ajoute une puce [Élément · diapo n] au message. */
export function Chat({ pub, setPub, enregistrer, recharger, puce, surOccupe }: {
  pub: Publication;
  setPub: (p: Publication) => void;
  enregistrer: (p?: Publication) => Promise<boolean>;
  recharger: () => Promise<void>;
  puce: { ref: Ref; n: number } | null;
  surOccupe?: (occupe: boolean) => void;
}) {
  const [historique, setHistorique] = useState<Publication[]>([]);
  return (
    <div style={{ marginTop: 14 }}>
      <ChatStudio
        genre="publication"
        id={pub.id}
        doc={pub}
        setDoc={setPub}
        enregistrer={enregistrer}
        recharger={recharger}
        puce={puce}
        adaptateur={ADAPTATEUR}
        historique={historique}
        setHistorique={setHistorique}
        surOccupe={surOccupe}
        accueil="Clique sur un élément de l'aperçu (titre, bouton, photo, prix…) pour le citer, puis écris ta demande. Ex. : change le [Bouton · diapo 1] par Réserver maintenant."
        exemple="Clique un élément puis écris : change le [Titre · diapo 2] par…"
      />
    </div>
  );
}
