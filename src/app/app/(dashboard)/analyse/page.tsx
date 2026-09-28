import { buildContext } from "@/lib/analysis";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDA, formatNumber } from "@/lib/utils";
import { TrendingUp, TrendingDown, Users, AlertTriangle, Clock, Target } from "lucide-react";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function AnalysePage() {
  let ctx;
  try {
    ctx = await buildContext();
  } catch (error: any) {
    return (
      <div className="p-8 text-center">
        <AlertTriangle className="mx-auto mb-4 h-12 w-12 text-destructive" />
        <p className="text-lg font-semibold">Erreur d'analyse</p>
        <p className="text-sm text-muted-foreground">{error.message}</p>
      </div>
    );
  }

  const k = ctx.kpis;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Business Analyse</h1>
        <p className="text-sm text-muted-foreground">
          Dashboard expert — données {k.dateDebut} → {k.dateFin}
        </p>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label={`CA ${k.annee}`} value={formatDA(k.caAnnee, 0)} sub={`${formatNumber(k.nbAnnee)} commandes`} icon={<TrendingUp className="h-5 w-5" />} />
        <KpiCard label="Panier moyen (année)" value={formatDA(k.panierAnnee, 0)} sub={`Global: ${formatDA(k.panierGlobal, 0)}`} icon={<Target className="h-5 w-5" />} />
        <KpiCard label="Taux de recouvrement" value={`${k.tauxRecouvrement}%`} sub={`Encaissé: ${formatDA(k.verse, 0)}`} icon={<TrendingDown className="h-5 w-5" />} />
        <KpiCard label="Clients actifs" value={formatNumber(k.nbClients)} sub={`${k.clientsActifs90j} actifs 90j`} icon={<Users className="h-5 w-5" />} />
      </div>

      {/* Monthly evolution + Forecast */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Évolution mensuelle</CardTitle>
            <CardDescription>CA et encaissements par mois</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {ctx.mensuel.slice(-12).map((m, i) => {
                const maxCa = Math.max(...ctx.mensuel.slice(-12).map((x) => x.ca), 1);
                const widthPct = (m.ca / maxCa) * 100;
                return (
                  <div key={i} className="flex items-center gap-3">
                    <span className="w-16 text-xs text-muted-foreground">{m.label}</span>
                    <div className="flex-1">
                      <div className="relative h-7 rounded bg-muted overflow-hidden">
                        <div
                          className="absolute left-0 top-0 h-full bg-primary/80 rounded transition-all"
                          style={{ width: `${widthPct}%` }}
                        />
                        <div className="absolute inset-0 flex items-center justify-between px-2">
                          <span className="text-[10px] font-medium text-primary-foreground mix-blend-difference">
                            {formatDA(m.ca, 0)}
                          </span>
                          {m.momCa !== null && (
                            <span className={`text-[10px] font-semibold ${m.momCa >= 0 ? "text-green-600" : "text-destructive"}`}>
                              {m.momCa > 0 ? "▲" : "▼"} {Math.abs(m.momCa)}%
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="w-20 text-right font-mono text-[10px] text-green-600">
                      {formatDA(m.verse, 0)}
                    </span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {ctx.prevision && (
          <Card className="cmyk-border-top">
            <CardHeader>
              <CardTitle>Prévision CA</CardTitle>
              <CardDescription>{ctx.prevision.label}</CardDescription>
            </CardHeader>
            <CardContent className="text-center">
              <p className="text-3xl font-bold text-primary">{formatDA(ctx.prevision.prevu, 0)}</p>
              <div className="mt-3 flex justify-center gap-4 text-xs">
                <div>
                  <p className="text-muted-foreground">Bas</p>
                  <p className="font-semibold text-destructive">{formatDA(ctx.prevision.bas, 0)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Haut</p>
                  <p className="font-semibold text-green-600">{formatDA(ctx.prevision.haut, 0)}</p>
                </div>
              </div>
              <p className="mt-4 text-[10px] text-muted-foreground">{ctx.prevision.methode}</p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Top clients + Concentration */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Top 12 clients</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {ctx.topClients.slice(0, 12).map((c, i) => (
                <div key={c.id} className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{c.nom}</p>
                    <p className="text-xs text-muted-foreground">{c.nb} cmd · panier {formatDA(c.panier, 0)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold">{formatDA(c.ca, 0)}</p>
                    <p className="text-[10px] text-muted-foreground">{c.part}%</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {ctx.concentration && (
          <Card>
            <CardHeader>
              <CardTitle>Concentration client</CardTitle>
              <CardDescription>Risque de dépendance</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <ConcentrationBar label="Top 1" name={ctx.concentration.top1Nom} pct={ctx.concentration.top1Part} />
                <ConcentrationBar label="Top 3" pct={ctx.concentration.top3Part} />
                <ConcentrationBar label="Top 5" pct={ctx.concentration.top5Part} />
              </div>
              {ctx.concentration.top1Part > 30 && (
                <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <p className="text-xs text-amber-800">
                    Le client <strong>{ctx.concentration.top1Nom}</strong> représente {ctx.concentration.top1Part}% du CA.
                    Risque de dépendance élevé.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Operational + Cycles */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Performance opérationnelle</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3">
              <OpCard label="À chiffrer" value={ctx.operational.aChiffrer} />
              <OpCard label="Fichiers manquants" value={ctx.operational.fichiersManquants} />
              <OpCard label="Devis à émettre" value={ctx.operational.devisAEmettre} />
              <OpCard label="En cours" value={ctx.operational.enCours} />
            </div>
            <div className="mt-4 rounded-lg border border-border p-3">
              <p className="mb-2 text-xs font-semibold text-muted-foreground">DURÉE DES CYCLES (JOURS)</p>
              <div className="space-y-1 text-xs">
                <CycleRow label="Saisie → Réception tech." value={ctx.cycles.saisieReception} />
                <CycleRow label="Réception → Production" value={ctx.cycles.receptionProduction} />
                <CycleRow label="Production → Récupération" value={ctx.cycles.productionRecuperation} />
                <CycleRow label="Récupération → Logistique" value={ctx.cycles.recuperationLogistique} />
                <CycleRow label="Logistique → Livraison" value={ctx.cycles.logistiqueLivraison} />
                <CycleRow label="Cycle total" value={ctx.cycles.cycleTotal} bold />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>États de paiement</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {ctx.etatsPaiement.map((e) => {
                const max = Math.max(...ctx.etatsPaiement.map((x) => x.nb), 1);
                const pct = (e.nb / max) * 100;
                return (
                  <div key={e.etat} className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span className="font-medium">{e.etat}</span>
                      <span className="text-muted-foreground">{formatNumber(e.nb)} · {formatDA(e.reste, 0)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full ${
                          e.etat === "Payé" ? "bg-green-500" :
                          e.etat === "Impayé" ? "bg-destructive" :
                          e.etat === "Partiel" ? "bg-amber-500" : "bg-blue-500"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            {ctx.delais.taux !== null && (
              <div className="mt-4 rounded-lg border border-border p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Respect des délais</span>
                  <Badge variant={ctx.delais.taux >= 80 ? "success" : ctx.delais.taux >= 60 ? "warning" : "danger"}>
                    {ctx.delais.taux}%
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {ctx.delais.respect} dans les délais · {ctx.delais.depasse} dépassés
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Debiteurs */}
      <Card>
        <CardHeader>
          <CardTitle>Débiteurs principaux</CardTitle>
          <CardDescription>Top 12 clients à relancer</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ctx.debiteurs.map((d, i) => (
              <Link key={i} href={`/app/clients/${d.nom}`}>
                <div className="rounded-lg border border-border p-3 transition-all hover:border-primary hover:shadow-level-1-hover">
                  <p className="truncate text-sm font-medium">{d.nom}</p>
                  <p className="text-xs text-muted-foreground">{d.telephone}</p>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">{d.nb} impayée(s)</span>
                    <span className="font-bold text-destructive">{formatDA(d.reste, 0)}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function KpiCard({ label, value, sub, icon }: { label: string; value: string; sub: string; icon: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="mt-1 text-2xl font-bold">{value}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ConcentrationBar({ label, name, pct }: { label: string; name?: string; pct: number }) {
  const color = pct > 50 ? "bg-destructive" : pct > 30 ? "bg-amber-500" : "bg-green-500";
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span className="font-medium">{label}{name && ` · ${name}`}</span>
        <span className="font-bold">{pct}%</span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-muted">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function OpCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border p-3 text-center">
      <p className="text-2xl font-bold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function CycleRow({ label, value, bold }: { label: string; value: number | null; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? "font-semibold border-t border-border pt-1 mt-1" : ""}`}>
      <span>{label}</span>
      <span className="font-mono">{value !== null ? `${value} j` : "—"}</span>
    </div>
  );
}
