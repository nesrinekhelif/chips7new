"use client";

import { ShieldAlert } from "lucide-react";
import { cn, formatDA } from "@/lib/utils";
import { jaugeCredit, type PositionCredit } from "@/lib/credit";

// Position de crédit d'un client (lib/credit) : encours HT face au plafond, ancienneté face au délai de paiement.

const COULEUR = {
  libre: "bg-muted-foreground/40",
  ok: "bg-green-600",
  alerte: "bg-amber-500",
  depasse: "bg-destructive",
} as const;

export function JaugeCredit({ position, className }: { position: PositionCredit; className?: string }) {
  const { niveau, pourcent } = jaugeCredit(position);
  const { plafond, encoursHt, delaiJours, plusAncienneJours } = position;
  const retard = delaiJours !== null && plusAncienneJours !== null && plusAncienneJours > delaiJours;

  return (
    <div className={cn("space-y-3 text-sm", className)}>
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-medium">
            Encours {formatDA(Math.max(0, encoursHt), 0)} HT
            {encoursHt < -0.004 && (
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                (client créditeur de {formatDA(-encoursHt, 0)})
              </span>
            )}
          </span>
          <span className="text-xs text-muted-foreground">
            {plafond === null ? "Pas de plafond" : `Plafond ${formatDA(plafond, 0)} HT`}
            {pourcent !== null ? ` — ${pourcent} %` : ""}
          </span>
        </div>
        {plafond !== null && plafond > 0 && (
          <div
            className="h-2 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, pourcent ?? 0)}
            aria-label="Encours par rapport au plafond de créance"
          >
            <div className={cn("h-full", COULEUR[niveau])} style={{ width: `${Math.min(100, pourcent ?? 0)}%` }} />
          </div>
        )}
      </div>

      <p className={cn("text-xs", retard ? "font-medium text-destructive" : "text-muted-foreground")}>
        {delaiJours === null
          ? "Pas de délai de paiement imposé"
          : plusAncienneJours === null
            ? `Délai de paiement : ${delaiJours} j — aucune commande impayée`
            : `Délai de paiement : ${delaiJours} j — plus ancienne commande impayée : ${plusAncienneJours} j`}
      </p>

      {niveau === "depasse" && (
        <p
          role="alert"
          className="flex items-start gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Crédit dépassé : la confirmation d&apos;un nouveau devis de ce client est bloquée (dérogation du gérant ou de
            l&apos;administrateur).
          </span>
        </p>
      )}
    </div>
  );
}
