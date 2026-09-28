"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface ClientOption {
  id: number;
  nom: string;
  telephone?: string | null;
  localisation?: string | null;
  personnel?: string | null;
  modePaiement?: string | null;
  typeMachine?: string | null;
  contour?: string | null;
}

const MAX_RESULTATS = 50;

/** Minuscules sans accents, pour une recherche tolérante (« Setif » trouve « Sétif »). */
function normaliser(s: string | null | undefined) {
  return (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/**
 * Champ de recherche client : filtre sur nom, téléphone, localisation et contact,
 * navigation au clavier, et création d'un client quand la recherche ne trouve rien.
 */
export function ClientPicker({
  id,
  clients,
  value,
  onChange,
  onCreer,
}: {
  id?: string;
  clients: ClientOption[];
  value: number | null;
  onChange: (client: ClientOption | null) => void;
  /** Ouvre la création d'un client, pré-remplie avec la recherche en cours. */
  onCreer: (nom: string) => void;
}) {
  const listeId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [recherche, setRecherche] = useState("");
  const [ouvert, setOuvert] = useState(false);
  const [actif, setActif] = useState(0);

  const selection = clients.find((c) => c.id === value) ?? null;

  const resultats = useMemo(() => {
    const q = normaliser(recherche);
    const liste = q
      ? clients.filter((c) =>
          [c.nom, c.telephone, c.localisation, c.personnel].some((v) => normaliser(v).includes(q))
        )
      : clients;
    return liste.slice(0, MAX_RESULTATS);
  }, [clients, recherche]);

  function choisir(client: ClientOption | null) {
    onChange(client);
    setRecherche("");
    setOuvert(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!ouvert) return setOuvert(true);
      const pas = e.key === "ArrowDown" ? 1 : -1;
      setActif((i) => Math.min(Math.max(i + pas, 0), Math.max(resultats.length - 1, 0)));
    } else if (e.key === "Enter") {
      // Entrée choisit un client ; elle ne doit pas envoyer le formulaire de la commande
      if (!ouvert) return;
      e.preventDefault();
      if (resultats[actif]) choisir(resultats[actif]);
      else if (recherche.trim()) onCreer(recherche.trim());
    } else if (e.key === "Escape" && ouvert) {
      e.preventDefault();
      setOuvert(false);
    }
  }

  // Client choisi : on affiche son nom, avec un bouton pour changer
  if (selection && !ouvert) {
    return (
      <div className="flex h-11 w-full items-center gap-2 rounded-md border border-input bg-white px-3 text-sm">
        <span className="min-w-0 flex-1 truncate font-medium">{selection.nom}</span>
        {selection.telephone && (
          <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{selection.telephone}</span>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0"
          onClick={() => {
            choisir(null);
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
          aria-label="Changer de client"
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    );
  }

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={inputRef}
        id={id}
        role="combobox"
        aria-expanded={ouvert}
        aria-controls={listeId}
        aria-autocomplete="list"
        aria-activedescendant={ouvert && resultats[actif] ? `${listeId}-${resultats[actif].id}` : undefined}
        autoComplete="off"
        placeholder="Rechercher un client (nom, téléphone, ville…)"
        className="h-11 bg-white pl-9"
        value={recherche}
        onChange={(e) => {
          setRecherche(e.target.value);
          setActif(0);
          setOuvert(true);
        }}
        onFocus={() => setOuvert(true)}
        onBlur={() => setOuvert(false)}
        onKeyDown={onKeyDown}
      />

      {ouvert && (
        <div
          // mousedown : garder le focus dans le champ pendant le clic sur une ligne
          onMouseDown={(e) => e.preventDefault()}
          className="absolute z-50 mt-1 w-full overflow-hidden rounded-md border bg-white shadow-lg"
        >
          <ul id={listeId} role="listbox" className="max-h-64 overflow-y-auto py-1">
            {resultats.map((c, i) => (
              <li
                key={c.id}
                id={`${listeId}-${c.id}`}
                role="option"
                aria-selected={i === actif}
                onMouseEnter={() => setActif(i)}
                onClick={() => choisir(c)}
                className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm ${
                  i === actif ? "bg-muted" : ""
                }`}
              >
                <span className="truncate font-medium">{c.nom}</span>
                <span className="shrink-0 truncate text-xs text-muted-foreground">
                  {[c.localisation, c.telephone].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
            {resultats.length === 0 && (
              <li className="px-3 py-2 text-sm text-muted-foreground">
                Aucun client ne correspond à « {recherche.trim()} »
              </li>
            )}
          </ul>
          <button
            type="button"
            onClick={() => onCreer(recherche.trim())}
            className="flex w-full items-center gap-2 border-t px-3 py-2 text-left text-sm font-medium text-primary hover:bg-muted"
          >
            <Plus className="h-4 w-4" />
            {recherche.trim() ? `Créer le client « ${recherche.trim()} »` : "Créer un nouveau client"}
          </button>
        </div>
      )}
    </div>
  );
}
