"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { formatNumber } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import { analyser, essai, METHODES, quantiteACommander, Z_SERVICE, type Methode } from "@/lib/prevision";

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const UNITES: Record<string, string> = { surface: "m²", surface_mm: "mm²", lineaire: "m", lineaire_mm: "mm", forfait: "u" };
const selectClass = "flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm";

interface Reglages {
  methode: Methode;
  alpha: number;
  beta: number;
  service: string;
  horizon: number;
  delaiJours: number;
  couvertureMois: number;
  chutePct: number;
  transit: number;
  carnet: number; // besoin du carnet de commandes, hors chute
  stock: number | null; // null : stock de l'article
}

const DEFAUT: Reglages = {
  methode: "holt",
  alpha: 0.4,
  beta: 0.2,
  service: "95",
  horizon: 6,
  delaiJours: 75,
  couvertureMois: 3,
  chutePct: 0,
  transit: 0,
  carnet: 0,
  stock: null,
};

const decaler = (decalage: number) => {
  const j = new Date();
  return new Date(j.getFullYear(), j.getMonth() + decalage, 1);
};
const libelleMois = (decalage: number) => {
  const d = decaler(decalage);
  return `${MOIS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
};
const dansJours = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const num = (v: string) => {
  const n = parseFloat(v.replace(",", "."));
  return isFinite(n) && n >= 0 ? n : 0;
};

/** Prévision de consommation et date de commande d'un article (matière première). */
export function PrevisionView({ articleId }: { articleId: number }) {
  const { toast } = useToast();
  const cle = `chip7-prevision-article-${articleId}`;
  const [reg, setReg] = useState<Reglages>(DEFAUT);
  const [pret, setPret] = useState(false);
  const [historique, setHistorique] = useState<number[] | null>(null);
  const [article, setArticle] = useState<{ designation: string; type_calcul: string; quantite_disponible: number; suivi_stock: boolean } | null>(null);

  // Réglages mémorisés dans ce navigateur, par article
  useEffect(() => {
    try {
      const brut = localStorage.getItem(cle);
      if (brut) setReg({ ...DEFAUT, ...JSON.parse(brut) });
    } catch {
      // valeurs par défaut
    }
    setPret(true);
  }, [cle]);
  useEffect(() => {
    if (!pret) return;
    try {
      localStorage.setItem(cle, JSON.stringify(reg));
    } catch {
      // réglages non mémorisés
    }
  }, [cle, reg, pret]);

  // Article et consommation réelle des 12 derniers mois (devis acceptés)
  useEffect(() => {
    let actif = true;
    (async () => {
      const debut = decaler(-11); // 11 mois complets + le mois en cours
      const du = `${debut.getFullYear()}-${String(debut.getMonth() + 1).padStart(2, "0")}-01`;
      const [liste, conso] = await Promise.all([
        fetch("/api/articles").then((r) => r.json()).catch(() => []),
        fetch(`/api/articles/consommations?articleId=${articleId}&statut=Accepté&du=${du}`)
          .then(async (r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);
      if (!actif) return;
      setArticle(Array.isArray(liste) ? liste.find((a: any) => a.id === articleId) ?? null : null);
      if (!conso) {
        toast({ title: "Consommations indisponibles", variant: "error" });
        setHistorique(new Array(12).fill(0));
        return;
      }
      const mois = new Array(12).fill(0);
      for (const l of conso.lignes as { date: string; quantite: number }[]) {
        const d = new Date(l.date);
        const i = (d.getFullYear() - debut.getFullYear()) * 12 + d.getMonth() - debut.getMonth();
        if (i >= 0 && i < 12) mois[i] += l.quantite;
      }
      setHistorique(mois);
    })();
    return () => {
      actif = false;
    };
  }, [articleId, toast]);

  const maj = (patch: Partial<Reglages>) => setReg((r) => ({ ...r, ...patch }));
  const unite = UNITES[article?.type_calcul ?? ""] ?? "";
  const stock = reg.stock ?? article?.quantite_disponible ?? 0;
  const besoinCarnet = reg.carnet * (1 + reg.chutePct / 100);

  const entree = useMemo(
    () => ({
      historique: historique ?? new Array(12).fill(0),
      methode: reg.methode,
      params: { alpha: reg.alpha, beta: reg.beta },
      service: reg.service,
      delaiJours: reg.delaiJours,
      couvertureMois: reg.couvertureMois,
      stock,
      transit: reg.transit,
      besoinCarnet,
    }),
    [historique, reg, stock, besoinCarnet]
  );
  const r = useMemo(() => analyser(entree), [entree]);
  const comparaison = useMemo(
    () =>
      METHODES.map((m) => ({ ...m, erreur: essai(m.cle, entree.historique, entree.params) })),
    [entree.historique, entree.params]
  );
  const meilleure = comparaison.reduce<{ cle: Methode; rmse: number } | null>(
    (b, m) => (m.erreur && (!b || m.erreur.rmse < b.rmse) ? { cle: m.cle, rmse: m.erreur.rmse } : b),
    null
  )?.cle;

  if (!historique) return <p className="text-sm text-muted-foreground">Chargement...</p>;

  const sansHistorique = historique.every((v) => v === 0);
  const commandeMaintenant = r.jourPointCommande === 0 || besoinCarnet > r.position;
  const qte = quantiteACommander(r, besoinCarnet);
  const f = (v: number, d = 0) => `${formatNumber(v, d)} ${unite}`.trim();

  let titre: string;
  let detail: string;
  let ton = "border-green-500";
  if (commandeMaintenant) {
    ton = "border-red-500";
    titre = `Commandez ${f(qte)} maintenant`;
    const raisons = [];
    if (r.jourPointCommande === 0) raisons.push(`la position (stock + en transit) de ${f(r.position)} est sous le point de commande de ${f(r.pointCommande)}`);
    if (besoinCarnet > r.position) raisons.push(`le carnet demande ${f(besoinCarnet)}, chute comprise`);
    detail = `Pourquoi : ${raisons.join(" ; et ")}.`;
  } else if (r.jourPointCommande !== null) {
    if (r.jourPointCommande <= 45) ton = "border-amber-500";
    titre = `Prochaine commande vers le ${dansJours(r.jourPointCommande)}`;
    detail = `Prévoyez environ ${f(Math.ceil(Math.max(0, r.niveauCible - r.pointCommande)))} à ce moment-là. Position actuelle ${f(r.position)}, point de commande ${f(r.pointCommande)}.`;
  } else {
    titre = "Aucune commande à prévoir sur 12 mois";
    detail = `La position de ${f(r.position)} couvre la consommation attendue, stock de sécurité compris.`;
  }
  const ruptureAvantLivraison = r.jourRupture !== null && r.jourRupture < reg.delaiJours;

  return (
    <div className="space-y-6">
      {sansHistorique && (
        <p className="rounded-md border-l-4 border-amber-500 bg-amber-50 p-3 text-sm">
          Aucune consommation (devis acceptés) sur les 12 derniers mois, mois en cours compris, pour cet article : la prévision est nulle.
        </p>
      )}

      <Card className={`border-l-8 ${ton}`}>
        <CardContent className="space-y-2 p-5">
          <h2 className="text-2xl font-bold">{titre}</h2>
          <p className="text-sm">{detail}</p>
          {ruptureAvantLivraison && (
            <p className="text-sm font-semibold text-red-600">
              Rupture estimée vers le {dansJours(r.jourRupture!)}, avant l'arrivée d'une nouvelle commande ({reg.delaiJours} jours de délai).
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Consommation et prévision</CardTitle></CardHeader>
          <CardContent>
            <Graphique historique={historique} r={r} horizon={reg.horizon} service={reg.service} />
            <div className="mt-4 grid grid-cols-3 border-t sm:grid-cols-6">
              {r.prevision.slice(0, reg.horizon).map((v, i) => (
                <div key={i} className="border-b p-2">
                  <span className="text-xs text-muted-foreground">{libelleMois(i + 1)}</span>
                  <b className="block text-lg">{formatNumber(v)}</b>
                  <span className="text-xs text-muted-foreground">
                    {formatNumber(Math.max(0, v - r.z * r.sigma))} à {formatNumber(v + r.z * r.sigma)}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Résultat</CardTitle></CardHeader>
          <CardContent>
            <dl className="divide-y text-sm">
              {([
                ["Point de commande", f(r.pointCommande)],
                ["Stock de sécurité", f(r.stockSecurite)],
                ["Consommation pendant le délai", f(r.consoDelai)],
                ["Niveau cible après commande", f(r.niveauCible)],
                ["Position actuelle", f(r.position)],
                ["Couverture de la position", r.moyenne3Mois > 0 ? `${formatNumber(r.position / r.moyenne3Mois, 1)} mois` : "n/d"],
                ["Besoin du carnet (chute comprise)", f(besoinCarnet, 1)],
              ] as const).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 py-2">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="font-mono font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Stock et approvisionnement</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Stock actuel {unite && `(${unite})`}</Label>
              <Input type="number" min={0} step="any" value={stock} onChange={(e) => maj({ stock: num(e.target.value) })} />
              {article && !article.suivi_stock && (
                <p className="text-xs text-muted-foreground">Suivi de stock désactivé pour cet article : à saisir ici.</p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Déjà commandé, en transit</Label>
              <Input type="number" min={0} step="any" value={reg.transit} onChange={(e) => maj({ transit: num(e.target.value) })} />
            </div>
            <div className="space-y-2">
              <Label>Délai d'approvisionnement (jours)</Label>
              <Input type="number" min={1} step={1} value={reg.delaiJours} onChange={(e) => maj({ delaiJours: Math.max(1, num(e.target.value)) })} />
            </div>
            <div className="space-y-2">
              <Label>Couverture visée à chaque commande (mois)</Label>
              <Input type="number" min={1} max={9} step={1} value={reg.couvertureMois} onChange={(e) => maj({ couvertureMois: Math.max(1, num(e.target.value)) })} />
            </div>
            <div className="space-y-2">
              <Label>Carnet de commandes (besoin hors chute)</Label>
              <Input type="number" min={0} step="any" value={reg.carnet} onChange={(e) => maj({ carnet: num(e.target.value) })} />
            </div>
            <div className="space-y-2">
              <Label>Chute sur le carnet (%)</Label>
              <Input type="number" min={0} max={60} step="0.5" value={reg.chutePct} onChange={(e) => maj({ chutePct: Math.min(60, num(e.target.value)) })} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Méthode de prévision</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label>Méthode</Label>
              <select className={selectClass} value={reg.methode} onChange={(e) => maj({ methode: e.target.value as Methode })}>
                {METHODES.map((m) => (
                  <option key={m.cle} value={m.cle}>{m.libelle}</option>
                ))}
              </select>
            </div>
            {["ses", "holt", "croston"].includes(reg.methode) && (
              <div className="space-y-2 sm:col-span-2">
                <Label>Réactivité aux derniers mois : {formatNumber(reg.alpha, 2)}</Label>
                <input type="range" min={0.05} max={0.9} step={0.05} value={reg.alpha} onChange={(e) => maj({ alpha: parseFloat(e.target.value) })} className="w-full" />
              </div>
            )}
            {reg.methode === "holt" && (
              <div className="space-y-2 sm:col-span-2">
                <Label>Sensibilité à la tendance : {formatNumber(reg.beta, 2)}</Label>
                <input type="range" min={0.05} max={0.6} step={0.05} value={reg.beta} onChange={(e) => maj({ beta: parseFloat(e.target.value) })} className="w-full" />
              </div>
            )}
            <div className="space-y-2">
              <Label>Niveau de service</Label>
              <select className={selectClass} value={reg.service} onChange={(e) => maj({ service: e.target.value })}>
                {Object.keys(Z_SERVICE).map((k) => (
                  <option key={k} value={k}>{k.replace(".", ",")} %</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label>Horizon affiché</Label>
              <select className={selectClass} value={reg.horizon} onChange={(e) => maj({ horizon: Number(e.target.value) })}>
                {[3, 6, 12].map((h) => (
                  <option key={h} value={h}>{h} mois</option>
                ))}
              </select>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Quelle méthode choisir</CardTitle>
          <p className="text-sm text-muted-foreground">
            Chaque méthode est testée sur l'historique réel : à chaque mois elle prévoit le suivant, puis on compare au réel. Plus l'erreur est faible, mieux elle convient.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Méthode</TableHead>
                <TableHead className="text-right">Erreur moyenne (MAE)</TableHead>
                <TableHead className="text-right">RMSE</TableHead>
                <TableHead className="text-right">MAPE</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {comparaison.map((m) => (
                <TableRow key={m.cle}>
                  <TableCell>
                    {m.libelle}
                    {m.cle === meilleure && <span className="ml-2 text-xs font-semibold text-green-700">(erreur la plus faible)</span>}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs">{m.erreur ? formatNumber(m.erreur.mae, 1) : "n/d"}</TableCell>
                  <TableCell className="text-right font-mono text-xs">{m.erreur ? formatNumber(m.erreur.rmse, 1) : "n/d"}</TableCell>
                  <TableCell className="text-right font-mono text-xs">{m.erreur?.mape != null ? `${formatNumber(m.erreur.mape)} %` : "n/d"}</TableCell>
                  <TableCell className="text-right">
                    {m.cle === reg.methode ? (
                      <span className="text-xs text-muted-foreground">Méthode utilisée</span>
                    ) : (
                      <Button variant="outline" size="sm" onClick={() => maj({ methode: m.cle })}>Utiliser</Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <p className="max-w-3xl text-xs text-muted-foreground">
        Le stock de sécurité couvre l'erreur de prévision pendant le délai d'approvisionnement. Le point de commande est la consommation attendue pendant ce délai plus le stock de sécurité :
        quand la position (stock + en transit) l'atteint, il faut commander. L'historique vient des devis acceptés ; le mois en cours est partiel, ce qui peut sous-estimer la prévision ; les réglages sont mémorisés dans ce navigateur.
      </p>
    </div>
  );
}

function Graphique({ historique, r, horizon, service }: { historique: number[]; r: ReturnType<typeof analyser>; horizon: number; service: string }) {
  const n = historique.length;
  const total = n + horizon;
  const W = 640, H = 280, G = 48, D = 10, T = 14, B = 36;
  const prev = r.prevision.slice(0, horizon);
  const marge = r.z * r.sigma;
  const maxV = Math.max(1, ...historique, ...prev.map((v) => v + marge)) * 1.08;
  const pas = (() => {
    const brut = maxV / 4;
    const p = Math.pow(10, Math.floor(Math.log10(brut)));
    const m = brut / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  })();
  const cw = (W - G - D) / total;
  const x = (j: number) => G + (j + 0.5) * cw;
  const y = (v: number) => T + (H - T - B) * (1 - v / maxV);
  const bw = Math.max(5, cw * 0.62);
  const xAuj = G + n * cw;
  const haut = prev.map((v, i) => `${x(n + i).toFixed(1)},${y(v + marge).toFixed(1)}`);
  const bas = prev.map((v, i) => `${x(n + i).toFixed(1)},${y(Math.max(0, v - marge)).toFixed(1)}`).reverse();
  const graduations: number[] = [];
  for (let v = 0; v <= maxV; v += pas) graduations.push(v);
  const FC = "#00658e";

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[460px]" role="img" aria-label="Consommation mensuelle sur 12 mois et prévision">
        {graduations.map((v) => (
          <g key={v}>
            <line x1={G} x2={W - D} y1={y(v)} y2={y(v)} stroke="#e2e8f0" />
            <text x={G - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#64748b">{formatNumber(v)}</text>
          </g>
        ))}
        {historique.map((v, i) => (
          <rect key={i} x={x(i) - bw / 2} y={y(v)} width={bw} height={Math.max(0, y(0) - y(v))} rx="1.5" fill="#94a3b8" opacity={i === n - 1 ? 0.5 : 1} />
        ))}
        <line x1={xAuj} x2={xAuj} y1={T} y2={H - B} stroke="#334155" strokeDasharray="4 3" />
        <polygon points={[...haut, ...bas].join(" ")} fill={FC} opacity="0.15" />
        <polyline points={prev.map((v, i) => `${x(n + i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")} fill="none" stroke={FC} strokeWidth="2.5" />
        {prev.map((v, i) => (
          <circle key={i} cx={x(n + i)} cy={y(v)} r="3.2" fill={FC} />
        ))}
        {Array.from({ length: total }, (_, i) =>
          i % (total > 14 ? 2 : 1) === 0 ? (
            <text key={i} x={x(i)} y={H - B + 16} textAnchor="middle" fontSize="11" fill="#64748b">{libelleMois(i - n + 1)}</text>
          ) : null
        )}
        <text x={xAuj + 6} y={T + 10} fontSize="11" fill="#334155">Aujourd'hui</text>
      </svg>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span><i className="mr-1.5 inline-block h-2.5 w-3.5 bg-slate-400" />Consommation réelle</span>
        <span><i className="mr-1.5 inline-block h-2.5 w-3.5 bg-slate-400 opacity-50" />Mois en cours (partiel)</span>
        <span><i className="mr-1.5 inline-block h-[3px] w-3.5 align-middle" style={{ background: FC }} />Prévision</span>
        <span><i className="mr-1.5 inline-block h-2.5 w-3.5 opacity-20" style={{ background: FC }} />Marge d'incertitude ({service.replace(".", ",")} %)</span>
      </div>
    </div>
  );
}
