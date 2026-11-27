"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

// La barre suit le travail : on part de la bibliothèque, on ouvre un projet.
// Toutes les pages y sont, y compris l'atelier son et le moteur (avant, ils n'étaient joignables
// que par des liens cachés dans l'onglet Médias).
export const LIENS = [
  { href: "/", nom: "Bibliothèque" },
  { href: "/montage", nom: "Montage" },
  { href: "/publications", nom: "Stories & posts" },
  { href: "/audio", nom: "Son" },
  { href: "/moteur", nom: "Moteur" },
  { href: "/reglages", nom: "Réglages" },
];

export function Entete({ titre }: { titre: string }) {
  const chemin = usePathname();
  return (
    <div className="entete">
      <h1>{titre}</h1>
      <nav className="nav" aria-label="Pages du Studio">
        {LIENS.map((l) => (
          <Link key={l.href} href={l.href} className={chemin === l.href ? "actif" : ""} aria-current={chemin === l.href ? "page" : undefined}>
            {l.nom}
          </Link>
        ))}
        <button className="petit bouton-palette" onClick={() => window.dispatchEvent(new Event("studio-palette"))} title="Palette de commandes : tout le Studio au clavier (Ctrl+K)">
          Ctrl K
        </button>
      </nav>
    </div>
  );
}
