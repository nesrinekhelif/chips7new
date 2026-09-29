"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, MoreHorizontal, Pencil, Plus, Receipt, Search, Trash2, X } from "lucide-react";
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
  nbCommandes: number;
  totalPrix: number;
  totalVerse: number;
  totalReste: number;
};

// Insensible à la casse et aux accents ; ignore les espaces pour les téléphones
function normalize(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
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
        <Button asChild>
          <Link href="/app/clients/nouveau">
            <Plus /> Nouveau client
          </Link>
        </Button>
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
                <TableRow key={c.id}>
                  <TableCell>
                    <div>
                      <p className="font-medium">{c.nom}</p>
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
                  <TableCell>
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
