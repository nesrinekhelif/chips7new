"use client";

import { useState } from "react";
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn, formatNumber } from "@/lib/utils";
import { CIBLES_KPI, libelleMois, type CleKpi, type PointTendance } from "@/lib/indicateurs";
import { formatValeur } from "./format";

// Une série à la fois (une seule échelle), avec la cible en ligne de référence.
const SERIES: { cle: keyof Omit<PointTendance, "mois" | "caTtc">; kpi: CleKpi; label: string }[] = [
  { cle: "caHt", kpi: "ca_mensuel", label: "CA HT" },
  { cle: "delaiMoyenJ", kpi: "delai_production", label: "Délai de production" },
  { cle: "tauxAnnulation", kpi: "taux_annulation", label: "Annulation" },
  { cle: "tauxEncaissement", kpi: "taux_encaissement", label: "Encaissement" },
  { cle: "tauxConversion", kpi: "taux_conversion", label: "Conversion des devis" },
];

const COULEUR = "hsl(var(--primary))";
const ENCRE = "hsl(var(--muted-foreground))";
const GRILLE = "hsl(var(--border))";

/** Axe : valeurs compactes (12 k, 1,2 M). */
function tickCompact(v: number, unite: string): string {
  if (unite !== "DA") return formatNumber(v, 0);
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${formatNumber(v / 1_000_000, 1)} M`;
  if (a >= 1_000) return `${formatNumber(v / 1_000, 0)} k`;
  return formatNumber(v, 0);
}

export function GraphiqueTendance({ tendance }: { tendance: PointTendance[] }) {
  const [serie, setSerie] = useState(SERIES[0]);
  const cible = CIBLES_KPI[serie.kpi];
  const unite = cible.unite;
  const donnees = tendance.map((p) => ({
    mois: p.mois,
    label: libelleMois(p.mois, true),
    valeur: p[serie.cle],
    caTtc: p.caTtc,
  }));
  const vide = donnees.every((p) => p.valeur === null || p.valeur === 0);

  const axes = (
    <>
      <CartesianGrid stroke={GRILLE} strokeDasharray="3 3" vertical={false} />
      <XAxis dataKey="label" tick={{ fill: ENCRE, fontSize: 11 }} tickLine={false} axisLine={{ stroke: GRILLE }} interval="preserveStartEnd" />
      <YAxis
        tick={{ fill: ENCRE, fontSize: 11 }}
        tickLine={false}
        axisLine={false}
        width={48}
        tickFormatter={(v: number) => tickCompact(v, unite)}
        domain={unite === "%" ? [0, 100] : [0, "auto"]}
      />
      <Tooltip
        cursor={{ fill: "hsl(var(--muted) / 0.6)", stroke: GRILLE }}
        content={({ active, payload }) => {
          const p = active && payload?.[0]?.payload;
          if (!p) return null;
          return (
            <div className="rounded-md border border-border bg-background px-3 py-2 text-xs shadow-md">
              <p className="font-semibold">{libelleMois(p.mois)}</p>
              <p className="tabular-nums">
                {serie.label} : {formatValeur(p.valeur, unite)}
              </p>
              {serie.cle === "caHt" && <p className="tabular-nums text-muted-foreground">TTC facturé : {formatValeur(p.caTtc, "DA")}</p>}
            </div>
          );
        }}
      />
      {cible.seuil !== null && (
        <ReferenceLine
          y={cible.seuil}
          stroke={ENCRE}
          strokeDasharray="6 4"
          label={{ value: `Cible ${cible.cible}`, position: "insideTopRight", fill: ENCRE, fontSize: 11 }}
        />
      )}
    </>
  );

  return (
    <Card>
      <CardHeader className="gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle>Tendance sur 12 mois</CardTitle>
          <CardDescription>
            {serie.label}
            {cible.cible ? ` — cible ${cible.cible}` : ""}
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Indicateur affiché">
          {SERIES.map((s) => (
            <button
              key={s.cle}
              type="button"
              role="tab"
              aria-selected={s.cle === serie.cle}
              onClick={() => setSerie(s)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                s.cle === serie.cle
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border text-muted-foreground hover:bg-muted"
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        <div className="relative h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {serie.cle === "caHt" ? (
              <BarChart data={donnees} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
                {axes}
                <Bar dataKey="valeur" name={serie.label} fill={COULEUR} radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            ) : (
              <LineChart data={donnees} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
                {axes}
                <Line
                  type="monotone"
                  dataKey="valeur"
                  name={serie.label}
                  stroke={COULEUR}
                  strokeWidth={2}
                  dot={{ r: 4, fill: COULEUR, stroke: "hsl(var(--background))", strokeWidth: 2 }}
                  activeDot={{ r: 6 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </LineChart>
            )}
          </ResponsiveContainer>
          {vide && (
            <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
              Aucune donnée sur la période
            </p>
          )}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Les mois sans donnée ne sont pas tracés (aucun point).</p>
      </CardContent>
    </Card>
  );
}
