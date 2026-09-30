"use client";

import { AlertTriangle, CheckCircle2, Minus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn, formatDA, formatNumber } from "@/lib/utils";
import type { EtatKpi, Kpi } from "@/lib/indicateurs";
import { ecart, formatValeur } from "./format";

const ETATS: Record<EtatKpi, { label: string; variant: "success" | "danger" | "neutral"; icone: typeof CheckCircle2 }> = {
  ok: { label: "Objectif atteint", variant: "success", icone: CheckCircle2 },
  alerte: { label: "Alerte", variant: "danger", icone: AlertTriangle },
  na: { label: "Sans objet", variant: "neutral", icone: Minus },
};

/** Pastille ok / alerte / sans objet (icône + libellé : jamais la couleur seule). */
export function PastilleEtat({ etat }: { etat: EtatKpi }) {
  const e = ETATS[etat];
  const Icone = e.icone;
  return (
    <Badge variant={e.variant} className="whitespace-nowrap">
      <Icone className="h-3 w-3" aria-hidden />
      {e.label}
    </Badge>
  );
}

const d = (k: Kpi, cle: string) => k.details[cle] ?? 0;

/** Ligne d'explication sous la valeur (numérateur / dénominateur, TTC…). */
function detail(k: Kpi): string {
  switch (k.cle) {
    case "en_cours":
      return "Instantané : ni clôturées ni annulées";
    case "delai_production":
      return `${formatNumber(d(k, "nb"))} commande(s) terminée(s) dans le mois`;
    case "taux_annulation":
      return `${formatNumber(d(k, "annulees"))} annulée(s) / ${formatNumber(d(k, "recues"))} reçue(s)`;
    case "ca_mensuel":
      return `TTC facturé ${formatDA(d(k, "ttcFacture"), 0)} · ${formatNumber(d(k, "nb"))} commande(s)`;
    case "taux_encaissement":
      return `Versé ${formatDA(d(k, "verse"), 0)} / dû ${formatDA(d(k, "du"), 0)}`;
    case "taux_conversion":
      return `${formatNumber(d(k, "converties"))} confirmée(s) / ${formatNumber(d(k, "envoyes"))} devis envoyé(s)`;
  }
}

export function CarteKpi({ kpi }: { kpi: Kpi }) {
  const e = ecart(kpi.cle, kpi.valeur, kpi.precedent);
  return (
    <Card className={cn("cmyk-border-top", kpi.etat === "alerte" && "border-destructive/40")}>
      <CardContent className="flex h-full flex-col gap-2 p-5">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-medium text-muted-foreground">{kpi.label}</p>
          <PastilleEtat etat={kpi.etat} />
        </div>
        <p className="text-2xl font-bold tabular-nums">{formatValeur(kpi.valeur, kpi.unite)}</p>
        <p className="text-xs text-muted-foreground">{detail(kpi)}</p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-2 text-xs">
          <span className="text-muted-foreground">
            Cible : <span className="font-medium text-foreground">{kpi.cible ?? "—"}</span>
          </span>
          {kpi.cle !== "en_cours" && (
            <span className="text-muted-foreground">
              Mois préc. : <span className="tabular-nums">{formatValeur(kpi.precedent, kpi.unite)}</span>
              {e && (
                <span
                  className={cn(
                    "ml-1 font-semibold tabular-nums",
                    e.favorable === true && "text-green-600",
                    e.favorable === false && "text-destructive"
                  )}
                >
                  ({e.texte})
                </span>
              )}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
