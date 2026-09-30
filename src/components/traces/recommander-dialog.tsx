"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Repeat } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { CANAUX_RECOMMANDE, ROLES_RECOMMANDE } from "@/lib/traces";

/** L'utilisateur connecté peut recommander (administration, gérant ; un administrateur passe toujours). */
export function usePeutRecommander(): boolean {
  const { data: session } = useSession();
  const user = (session?.user ?? {}) as { role?: string; roles?: string[] };
  return (
    user.role === "admin" ||
    (Array.isArray(user.roles) && user.roles.some((r) => (ROLES_RECOMMANDE as readonly string[]).includes(r)))
  );
}

/**
 * Confirmation d'une recommande rapide (11b) : crée la nouvelle commande « Reçue » avec le tracé archivé,
 * puis ouvre sa fiche. `commande` nul : fenêtre fermée.
 */
export function RecommanderDialog({
  commande,
  onClose,
}: {
  commande: { id: number; numero: string; designation?: string | null } | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [canal, setCanal] = useState("");
  const [enCours, setEnCours] = useState(false);

  // Canal remis à zéro à chaque ouverture (l'objet `commande` peut être recréé à chaque rendu du parent)
  const ouverte = commande?.id ?? null;
  useEffect(() => {
    if (ouverte !== null) setCanal("");
  }, [ouverte]);

  async function confirmer() {
    if (!commande) return;
    setEnCours(true);
    const res = await fetch(`/api/commandes/${commande.id}/recommander`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ canalReception: canal || null }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setEnCours(false);
    if (res?.ok && data.id) {
      toast({ title: "Recommande créée", description: `Commande ${data.numeroCommande}`, variant: "success" });
      onClose();
      router.push(`/app/commandes/${data.id}`);
    } else {
      toast({ title: "Recommande impossible", description: data.error || "Erreur réseau", variant: "error" });
    }
  }

  return (
    <Dialog open={!!commande} onOpenChange={(o) => !o && !enCours && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Repeat className="h-5 w-5" />
            Recommander {commande?.numero}
          </DialogTitle>
          <DialogDescription>
            Une nouvelle commande « Reçue » est créée pour le même client, avec les mêmes caractéristiques
            {commande?.designation ? ` (${commande.designation})` : ""} et une copie des tracés archivés
            (cas A — tracé fourni). Le devis est à refaire.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 py-2">
          <Label htmlFor="canal-recommande">Canal de réception (facultatif)</Label>
          <select
            id="canal-recommande"
            value={canal}
            onChange={(e) => setCanal(e.target.value)}
            className="flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm"
          >
            <option value="">— Non précisé —</option>
            {CANAUX_RECOMMANDE.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={enCours}>
            Annuler
          </Button>
          <Button onClick={confirmer} disabled={enCours}>
            <Repeat className="h-4 w-4" />
            {enCours ? "Création…" : "Créer la recommande"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
