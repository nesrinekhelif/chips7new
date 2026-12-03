"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatDA } from "@/lib/utils";
import { STATUTS } from "@/lib/workflow";

// Facture groupée : plusieurs commandes soldées d'un même client sur une seule facture (POST /api/factures).
// Partagé par la liste des commandes et l'onglet « Commandes » de la fiche client.

const STATUTS_FACTURABLES: string[] = [STATUTS.BL_EMIS, STATUTS.EXPEDIEE, STATUTS.LIVREE, STATUTS.CLOTUREE];

export interface CommandeFacturable {
  id: number;
  numeroCommande: string;
  clientId: number | null;
  statut: string;
  prix: number;
  reste: number;
  /** Une facture active existe déjà pour la commande. */
  factureActive: boolean;
}

/** Soldée, sans facture active, bon de livraison émis : la commande peut entrer dans une facture. */
export const peutFacturer = (c: Pick<CommandeFacturable, "statut" | "prix" | "reste" | "factureActive">) =>
  !c.factureActive && c.prix > 0 && c.reste <= 0.004 && STATUTS_FACTURABLES.includes(c.statut);

/** Bouton « Facturer la sélection » (à partir de deux commandes) et fenêtre de confirmation. */
export function BoutonFacturerSelection({
  selection,
  onDone,
}: {
  selection: CommandeFacturable[];
  onDone: () => void;
}) {
  const { toast } = useToast();
  const [ouvert, setOuvert] = useState(false);
  const [envoi, setEnvoi] = useState(false);

  if (selection.length < 2) return null;

  const clients = new Set(selection.map((c) => c.clientId));
  const memeClient = clients.size === 1 && !clients.has(null);
  const total = selection.reduce((s, c) => s + c.prix, 0);

  async function emettre() {
    setEnvoi(true);
    const res = await fetch("/api/factures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commandeIds: selection.map((c) => c.id) }),
    });
    const data = await res.json().catch(() => ({}));
    setEnvoi(false);
    if (!res.ok) {
      toast({ title: "Facture refusée", description: data.error, variant: "error" });
      return;
    }
    toast({ title: `Facture ${data.numero} émise`, description: `${selection.length} commandes regroupées`, variant: "success" });
    setOuvert(false);
    onDone();
  }

  return (
    <>
      <Button size="sm" onClick={() => setOuvert(true)}>
        <Receipt className="h-4 w-4" />
        Facturer la sélection ({selection.length})
      </Button>
      {ouvert && (
        <Dialog open onOpenChange={(o) => !o && setOuvert(false)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Une facture pour {selection.length} commandes</DialogTitle>
              <DialogDescription>
                Un seul numéro de facture pour toutes les commandes. L'annulation de la facture vaut pour l'ensemble.
              </DialogDescription>
            </DialogHeader>
            <ul className="divide-y rounded-md border text-sm">
              {selection.map((c) => (
                <li key={c.id} className="flex items-center justify-between px-3 py-2">
                  <span className="font-mono text-xs">{c.numeroCommande}</span>
                  <span className="font-mono text-xs">{formatDA(c.prix, 0)}</span>
                </li>
              ))}
              <li className="flex items-center justify-between bg-muted/50 px-3 py-2 font-semibold">
                <span>Total</span>
                <span className="font-mono text-xs">{formatDA(total, 0)}</span>
              </li>
            </ul>
            {!memeClient && (
              <p className="text-xs text-destructive">Les commandes doivent appartenir au même client.</p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setOuvert(false)}>
                Annuler
              </Button>
              <Button onClick={emettre} disabled={envoi || !memeClient}>
                {envoi && <Loader2 className="animate-spin" />}
                Émettre la facture
              </Button>
            </DialogFooter>
            <p className="text-center text-xs text-muted-foreground">
              Retrouvez-la ensuite dans{" "}
              <Link href="/app/factures" className="text-primary hover:underline">Factures</Link>.
            </p>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
