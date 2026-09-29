"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { cn, formatDA, formatDate } from "@/lib/utils";
import type { SoldeClient, VersementRow } from "@/types";

// GET /api/clients/[id]/finances → { solde, versements, commandesOuvertes }
// Lot 5 : chaque versement / remboursement enregistré porte un numéro de reçu (REC 00031/26).

const TYPE_LABELS: Record<string, string> = {
  versement: "Versement",
  avoir: "Avoir",
  remboursement: "Remboursement",
};

/** Versements d'un client (lecture seule), avec numéro de reçu. */
export function VersementsClientDialog({
  client,
  onClose,
}: {
  client: { id: number; nom: string } | null;
  onClose: () => void;
}) {
  const [versements, setVersements] = useState<VersementRow[] | null>(null);
  const [solde, setSolde] = useState<SoldeClient | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    if (!client) return;
    let annule = false;
    setVersements(null);
    setSolde(null);
    setErreur(null);
    fetch(`/api/clients/${client.id}/finances`)
      .then(async (res) => {
        const d = await res.json().catch(() => ({}));
        if (annule) return;
        if (!res.ok) {
          setErreur(d.error || "Impossible de charger les versements");
          return;
        }
        setVersements(Array.isArray(d.versements) ? d.versements : []);
        setSolde(d.solde ?? null);
      })
      .catch(() => !annule && setErreur("Serveur injoignable"));
    return () => {
      annule = true;
    };
  }, [client]);

  return (
    <Dialog open={client !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Versements — {client?.nom}</DialogTitle>
          <DialogDescription>
            Encaissements, avoirs et remboursements du client, du plus récent au plus ancien.
          </DialogDescription>
        </DialogHeader>

        {solde && (
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <Montant label="Dû (commandes)" valeur={solde.totalFacture} />
            <Montant label="Versé" valeur={solde.totalVerse} className="text-green-600" />
            <Montant label="Avoirs" valeur={solde.totalAvoirs} className="text-amber-600" />
            <Montant
              label={solde.balance < 0 ? "Crédit client" : "Balance"}
              valeur={Math.abs(solde.balance)}
              className={solde.balance > 0 ? "text-destructive" : solde.balance < 0 ? "text-blue-600" : "text-muted-foreground"}
            />
          </div>
        )}

        {erreur ? (
          <p className="text-sm text-destructive">{erreur}</p>
        ) : versements === null ? (
          <p className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Chargement…
          </p>
        ) : versements.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Aucun versement enregistré.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>N° reçu</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Mode</TableHead>
                <TableHead className="text-right">Montant</TableHead>
                <TableHead className="text-right">Affecté</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {versements.map((v) => (
                <TableRow key={v.id} className={cn(v.annule && "text-muted-foreground")}>
                  <TableCell className="whitespace-nowrap font-mono text-xs">
                    <span className={cn(v.annule && "line-through")}>{v.numeroRecu || "—"}</span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{formatDate(v.dateVersement)}</TableCell>
                  <TableCell className="text-xs">
                    <div className="flex flex-wrap items-center gap-1">
                      {TYPE_LABELS[v.type] ?? v.type}
                      {v.annule && <Badge variant="danger">Annulé</Badge>}
                    </div>
                    {v.annule && v.annuleMotif && <p className="text-[11px]">Motif : {v.annuleMotif}</p>}
                  </TableCell>
                  <TableCell className="text-xs">
                    {v.mode || "—"}
                    {v.reference && <p className="text-[11px] text-muted-foreground">{v.reference}</p>}
                  </TableCell>
                  <TableCell className={cn("whitespace-nowrap text-right font-mono text-xs", v.annule && "line-through")}>
                    {formatDA(v.montant)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-mono text-xs">{formatDA(v.affecte)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Montant({ label, valeur, className }: { label: string; valeur: number; className?: string }) {
  return (
    <div className="rounded-md border p-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("font-mono text-sm font-semibold", className)}>{formatDA(valeur, 0)}</p>
    </div>
  );
}
