"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { libelleValeur, type NomListe } from "@/lib/listes";
import { cn } from "@/lib/utils";

/** Valeurs d'une liste de Paramètres, en texte (liste vide tant qu'elle n'est pas chargée). */
export function useListe(liste: NomListe): string[] {
  const [valeurs, setValeurs] = useState<string[]>([]);
  useEffect(() => {
    fetch(`/api/parametres/listes/${liste}`)
      .then((r) => (r.ok ? r.json() : { valeurs: [] }))
      .then((d) => setValeurs(Array.isArray(d.valeurs) ? d.valeurs.map(String) : []))
      .catch(() => setValeurs([]));
  }, [liste]);
  return valeurs;
}

/**
 * Liste déroulante sur une liste de Paramètres. Une valeur absente de la liste (saisie avant
 * sa création, ou retirée depuis) reste affichée pour ne pas être perdue.
 */
export function ListeSelect({
  liste,
  valeurs,
  value,
  onChange,
  className,
  obligatoire,
  invalide,
  ...props
}: Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange"> & {
  liste: NomListe;
  valeurs: string[];
  value: string;
  onChange: (value: string) => void;
  /** Pas de « Non précisé » ; le contrôle reste au formulaire (pas de `required` natif). */
  obligatoire?: boolean;
  /** Champ obligatoire resté vide : bordure rouge. */
  invalide?: boolean;
}) {
  const horsListe = value !== "" && !valeurs.includes(value);
  return (
    <div className="space-y-1">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalide || undefined}
        className={cn(
          className ?? "flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm",
          invalide && "border-destructive ring-1 ring-destructive"
        )}
        {...props}
      >
        <option value="">{obligatoire ? "— Choisir —" : "— Non précisé —"}</option>
        {valeurs.map((v) => (
          <option key={v} value={v}>
            {libelleValeur(liste, v)}
          </option>
        ))}
        {horsListe && <option value={value}>{libelleValeur(liste, value)} (hors liste)</option>}
      </select>
      {valeurs.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Liste vide —{" "}
          <Link href="/app/parametres" className="text-primary underline-offset-2 hover:underline">
            la remplir dans Paramètres
          </Link>
        </p>
      )}
    </div>
  );
}
