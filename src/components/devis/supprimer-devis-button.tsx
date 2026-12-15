"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";

/**
 * Suppression d'un devis au stade devis : tout le dossier part (versions, fichiers, commande non confirmée).
 * Visible pour l'administrateur et le gérant ; le serveur refait les contrôles.
 */
export function SupprimerDevisButton({
  commandeId,
  numero,
  onDeleted,
  avecTexte = false,
}: {
  commandeId: number;
  numero: string;
  onDeleted: () => void;
  avecTexte?: boolean;
}) {
  const { data: session } = useSession();
  const { toast } = useToast();
  const [ouvert, setOuvert] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const user = (session?.user ?? {}) as { role?: string; roles?: string[] };
  if (user.role !== "admin" && !user.roles?.includes("gerant")) return null;

  async function supprimer() {
    setEnCours(true);
    const res = await fetch(`/api/commandes/${commandeId}/devis`, { method: "DELETE" }).catch(() => null);
    setEnCours(false);
    if (res?.ok) {
      setOuvert(false);
      toast({ title: `Devis ${numero} supprimé`, variant: "success" });
      onDeleted();
    } else {
      const result = await res?.json().catch(() => null);
      setErreur(result?.error || "Suppression impossible. Réessayez.");
    }
  }

  return (
    <>
      <Button
        variant={avecTexte ? "outline" : "ghost"}
        size={avecTexte ? "sm" : "icon"}
        className={avecTexte ? "text-destructive" : "h-8 w-8 text-destructive"}
        aria-label={`Supprimer le devis ${numero}`}
        title="Supprimer le devis"
        onClick={() => {
          setErreur(null);
          setOuvert(true);
        }}
      >
        <Trash2 className="h-3.5 w-3.5" />
        {avecTexte && "Supprimer"}
      </Button>
      <Dialog open={ouvert} onOpenChange={(o) => !o && !enCours && setOuvert(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Supprimer le devis ?</DialogTitle>
            <DialogDescription>
              Le devis {numero}, toutes ses versions et ses fichiers seront définitivement supprimés. Cette action est
              irréversible.
            </DialogDescription>
          </DialogHeader>
          {erreur && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
              {erreur}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOuvert(false)} disabled={enCours}>
              {erreur ? "Fermer" : "Annuler"}
            </Button>
            {!erreur && (
              <Button variant="destructive" onClick={() => void supprimer()} disabled={enCours}>
                {enCours && <Loader2 className="animate-spin" />}
                Supprimer
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
