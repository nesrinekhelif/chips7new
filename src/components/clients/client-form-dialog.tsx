"use client";

import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { ClientForm } from "./client-form";
import type { ClientRow } from "./clients-view";

/** Formulaire client en dialogue : modification, ou création rapide sans quitter la page (nouvelle commande). */
export function ClientFormDialog({
  open,
  client,
  nomInitial,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  /** null = création */
  client: ClientRow | null;
  /** Création : nom pré-rempli (ex. la recherche qui n'a rien trouvé). */
  nomInitial?: string;
  onOpenChange: (open: boolean) => void;
  /** `id` : identifiant du client créé ou modifié. */
  onSaved: (message: string, id: number) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{client ? "Modifier le client" : "Nouveau client"}</DialogTitle>
          <DialogDescription>{client ? client.nom : "Les champs marqués * sont obligatoires."}</DialogDescription>
        </DialogHeader>

        {/* Le contenu est démonté à la fermeture : chaque ouverture repart des valeurs du client */}
        <ClientForm
          key={client?.id ?? `nouveau-${nomInitial ?? ""}`}
          client={client}
          nomInitial={nomInitial}
          onSaved={onSaved}
          actions={(envoi) => (
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={envoi}>
                Annuler
              </Button>
              <Button type="submit" disabled={envoi}>
                {envoi && <Loader2 className="animate-spin" />}
                {client ? "Enregistrer" : "Créer le client"}
              </Button>
            </DialogFooter>
          )}
        />
      </DialogContent>
    </Dialog>
  );
}
