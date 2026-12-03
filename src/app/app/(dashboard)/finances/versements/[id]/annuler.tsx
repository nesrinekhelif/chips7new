"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Loader2, XCircle } from "lucide-react";
import { useToast } from "@/components/ui/toast";

/** Annulation d'un encaissement (motif obligatoire) — POST /api/clients/[id]/versements { action: "annuler" }. */
export function AnnulerVersement({ versementId, clientId, libelle }: { versementId: number; clientId: number; libelle: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [ouvert, setOuvert] = useState(false);
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);

  const confirmer = async () => {
    setEnvoi(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/versements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "annuler", versementId, motif }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: "Annulation refusée", description: d.error, variant: "error" });
        return;
      }
      toast({ title: `${libelle} annulé`, variant: "success" });
      setOuvert(false);
      router.refresh();
    } catch {
      toast({ title: "Serveur injoignable", variant: "error" });
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <>
      <Button variant="destructive" size="sm" className="h-8" onClick={() => setOuvert(true)}>
        <XCircle className="h-3.5 w-3.5" />
        Annuler
      </Button>
      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Annuler {libelle}</DialogTitle>
            <DialogDescription>
              Le montant n&apos;est plus compté et les commandes affectées retrouvent leur reste à payer. Le numéro de
              reçu reste attribué (suite sans trou).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <Label>Motif (obligatoire)</Label>
            <Textarea rows={3} value={motif} onChange={(e) => setMotif(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOuvert(false)}>
              Retour
            </Button>
            <Button variant="destructive" onClick={confirmer} disabled={envoi || !motif.trim()}>
              {envoi && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirmer l&apos;annulation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
