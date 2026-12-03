import { db } from "@/lib/db";
import { creances } from "@/lib/finances";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { formatDA, formatDate } from "@/lib/utils";
import { Download, Plus, Wallet } from "lucide-react";
import Link from "next/link";
import { BalanceAgee } from "@/components/finances/balance-agee";

export const dynamic = "force-dynamic";

const TYPE_LABELS: Record<string, string> = {
  versement: "Versement",
  avoir: "Avoir",
  remboursement: "Remboursement",
};

/** Nombre d'encaissements récents affichés (avec leur numéro de reçu). */
const NB_RECENTS = 25;

export default async function FinancesPage() {
  const [lignes, recents] = await Promise.all([
    creances(),
    db.versement.findMany({
      orderBy: [{ dateVersement: "desc" }, { id: "desc" }],
      take: NB_RECENTS,
      select: {
        id: true,
        numeroRecu: true,
        type: true,
        dateVersement: true,
        montant: true,
        mode: true,
        reference: true,
        annule: true,
        client: { select: { nom: true } },
      },
    }),
  ]);
  const totaux = {
    facture: lignes.reduce((s, l) => s + l.facture, 0),
    verse: lignes.reduce((s, l) => s + l.verse, 0),
    avoirs: lignes.reduce((s, l) => s + l.avoirs, 0),
    balance: lignes.reduce((s, l) => s + l.balance, 0),
    t1: lignes.reduce((s, l) => s + l.t1, 0),
    t2: lignes.reduce((s, l) => s + l.t2, 0),
    t3: lignes.reduce((s, l) => s + l.t3, 0),
    t4: lignes.reduce((s, l) => s + l.t4, 0),
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Finances</h1>
          <p className="text-sm text-muted-foreground">Créances clients et vieillissement</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/api/finances/export.csv">
            <span className="inline-flex h-10 items-center gap-2 rounded-md border border-input bg-transparent px-4 text-sm font-medium hover:bg-accent cursor-pointer">
              <Download className="h-4 w-4" />
              Export CSV
            </span>
          </Link>
          <Link href="/app/finances/versements">
            <span className="inline-flex h-10 items-center gap-2 rounded-md border border-input bg-transparent px-4 text-sm font-medium hover:bg-accent cursor-pointer">
              <Wallet className="h-4 w-4" />
              Versements clients
            </span>
          </Link>
          <Link href="/app/finances/versements/nouveau">
            <span className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer">
              <Plus className="h-4 w-4" />
              Nouveau versement
            </span>
          </Link>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-sm text-muted-foreground">Total facturé</p>
            <p className="mt-1 text-2xl font-bold">{formatDA(totaux.facture, 0)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-sm text-muted-foreground">Total encaissé</p>
            <p className="mt-1 text-2xl font-bold text-green-600">{formatDA(totaux.verse, 0)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-sm text-muted-foreground">Avoirs</p>
            <p className="mt-1 text-2xl font-bold text-amber-600">{formatDA(totaux.avoirs, 0)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-sm text-muted-foreground">Reste à encaisser</p>
            <p className="mt-1 text-2xl font-bold text-destructive">{formatDA(totaux.balance, 0)}</p>
          </CardContent>
        </Card>
      </div>

      {/* Balance âgée : recherche, filtres et tri */}
      <BalanceAgee lignes={lignes} />

      {/* Derniers encaissements (lot 5 : numéro de reçu) */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div className="space-y-1.5">
            <CardTitle>Derniers encaissements</CardTitle>
            <CardDescription>
              Les {NB_RECENTS} derniers versements, avoirs et remboursements — chaque versement ou remboursement reçoit un
              numéro de reçu à l&apos;enregistrement.
            </CardDescription>
          </div>
          <Link href="/app/finances/versements" className="text-sm font-medium text-primary hover:underline">
            Tous les versements →
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>N° reçu</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Mode</TableHead>
                <TableHead className="text-right">Montant</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recents.map((v) => (
                <TableRow key={v.id} className={v.annule ? "text-muted-foreground" : undefined}>
                  <TableCell className="whitespace-nowrap font-mono text-xs">
                    <Link
                      href={`/app/finances/versements/${v.id}`}
                      className={`text-primary hover:underline${v.annule ? " line-through" : ""}`}
                    >
                      {v.numeroRecu || `#${v.id}`}
                    </Link>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{formatDate(v.dateVersement)}</TableCell>
                  <TableCell className="font-medium">{v.client?.nom || "—"}</TableCell>
                  <TableCell className="text-xs">
                    <span className="inline-flex flex-wrap items-center gap-1">
                      {TYPE_LABELS[v.type] ?? v.type}
                      {v.annule && <Badge variant="danger">Annulé</Badge>}
                    </span>
                  </TableCell>
                  <TableCell className="text-xs">
                    {v.mode || "—"}
                    {v.reference && <span className="block text-[11px] text-muted-foreground">{v.reference}</span>}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-mono text-xs">
                    <span className={v.annule ? "line-through" : v.type === "versement" ? "text-green-600" : undefined}>
                      {formatDA(Number(v.montant))}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
              {recents.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    Aucun encaissement enregistré.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
