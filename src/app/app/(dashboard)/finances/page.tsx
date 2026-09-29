import { db } from "@/lib/db";
import { creances } from "@/lib/finances";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { formatDA, formatDate } from "@/lib/utils";
import { Download } from "lucide-react";
import Link from "next/link";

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
        <Link href="/api/finances/export.csv">
          <span className="inline-flex h-10 items-center gap-2 rounded-md border border-input bg-transparent px-4 text-sm font-medium hover:bg-accent cursor-pointer">
            <Download className="h-4 w-4" />
            Export CSV
          </span>
        </Link>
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

      {/* Aging table */}
      <Card>
        <CardHeader>
          <CardTitle>Balance âgée des clients</CardTitle>
          <CardDescription>Vieillissement des créances par tranche de 30 jours</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Client</TableHead>
                <TableHead className="text-right">Facturé</TableHead>
                <TableHead className="text-right">Versé</TableHead>
                <TableHead className="text-right">Avoirs</TableHead>
                <TableHead className="text-right">Balance</TableHead>
                <TableHead className="text-right">0-30j</TableHead>
                <TableHead className="text-right">31-60j</TableHead>
                <TableHead className="text-right">61-90j</TableHead>
                <TableHead className="text-right">&gt;90j</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lignes.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>
                    <p className="font-medium">{l.nom}</p>
                    <p className="text-xs text-muted-foreground">{l.telephone || ""}</p>
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs">{formatDA(l.facture, 0)}</TableCell>
                  <TableCell className="text-right font-mono text-xs text-green-600">{formatDA(l.verse, 0)}</TableCell>
                  <TableCell className="text-right font-mono text-xs text-amber-600">{formatDA(l.avoirs, 0)}</TableCell>
                  <TableCell className="text-right font-mono text-xs">
                    <span className={l.balance > 0 ? "text-destructive font-semibold" : l.balance < 0 ? "text-blue-600 font-semibold" : "text-muted-foreground"}>
                      {formatDA(l.balance, 0)}
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs">{formatDA(l.t1, 0)}</TableCell>
                  <TableCell className="text-right font-mono text-xs">{formatDA(l.t2, 0)}</TableCell>
                  <TableCell className="text-right font-mono text-xs">{formatDA(l.t3, 0)}</TableCell>
                  <TableCell className="text-right font-mono text-xs">
                    {l.t4 > 0 ? <span className="text-destructive font-semibold">{formatDA(l.t4, 0)}</span> : "—"}
                  </TableCell>
                </TableRow>
              ))}
              {lignes.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="text-center text-muted-foreground py-8">
                    Aucune créance.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
            {lignes.length > 0 && (
              <tfoot>
                <TableRow className="border-t-2 border-border font-semibold">
                  <TableCell>Total</TableCell>
                  <TableCell className="text-right font-mono text-xs">{formatDA(totaux.facture, 0)}</TableCell>
                  <TableCell className="text-right font-mono text-xs text-green-600">{formatDA(totaux.verse, 0)}</TableCell>
                  <TableCell className="text-right font-mono text-xs text-amber-600">{formatDA(totaux.avoirs, 0)}</TableCell>
                  <TableCell className="text-right font-mono text-xs text-destructive">{formatDA(totaux.balance, 0)}</TableCell>
                  <TableCell className="text-right font-mono text-xs">{formatDA(totaux.t1, 0)}</TableCell>
                  <TableCell className="text-right font-mono text-xs">{formatDA(totaux.t2, 0)}</TableCell>
                  <TableCell className="text-right font-mono text-xs">{formatDA(totaux.t3, 0)}</TableCell>
                  <TableCell className="text-right font-mono text-xs">{formatDA(totaux.t4, 0)}</TableCell>
                </TableRow>
              </tfoot>
            )}
          </Table>
        </CardContent>
      </Card>

      {/* Derniers encaissements (lot 5 : numéro de reçu) */}
      <Card>
        <CardHeader>
          <CardTitle>Derniers encaissements</CardTitle>
          <CardDescription>
            Les {NB_RECENTS} derniers versements, avoirs et remboursements — chaque versement ou remboursement reçoit un
            numéro de reçu à l&apos;enregistrement.
          </CardDescription>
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
                    <span className={v.annule ? "line-through" : undefined}>{v.numeroRecu || "—"}</span>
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
