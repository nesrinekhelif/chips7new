"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { STATUTS_DEVIS_LIBRES } from "@/lib/devis";

/**
 * Changement direct du statut d'un devis (PATCH /api/devis/[id]) : la commande suit
 * (Envoyé → « Devis envoyé », Accepté → « Confirmée », Refusé → « Annulée », sinon « Reçue »).
 */
export function StatutDevisSelect({
  devisId,
  statut,
  onChange,
  className,
}: {
  devisId: number;
  statut: string;
  onChange: () => void;
  className?: string;
}) {
  const [enCours, setEnCours] = useState(false);

  const changer = async (nouveau: string) => {
    if (nouveau === statut) return;
    setEnCours(true);
    const res = await fetch(`/api/devis/${devisId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ statut: nouveau }),
    });
    const corps = await res.json().catch(() => ({}));
    setEnCours(false);
    if (!res.ok) window.alert(corps.error || "Changement de statut impossible");
    onChange();
  };

  return (
    <select
      value={statut}
      disabled={enCours}
      onChange={(e) => changer(e.target.value)}
      className={cn("h-8 rounded-md border border-input bg-white px-2 text-xs", className)}
      aria-label="Statut du devis"
    >
      {(STATUTS_DEVIS_LIBRES as readonly string[]).includes(statut) ? null : <option value={statut}>{statut}</option>}
      {STATUTS_DEVIS_LIBRES.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );
}
