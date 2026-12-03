"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ClientOption {
  id: number;
  nom: string;
  telephone?: string | null;
}

/** Nombre maximal de clients affichés dans la liste déroulante. */
const MAX_AFFICHES = 100;

/**
 * Liste de clients avec recherche intégrée : on tape le nom ou le téléphone dans le champ,
 * la liste se filtre ; flèches + Entrée ou clic pour choisir, Échap pour fermer.
 */
export function ClientCombobox({
  clients,
  value,
  onChange,
  placeholder = "Rechercher un client (nom, téléphone)…",
  className,
}: {
  clients: ClientOption[];
  value: number | null;
  onChange: (id: number | null) => void;
  placeholder?: string;
  className?: string;
}) {
  const choisi = clients.find((c) => c.id === value) ?? null;
  const [ouvert, setOuvert] = useState(false);
  const [saisie, setSaisie] = useState("");
  const [actif, setActif] = useState(0);
  const conteneur = useRef<HTMLDivElement>(null);
  const liste = useRef<HTMLUListElement>(null);

  // Fermeture au clic en dehors
  useEffect(() => {
    if (!ouvert) return;
    const fermer = (e: MouseEvent) => {
      if (!conteneur.current?.contains(e.target as Node)) setOuvert(false);
    };
    document.addEventListener("mousedown", fermer);
    return () => document.removeEventListener("mousedown", fermer);
  }, [ouvert]);

  const filtres = useMemo(() => {
    const q = saisie.trim().toLowerCase();
    const res = q
      ? clients.filter((c) => c.nom.toLowerCase().includes(q) || (c.telephone || "").replace(/\s/g, "").includes(q.replace(/\s/g, "")))
      : clients;
    return res.slice(0, MAX_AFFICHES);
  }, [clients, saisie]);

  useEffect(() => setActif(0), [saisie]);

  // Garde l'élément actif visible pendant la navigation au clavier
  useEffect(() => {
    liste.current?.children[actif]?.scrollIntoView({ block: "nearest" });
  }, [actif]);

  const choisir = (c: ClientOption) => {
    onChange(c.id);
    setSaisie("");
    setOuvert(false);
  };

  const clavier = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOuvert(true);
      setActif((i) => Math.min(i + 1, filtres.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActif((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      if (ouvert && filtres[actif]) {
        e.preventDefault();
        choisir(filtres[actif]);
      }
    } else if (e.key === "Escape") {
      setOuvert(false);
      setSaisie("");
    }
  };

  return (
    <div ref={conteneur} className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        role="combobox"
        aria-expanded={ouvert}
        aria-autocomplete="list"
        className="flex h-11 w-full rounded-md border border-input bg-white pl-10 pr-16 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        // Fermée : nom du client choisi ; ouverte : texte de recherche
        value={ouvert ? saisie : choisi ? `${choisi.nom}${choisi.telephone ? ` — ${choisi.telephone}` : ""}` : ""}
        placeholder={choisi && ouvert ? choisi.nom : placeholder}
        onFocus={() => setOuvert(true)}
        onClick={() => setOuvert(true)}
        onChange={(e) => {
          setSaisie(e.target.value);
          setOuvert(true);
        }}
        onKeyDown={clavier}
      />
      <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1 text-muted-foreground">
        {choisi && (
          <button
            type="button"
            className="rounded p-1 hover:bg-accent hover:text-foreground"
            title="Retirer le client"
            onClick={() => {
              onChange(null);
              setSaisie("");
            }}
          >
            <X className="h-4 w-4" />
          </button>
        )}
        <ChevronDown className="h-4 w-4" />
      </div>

      {ouvert && (
        <ul
          ref={liste}
          role="listbox"
          className="absolute z-50 mt-1 max-h-72 w-full overflow-y-auto rounded-md border bg-white py-1 text-sm shadow-lg"
        >
          {filtres.length === 0 ? (
            <li className="px-3 py-2 text-muted-foreground">Aucun client trouvé.</li>
          ) : (
            filtres.map((c, i) => (
              <li
                key={c.id}
                role="option"
                aria-selected={c.id === value}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-2 px-3 py-2",
                  i === actif && "bg-accent",
                  c.id === value && "font-semibold text-primary"
                )}
                onMouseEnter={() => setActif(i)}
                // mousedown : avant la perte de focus du champ
                onMouseDown={(e) => {
                  e.preventDefault();
                  choisir(c);
                }}
              >
                <span className="truncate">{c.nom}</span>
                {c.telephone && <span className="shrink-0 text-xs text-muted-foreground">{c.telephone}</span>}
              </li>
            ))
          )}
          {filtres.length === MAX_AFFICHES && (
            <li className="px-3 py-1 text-xs text-muted-foreground">Affinez la recherche pour voir plus de clients…</li>
          )}
        </ul>
      )}
    </div>
  );
}
