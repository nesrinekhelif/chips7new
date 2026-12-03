"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Loader2, MoreHorizontal, Pencil, Plus, Receipt, Search, Trash2, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatDA } from "@/lib/utils";
import { ClientFormDialog } from "./client-form-dialog";
import { VersementsClientDialog } from "./versements-dialog";

export type ClientRow = {
  id: number;
  nom: string;
  personnel: string | null;
  localisation: string | null;
  telephone: string | null;
  email: string | null;
  adresse: string | null;
  typeMachine: string | null;
  contour: string | null;
  modePaiement: string;
  coefficientMarge: number;
  /** Crédit client (lib/credit) : null = pas de limite. */
  plafondCreance?: number | null;
  delaiPaiementJours?: number | null;
  nbCommandes: number;
  totalPrix: number;
  totalVerse: number;
  totalReste: number;
};

// Insensible à la casse et aux accents ; ignore les espaces pour les téléphones
function normalize(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

// Classeur g\u00e9n\u00e9r\u00e9 dans le navigateur \u00e0 partir de la liste affich\u00e9e (filtre de recherche compris) ;
// exceljs n'est charg\u00e9 qu'au clic pour ne pas alourdir la page.
async function exporterExcel(clients: ClientRow[]) {
  const { default: ExcelJS } = await import("exceljs");
  const classeur = new ExcelJS.Workbook();
  const feuille = classeur.addWorksheet("Clients", { views: [{ state: "frozen", ySplit: 1 }] });
  const da = "#,##0";
  feuille.columns = [
    { header: "Client", key: "nom", width: 30 },
    { header: "Personnel", key: "personnel", width: 22 },
    { header: "T\u00e9l\u00e9phone", key: "telephone", width: 16 },
    { header: "Email", key: "email", width: 26 },
    { header: "Localisation", key: "localisation", width: 18 },
    { header: "Adresse", key: "adresse", width: 30 },
    { header: "Type machine", key: "typeMachine", width: 16 },
    { header: "Contour", key: "contour", width: 12 },
    { header: "Mode de paiement", key: "modePaiement", width: 16 },
    { header: "Coef. marge", key: "coefficientMarge", width: 11 },
    { header: "Commandes", key: "nbCommandes", width: 11 },
    { header: "Total factur\u00e9 (DA)", key: "totalPrix", width: 18, style: { numFmt: da } },
    { header: "Vers\u00e9 (DA)", key: "totalVerse", width: 16, style: { numFmt: da } },
    { header: "Reste (DA)", key: "totalReste", width: 16, style: { numFmt: da } },
  ];
  feuille.addRows(clients);
  const entete = feuille.getRow(1);
  entete.font = { bold: true };
  entete.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
  feuille.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: feuille.columnCount } };

  const total = feuille.addRow({
    nom: "Total",
    nbCommandes: clients.reduce((s, c) => s + c.nbCommandes, 0),
    totalPrix: clients.reduce((s, c) => s + c.totalPrix, 0),
    totalVerse: clients.reduce((s, c) => s + c.totalVerse, 0),
    totalReste: clients.reduce((s, c) => s + c.totalReste, 0),
  });
  total.font = { bold: true };

  const blob = new Blob([await classeur.xlsx.writeBuffer()], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = `clients_${new Date().toISOString().slice(0, 10)}.xlsx`;
  lien.click();
  URL.revokeObjectURL(url);
}

export function ClientsView({ clients, isAdmin }: { clients: ClientRow[]; isAdmin: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [, startTransition] = useTransition();

  const [query, setQuery] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ClientRow | null>(null);
  const [deleting, setDeleting] = useState<ClientRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [versementsDe, setVersementsDe] = useState<ClientRow | null>(null);
  const [exportEnCours, setExportEnCours] = useState(false);

  const exporter = async () => {
    setExportEnCours(true);
    try {
      await exporterExcel(filtered);
    } catch {
      toast({ title: "Export impossible", description: "Le fichier Excel n'a pas pu être généré", variant: "error" });
    } finally {
      setExportEnCours(false);
    }
  };

  const filtered = useMemo(() => {
    const q = normalize(query);
    if (!q) return clients;
    const qDigits = q.replace(/\s+/g, "");
    return clients.filter(
      (c) =>
        normalize(c.nom).includes(q) ||
        (c.telephone && normalize(c.telephone).replace(/\s+/g, "").includes(qDigits)) ||
        (c.localisation && normalize(c.localisation).includes(q))
    );
  }, [clients, query]);

  const refresh = () => startTransition(() => router.refresh());

  // La création se fait sur sa page (/app/clients/nouveau) ; le dialogue sert à la modification
  const openEdit = (c: ClientRow) => {
    setEditing(c);
    setFormOpen(true);
  };
  const openDelete = (c: ClientRow) => {
    setDeleteError(null);
    setDeleting(c);
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeletePending(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/clients/${deleting.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = data.error || `Erreur ${res.status}`;
        setDeleteError(message);
        toast({ title: "Suppression impossible", description: message, variant: "error" });
        return;
      }
      toast({ title: "Client supprimé", description: deleting.nom, variant: "success" });
      setDeleting(null);
      refresh();
    } catch {
      const message = "Impossible de joindre le serveur";
      setDeleteError(message);
      toast({ title: "Erreur", description: message, variant: "error" });
    } finally {
      setDeletePending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Clients</h1>
          <p className="text-sm text-muted-foreground">
            {query ? `${filtered.length} / ${clients.length} client(s)` : `${clients.length} client(s)`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={exporter} disabled={exportEnCours || filtered.length === 0}>
            {exportEnCours ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />}
            Exporter Excel
          </Button>
          <Button asChild>
            <Link href="/app/clients/nouveau">
              <Plus /> Nouveau client
            </Link>
          </Button>
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher (nom, téléphone, localisation)…"
          aria-label="Rechercher un client"
          className="pl-9 pr-9"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Effacer la recherche"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Client</TableHead>
                <TableHead>Téléphone</TableHead>
                <TableHead>Localisation</TableHead>
                <TableHead className="text-center">Commandes</TableHead>
                <TableHead className="text-right">Total facturé</TableHead>
                <TableHead className="text-right">Versé</TableHead>
                <TableHead className="text-right">Reste</TableHead>
                <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
                    {query ? `Aucun client ne correspond à « ${query} ».` : "Aucun client pour le moment."}
                  </TableCell>
                </TableRow>
              )}
              {filtered.map((c) => (
                <TableRow
                  key={c.id}
                  className="cursor-pointer"
                  onClick={() => router.push(`/app/clients/${c.id}`)}
                >
                  <TableCell>
                    <div>
                      <Link
                        href={`/app/clients/${c.id}`}
                        className="font-medium hover:text-primary hover:underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {c.nom}
                      </Link>
                      {c.personnel && <p className="text-xs text-muted-foreground">{c.personnel}</p>}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">{c.telephone || "—"}</TableCell>
                  <TableCell className="text-xs">{c.localisation || "—"}</TableCell>
                  <TableCell className="text-center">
                    <Badge variant="neutral">{c.nbCommandes}</Badge>
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs">{formatDA(c.totalPrix, 0)}</TableCell>
                  <TableCell className="text-right font-mono text-xs text-green-600">{formatDA(c.totalVerse, 0)}</TableCell>
                  <TableCell className="text-right font-mono text-xs">
                    <span className={c.totalReste > 0 ? "text-destructive font-semibold" : "text-muted-foreground"}>
                      {formatDA(c.totalReste, 0)}
                    </span>
                  </TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Actions pour ${c.nom}`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => openEdit(c)}>
                          <Pencil className="h-4 w-4" /> Modifier
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setVersementsDe(c)}>
                          <Receipt className="h-4 w-4" /> Versements et reçus
                        </DropdownMenuItem>
                        {isAdmin && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onSelect={() => openDelete(c)}
                              className="text-destructive focus:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" /> Supprimer
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <VersementsClientDialog client={versementsDe} onClose={() => setVersementsDe(null)} />

      <ClientFormDialog
        open={formOpen}
        client={editing}
        onOpenChange={setFormOpen}
        onSaved={(message) => {
          setFormOpen(false);
          toast({ title: "Client mis à jour", description: message, variant: "success" });
          refresh();
        }}
      />

      {isAdmin && (
        <Dialog open={deleting !== null} onOpenChange={(o) => !o && !deletePending && setDeleting(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Supprimer le client ?</DialogTitle>
              <DialogDescription>
                « {deleting?.nom} » et ses interactions seront définitivement supprimés. Cette action est irréversible.
              </DialogDescription>
            </DialogHeader>
            {deleteError && (
              <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
                {deleteError}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setDeleting(null)} disabled={deletePending}>
                {deleteError ? "Fermer" : "Annuler"}
              </Button>
              {!deleteError && (
                <Button variant="destructive" onClick={confirmDelete} disabled={deletePending}>
                  {deletePending && <Loader2 className="animate-spin" />}
                  Supprimer
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
