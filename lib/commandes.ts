"use client";
import { useEffect, useRef } from "react";

// Les commandes que la palette (Ctrl+K) propose : chaque page enregistre les siennes, la palette les montre toutes.

export type Commande = { id: string; nom: string; groupe: string; raccourci?: string; motsCles?: string; action: () => void };

const sources = new Map<string, () => Commande[]>();

export const lireCommandes = () => [...sources.values()].flatMap((f) => f());

/** Enregistre les commandes d'une page tant qu'elle est affichée (toujours la dernière version des actions). */
export function useCommandes(cle: string, commandes: Commande[]) {
  const ref = useRef(commandes);
  useEffect(() => {
    ref.current = commandes;
  });
  useEffect(() => {
    sources.set(cle, () => ref.current);
    return () => {
      sources.delete(cle);
    };
  }, [cle]);
}
