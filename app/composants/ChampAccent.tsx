"use client";
import { useRef } from "react";

// Un champ de texte avec un bouton « Accent » : on sélectionne un mot, on clique, il passe entre *étoiles*
// (couleur d'accent au rendu). Plus besoin de connaître la syntaxe.

export function ChampAccent({ id, valeur, surChange, long = false, rows = 2, placeholder }: {
  id?: string;
  valeur: string;
  surChange: (v: string) => void;
  long?: boolean;
  rows?: number;
  placeholder?: string;
}) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const accentuer = () => {
    const el = ref.current;
    if (!el) return;
    let a = el.selectionStart ?? 0;
    let b = el.selectionEnd ?? 0;
    // sans sélection : le mot sous le curseur
    if (a === b) {
      while (a > 0 && /[\p{L}\p{N}'’-]/u.test(valeur[a - 1])) a--;
      while (b < valeur.length && /[\p{L}\p{N}'’-]/u.test(valeur[b])) b++;
    }
    if (a === b) return;
    const morceau = valeur.slice(a, b);
    // déjà en accent : on retire les étoiles
    const deja = valeur[a - 1] === "*" && valeur[b] === "*";
    const n = deja ? valeur.slice(0, a - 1) + morceau + valeur.slice(b + 1) : `${valeur.slice(0, a)}*${morceau.trim()}*${valeur.slice(b)}`;
    surChange(n);
    requestAnimationFrame(() => {
      el.focus();
      const debut = deja ? a - 1 : a + 1;
      el.setSelectionRange(debut, debut + morceau.trim().length);
    });
  };
  return (
    <div className="champ-accent">
      {long ? (
        <textarea ref={ref} id={id} rows={rows} value={valeur} placeholder={placeholder} onChange={(e) => surChange(e.target.value)} />
      ) : (
        <input ref={ref} id={id} type="text" value={valeur} placeholder={placeholder} onChange={(e) => surChange(e.target.value)} />
      )}
      <button type="button" className="petit" onMouseDown={(e) => e.preventDefault()} onClick={accentuer} title="Sélectionne un mot (ou place le curseur dedans) puis clique : il prend la couleur d'accent. Recliquer l'enlève.">
        ★ Accent
      </button>
    </div>
  );
}
