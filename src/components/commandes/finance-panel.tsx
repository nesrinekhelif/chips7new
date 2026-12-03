"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import { CheckCircle2, Clock, Receipt, Scale, Wallet, XCircle } from "lucide-react";
import { cn, formatDA, formatDate } from "@/lib/utils";
import {
  STATUTS_FINANCIERS, type Rapprochement as RapprochementDTO, type StatutFinancier,
} from "@/lib/finance-statut";
import type { financeDeLaCommande } from "@/lib/factures-serveur";
import { STATUTS } from "@/lib/workflow";
import { LienImpression, cheminImpression } from "@/components/impression/lien-impression";
import { formatDateHeure } from "./devis-panel";

// ─────────────────────────── Contrat d'API (GET /api/commandes/[id]/finance) ───────────────────────────

/** Réponse de GET /api/commandes/[id]/finance (lib/factures-serveur `financeDeLaCommande`). */
export type ReponseFinance = NonNullable<Awaited<ReturnType<typeof financeDeLaCommande>>>;

/** Données de la commande (fiche, snake_case) utiles au bloc. */
export interface CommandePourFinance {
  id: number;
  statut: string;
  avec_facture: boolean;
  origine: string;
  prix_chip7: number;
  verse: number;
  reste_a_payer: number;
}

export const TYPE_VERSEMENT_LABELS: Record<string, string> = {
  versement: "Versement",
  avoir: "Avoir",
  remboursement: "Remboursement",
};

/** Couleur du badge par statut financier (libellés : lib/finance-statut). */
export const FINANCE_BADGE: Record<StatutFinancier, string> = {
  [STATUTS_FINANCIERS.EN_ATTENTE_CONFIRMATION]: "badge-neutral",
  [STATUTS_FINANCIERS.ACOMPTE]: "badge-info",
  [STATUTS_FINANCIERS.EN_ATTENTE_REGLEMENT]: "badge-warning",
  [STATUTS_FINANCIERS.FACTUREE]: "badge-system",
  [STATUTS_FINANCIERS.SOLDEE]: "badge-success",
  [STATUTS_FINANCIERS.CLOTUREE]: "badge-success",
  [STATUTS_FINANCIERS.ANNULEE]: "badge-danger",
};

/** Badge du statut financier. */
export function BadgeFinancier({ statut, className }: { statut: string | null | undefined; className?: string }) {
  if (!statut) return <span className="text-xs text-muted-foreground">—</span>;
  return <Badge className={cn(FINANCE_BADGE[statut as StatutFinancier] || "badge-neutral", "whitespace-nowrap", className)}>{statut}</Badge>;
}

// ─────────────────────────── Composant ───────────────────────────

/**
 * Bloc « Finance » de la fiche commande : statut financier, montants, acompte, facture,
 * rapprochement devis / facture / encaissé et versements (avec numéro de reçu).
 * Lecture seule : les actions (émettre / annuler la facture, avenant) passent par la procédure.
 */
export function FinancePanel({
  commande,
  refresh = 0,
  actions,
  onFacture,
}: {
  commande: CommandePourFinance;
  /** Incrémenté par la page après une action ou un paiement : recharge le bloc. */
  refresh?: number;
  /** Boutons placés dans l'en-tête du bloc (ex. « Marquer payée »). */
  actions?: React.ReactNode;
  /** Facture active (ou null) à chaque chargement : la fiche en tire son lien d'impression. */
  onFacture?: (facture: { id: number; numero: string } | null) => void;
}) {
  const [data, setData] = useState<ReponseFinance | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [masque, setMasque] = useState(false);

  const charger = useCallback(async () => {
    let res: Response;
    try {
      res = await fetch(`/api/commandes/${commande.id}/finance`);
    } catch {
      setErreur("Serveur injoignable");
      return;
    }
    const d = await res.json().catch(() => ({}));
    if (res.status === 403) {
      // Rôle sans accès au suivi financier : le bloc n'est pas affiché
      setMasque(true);
      return;
    }
    if (!res.ok) {
      setErreur(d.error || "Impossible de charger le suivi financier");
      return;
    }
    setErreur(null);
    setMasque(false);
    setData(d as ReponseFinance);
    const f = (d as ReponseFinance).facture;
    onFacture?.(f ? { id: f.id, numero: f.numero } : null);
  }, [commande.id, onFacture]);

  useEffect(() => {
    charger();
  }, [charger, refresh]);

  if (masque) return null;

  const avecFacture = commande.avec_facture;
  const importee = commande.origine === "IMPORT";
  // Montants de l'API finance (reflet des versements), sinon ceux de la fiche
  const du = Number(data?.prix ?? commande.prix_chip7 ?? 0);
  const verse = Number(data?.verse ?? commande.verse ?? 0);
  const reste = Number(data?.reste ?? commande.reste_a_payer ?? 0);
  const annulees = data ? data.factures.filter((f) => !f.actif) : [];

  return (
    <Card className="cmyk-border-top">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex flex-wrap items-center gap-2">
            <Wallet className="h-5 w-5" />
            Finance
            {data && <BadgeFinancier statut={data.statutFinancier} />}
          </CardTitle>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
        <CardDescription>
          Montant dû = devis accepté ({avecFacture ? "TTC, commande avec facture" : "HT, commande sans facture"}).
          Les encaissements proviennent des versements affectés à la commande.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5 text-sm">
        {erreur ? (
          <p className="text-destructive">{erreur}</p>
        ) : !data ? (
          <p className="py-4 text-center text-muted-foreground">Chargement…</p>
        ) : (
          <>
            {/* Montants */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi label="Montant dû" valeur={formatDA(du)} />
              <Kpi label="Versé" valeur={formatDA(verse)} className="text-green-600" />
              {du <= 0 && verse > 0 ? (
                // Versement reçu avant le devis : ce n'est pas un trop-perçu, le montant dû n'est pas encore fixé
                <Kpi label="Reste à payer" valeur="Après validation du devis" className="text-muted-foreground" />
              ) : (
                <Kpi
                  label={reste < 0 ? "Trop-perçu" : "Reste à payer"}
                  valeur={formatDA(Math.abs(reste))}
                  className={reste > 0 ? "text-destructive" : reste < 0 ? "text-blue-600" : "text-muted-foreground"}
                />
              )}
              <Kpi
                label={`Acompte${data.acomptePct > 0 ? ` (${data.acomptePct} %)` : ""} attendu / encaissé`}
                valeur={
                  data.acompte.attendu > 0
                    ? `${formatDA(data.acompte.attendu)} / ${formatDA(data.acompte.encaisse)}`
                    : "Aucun acompte"
                }
                detail={
                  data.acompte.attendu > 0
                    ? data.acompte.restant > 0
                      ? `Reste ${formatDA(data.acompte.restant)} d'acompte`
                      : "Acompte réglé"
                    : undefined
                }
                petit
              />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              {/* Facture */}
              <Section titre="Facture" icone={<Receipt className="h-3.5 w-3.5" />}>
                {data.facture ? (
                  <div className="rounded-md border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold">{data.facture.numero}</span>
                      <Badge variant="success">Active</Badge>
                    </div>
                    <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                      <Info label="Émise le" valeur={formatDateHeure(data.facture.dateEmission)} />
                      <Info label="Par" valeur={data.facture.emisPar || "—"} />
                      <Info label="Total HT" valeur={formatDA(data.facture.montantHt)} />
                      <Info label={`TVA (${data.facture.tauxTva} %)`} valeur={formatDA(data.facture.montantTva)} />
                      <Info label="Total TTC" valeur={formatDA(data.facture.montantTtc)} fort />
                      <Info label="BL de référence" valeur={data.facture.blNumero || "—"} mono />
                    </dl>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground">Consultable dans le panneau Documents.</p>
                      <LienImpression
                        href={cheminImpression.facture(data.facture.id)}
                        titre={`Imprimer ${data.facture.numero}`}
                      />
                    </div>
                  </div>
                ) : (
                  <p className="text-muted-foreground">
                    Aucune facture active
                    {importee
                      ? " (commande importée)."
                      : du > 0 && reste <= 0.004
                        ? " — commande soldée : utilisez « Émettre la facture » en haut de la page."
                        : ` — « Émettre la facture » sera proposée dès que la commande est soldée (reste ${formatDA(reste)}).`}
                  </p>
                )}
                {annulees.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                    {annulees.map((f) => (
                      <li key={f.id}>
                        <span className="font-mono line-through">{f.numero}</span> annulée le{" "}
                        {formatDate(f.annuleeLe)}
                        {f.annuleePar ? ` par ${f.annuleePar}` : ""}
                        {f.motifAnnulation ? ` — ${f.motifAnnulation}` : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              {/* Rapprochement */}
              <Section titre="Rapprochement" icone={<Scale className="h-3.5 w-3.5" />}>
                <Rapprochement r={data.rapprochement} cloturee={commande.statut === STATUTS.CLOTUREE} />
              </Section>
            </div>

            {/* Versements */}
            <Section titre={`Versements affectés (${data.versements.length})`} icone={<Wallet className="h-3.5 w-3.5" />}>
              {data.versements.length === 0 ? (
                <p className="text-muted-foreground">Aucun versement affecté à cette commande.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>N° reçu</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Mode</TableHead>
                      <TableHead className="text-right">Montant</TableHead>
                      <TableHead className="text-right">Affecté ici</TableHead>
                      <TableHead className="w-10">
                        <span className="sr-only">Reçu</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.versements.map((v) => (
                      <TableRow key={v.id}>
                        <TableCell className="whitespace-nowrap font-mono text-xs">
                          {v.numeroRecu || <span className="text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs">{formatDate(v.date)}</TableCell>
                        <TableCell className="text-xs">{TYPE_VERSEMENT_LABELS[v.type] ?? v.type}</TableCell>
                        <TableCell className="text-xs">{v.mode || "—"}</TableCell>
                        <TableCell className="whitespace-nowrap text-right font-mono text-xs">{formatDA(v.montant)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right font-mono text-xs text-green-600">
                          {formatDA(v.montantAffecte)}
                        </TableCell>
                        <TableCell className="py-1 text-right">
                          {v.numeroRecu && (
                            <LienImpression href={cheminImpression.recu(v.id)} titre={`Imprimer le reçu ${v.numeroRecu}`}>
                              Reçu
                            </LienImpression>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Section>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────── Sous-composants ───────────────────────────

/**
 * Pastilles des contrôles effectués par l'API (lib/finance-statut `rapprochement`) :
 * devis accepté = montant dû ; facture TTC = montant dû ; encaissé = montant dû.
 * Tant que la commande n'est pas clôturée, un encaissement incomplet est attendu : pastille « à solder ».
 */
function Rapprochement({ r, cloturee }: { r: RapprochementDTO; cloturee: boolean }) {
  const controles = Array.isArray(r.controles) ? r.controles : [];
  const enCours = (c: RapprochementDTO["controles"][number]) => !c.ok && c.cle === "encaisse" && !cloturee;
  const echecs = controles.filter((c) => !c.ok);

  return (
    <div className="space-y-2">
      {controles.length === 0 ? (
        <p className="text-xs text-muted-foreground">Aucun contrôle applicable (commande sans devis).</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {controles.map((c) => {
            const attente = enCours(c);
            return (
              <span
                key={c.cle}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs",
                  c.ok
                    ? "border-green-600/30 bg-green-50 text-green-800"
                    : attente
                      ? "border-amber-400/50 bg-amber-50 text-amber-900"
                      : "border-destructive/40 bg-destructive/5 text-destructive"
                )}
                title={attente ? "À solder : exigé seulement à la clôture" : undefined}
              >
                {c.ok ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : attente ? (
                  <Clock className="h-3.5 w-3.5" />
                ) : (
                  <XCircle className="h-3.5 w-3.5" />
                )}
                {c.label}
                {attente && " — à solder"}
              </span>
            );
          })}
        </div>
      )}
      {r.ok ? (
        controles.length > 0 && <p className="text-xs text-muted-foreground">Aucun écart.</p>
      ) : (
        <ul className="space-y-1 text-xs">
          {r.ecarts.map((e, i) => {
            // Les écarts suivent l'ordre des contrôles en échec
            const controle = echecs[i];
            const attente = controle ? enCours(controle) : false;
            return (
              <li key={e} className={cn("flex items-start gap-1.5", attente ? "text-amber-800" : "text-destructive")}>
                {attente ? <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                {e}
              </li>
            );
          })}
        </ul>
      )}
      {!cloturee && controles.some((c) => c.cle === "encaisse" && !c.ok) && (
        <p className="text-xs text-muted-foreground">L&apos;encaissement complet est exigé à la clôture.</p>
      )}
    </div>
  );
}

function Kpi({
  label,
  valeur,
  detail,
  className,
  petit,
}: {
  label: string;
  valeur: string;
  detail?: string;
  className?: string;
  petit?: boolean;
}) {
  return (
    <div className="rounded-md border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("font-bold", petit ? "text-sm" : "text-lg", className)}>{valeur}</p>
      {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}

function Section({ titre, icone, children }: { titre: string; icone: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {icone}
        {titre}
      </p>
      {children}
    </div>
  );
}

function Info({ label, valeur, fort, mono }: { label: string; valeur: string; fort?: boolean; mono?: boolean }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn(fort && "font-semibold", mono && "font-mono")}>{valeur}</dd>
    </div>
  );
}
