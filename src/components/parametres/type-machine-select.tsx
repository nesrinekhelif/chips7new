"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

/** Types de machine gérés dans Paramètres (liste vide tant qu'elle n'est pas chargée). */
export function useTypesMachine(): string[] {
  const [types, setTypes] = useState<string[]>([]);
  useEffect(() => {
    fetch("/api/parametres/types-machine")
      .then((r) => (r.ok ? r.json() : { typesMachine: [] }))
      .then((d) => setTypes(Array.isArray(d.typesMachine) ? d.typesMachine : []))
      .catch(() => setTypes([]));
  }, []);
  return types;
}

/**
 * Liste déroulante des types de machine. Une valeur absente de la liste (saisie avant
 * sa création, ou type retiré depuis) reste affichée pour ne pas être perdue.
 */
export function TypeMachineSelect({
  id,
  types,
  value,
  onChange,
  className,
  ...props
}: Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange"> & {
  types: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  const horsListe = value && !types.includes(value);
  return (
    <div className="space-y-1">
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={className ?? "flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm"}
        {...props}
      >
        <option value="">— Non précisé —</option>
        {types.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
        {horsListe && <option value={value}>{value} (hors liste)</option>}
      </select>
      {types.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Aucun type défini —{" "}
          <Link href="/app/parametres" className="text-primary underline-offset-2 hover:underline">
            les ajouter dans Paramètres
          </Link>
        </p>
      )}
    </div>
  );
}
