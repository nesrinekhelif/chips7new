import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowLeft } from "lucide-react";
import { cn, formatDA, formatDate } from "@/lib/utils";
import { LienImpression, cheminImpression } from "@/components/impression/lien-impression";
import { AnnulerVersement } from "./annuler";

export const dynamic = "force-dynamic";

// Copie locale : les exports d'un module « use client » (finance-panel) ne sont pas lisibles côté serveur
const TYPE_VERSEMENT_LABELS: Record<string, string> = {
  versement: "Versement",
  avoir: "Avoir",
  remboursement: "Remboursement",
};

/** Détail d'un encaissement : montants, affectations aux commandes (actives et retirées), annulation. */
export default async function VersementPage({ params }: { params: { id: string } }) {
  const id = parseInt(params.id, 10);
  if (isNaN(id)) notFound();

  const v = await db.versement.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, nom: true, telephone: true } },
      affectations: {
        orderBy: { id: "asc" },
        include: { commande: { select: { id: true, numeroCommande: true, nomFichier: true, statut: true } } },
      },
    },
  });
  if (!v) notFound();

  const montant = Number(v.montant);
  const affecte = v.affectations.filter((a) => !a.retireLe).reduce((s, a) => s + Number(a.montant), 0);
  const titre = TYPE_VERSEMENT_LABELS[v.type] ?? v.type;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/app/finances/versements" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3 w-3" /> Versements clients
          </Link>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold tracking-tight">
            {titre} <span className="font-mono">{v.numeroRecu || `#${v.id}`}</span>
            {v.annule ? <Badge variant="danger">Annulé</Badge> : <Badge variant="success">Actif</Badge>}
          </h1>
          <p className="text-sm text-muted-foreground">
            {v.client.nom} · {formatDate(v.dateVersement)}
          </p>
        </div>
        <div className="flex gap-2">
          {v.numeroRecu && !v.annule && (
            <LienImpression href={cheminImpression.recu(v.id)} titre={`Imprimer le reçu ${v.numeroRecu}`}>
              Imprimer le reçu
            </LienImpression>
          )}
          {!v.annule && <AnnulerVersement versementId={v.id} clientId={v.clientId} libelle={v.numeroRecu || `#${v.id}`} />}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Montant" valeur={formatDA(montant)} className={cn(v.annule && "line-through")} />
        <Kpi label="Affecté aux commandes" valeur={formatDA(affecte)} className="text-green-600" />
        <Kpi label="Non affecté (crédit)" valeur={formatDA(Math.max(montant - affecte, 0))} className="text-blue-600" />
        <Kpi label="Mode" valeur={v.mode || "—"} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Informations</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Info label="Client">
              {v.client.nom}
              {v.client.telephone && <span className="text-muted-foreground"> — {v.client.telephone}</span>}
              <Link href={`/app/finances/versements?clientId=${v.client.id}`} className="block text-xs text-primary hover:underline">
                Tous ses versements
              </Link>
            </Info>
            <Info label="Référence">{v.reference || "—"}</Info>
            <Info label="Saisi par">
              {v.saisiPar || "—"} le {formatDate(v.createdAt)}
            </Info>
            <Info label="Source">{v.source}</Info>
            <div className="sm:col-span-2">
              <Info label="Note">{v.note || "—"}</Info>
            </div>
            {v.annule && (
              <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 sm:col-span-2">
                <p className="font-medium text-destructive">
                  Annulé le {formatDate(v.annuleLe)}
                  {v.annulePar ? ` par ${v.annulePar}` : ""}
                </p>
                {v.annuleMotif && <p className="text-xs">Motif : {v.annuleMotif}</p>}
              </div>
            )}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Affectations</CardTitle>
          <CardDescription>Commandes réglées par cet encaissement. Une affectation retirée reste visible pour l&apos;historique.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Commande</TableHead>
                <TableHead className="hidden sm:table-cell">Statut</TableHead>
                <TableHead className="text-right">Montant</TableHead>
                <TableHead>État</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {v.affectations.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-6 text-center text-muted-foreground">
                    Aucune affectation : le montant est en crédit du client.
                  </TableCell>
                </TableRow>
              ) : (
                v.affectations.map((a) => (
                  <TableRow key={a.id} className={cn(a.retireLe && "text-muted-foreground")}>
                    <TableCell>
                      <Link href={`/app/commandes/${a.commande.id}`} className="font-mono text-xs text-primary hover:underline">
                        {a.commande.numeroCommande}
                      </Link>
                      <p className="text-xs text-muted-foreground">{a.commande.nomFichier}</p>
                    </TableCell>
                    <TableCell className="hidden text-xs sm:table-cell">{a.commande.statut}</TableCell>
                    <TableCell className={cn("whitespace-nowrap text-right font-mono text-xs", a.retireLe && "line-through")}>
                      {formatDA(Number(a.montant))}
                    </TableCell>
                    <TableCell className="text-xs">
                      {a.retireLe ? (
                        <>
                          Retirée le {formatDate(a.retireLe)}
                          {a.retireMotif && <span className="block text-[11px]">{a.retireMotif}</span>}
                        </>
                      ) : (
                        "Active"
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function Kpi({ label, valeur, className }: { label: string; valeur: string; className?: string }) {
  return (
    <Card className="cmyk-border-top">
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn("text-lg font-bold", className)}>{valeur}</p>
      </CardContent>
    </Card>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
