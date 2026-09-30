"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CarteKpi } from "@/components/indicateurs/carte-kpi";
import { GraphiqueTendance } from "@/components/indicateurs/graphique-tendance";
import { TableauFinancier } from "@/components/indicateurs/tableau-financier";
import { decalerMois, libelleMois, lireMois, moisDe, type ReponseIndicateurs } from "@/lib/indicateurs";

/** Indicateurs de la procédure (§7) et tableau de bord financier (§6.2) — lecture, tout utilisateur connecté. */
export default function IndicateursPage() {
  // Mois courant en heure d'Algérie (plafond du sélecteur)
  const courant = useMemo(() => moisDe(new Date()) as string, []);
  const [mois, setMois] = useState(courant);
  const [data, setData] = useState<ReponseIndicateurs | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    setChargement(true);
    fetch(`/api/indicateurs?mois=${encodeURIComponent(mois)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!actif) return;
        if (!res.ok) {
          setErreur(json?.error || "Impossible de charger les indicateurs");
          setData(null);
        } else {
          setErreur(null);
          setData(json);
        }
      })
      .catch(() => actif && setErreur("Impossible de charger les indicateurs"))
      .finally(() => actif && setChargement(false));
    return () => {
      actif = false;
    };
  }, [mois]);

  const choisir = (v: string) => {
    const m = lireMois(v);
    if (m) setMois(m > courant ? courant : m);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Indicateurs</h1>
          <p className="text-sm text-muted-foreground">
            Pilotage de la procédure commandes (§7) — mois civil, heure d'Algérie
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => setMois(decalerMois(mois, -1))} aria-label="Mois précédent">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <input
            type="month"
            value={mois}
            max={courant}
            onChange={(e) => choisir(e.target.value)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            aria-label="Mois"
          />
          <Button
            variant="outline"
            size="icon"
            onClick={() => setMois(decalerMois(mois, 1))}
            disabled={mois >= courant}
            aria-label="Mois suivant"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <p className="text-sm font-medium">
        {libelleMois(mois).replace(/^./, (c) => c.toUpperCase())}
        {mois === courant && <span className="ml-2 text-xs font-normal text-muted-foreground">(mois en cours, données partielles)</span>}
      </p>

      {erreur ? (
        <Card>
          <CardContent className="p-6 text-center text-sm text-destructive">{erreur}</CardContent>
        </Card>
      ) : !data ? (
        <Card>
          <CardContent className="p-6 text-center text-sm text-muted-foreground">Chargement…</CardContent>
        </Card>
      ) : (
        <>
          <div className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-3 ${chargement ? "opacity-60" : ""}`}>
            {data.kpis.map((k) => (
              <CarteKpi key={k.cle} kpi={k} />
            ))}
          </div>
          <GraphiqueTendance tendance={data.tendance} />
        </>
      )}

      <TableauFinancier />
    </div>
  );
}
