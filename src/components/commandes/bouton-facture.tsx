"use client";

import { useCallback, useEffect, useState } from "react";
import { Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActionDialog, type ActionProposee } from "./action-dialog";
import { LienImpression, cheminImpression } from "@/components/impression/lien-impression";

/**
 * Bouton « Facture » de l'en-tête de la fiche commande : propose l'action de procédure `emettre_facture`
 * quand la commande est soldée et sans facture active ; avec une facture active, lien vers sa page
 * d'impression (« Enregistrer au format PDF » dans la fenêtre d'impression du navigateur).
 */
export function BoutonFacture({
  commandeId,
  refresh = 0,
  onChange,
}: {
  commandeId: number | string;
  /** Incrémenté par la page après une action ou un paiement : l'action est réévaluée. */
  refresh?: number;
  onChange: () => void;
}) {
  const [action, setAction] = useState<ActionProposee | null>(null);
  const [ouverte, setOuverte] = useState<ActionProposee | null>(null);
  const [facture, setFacture] = useState<{ id: number; numero: string } | null>(null);

  const charger = useCallback(async () => {
    const [res, resFin] = await Promise.all([
      fetch(`/api/commandes/${commandeId}/actions`).catch(() => null),
      fetch(`/api/commandes/${commandeId}/finance`).catch(() => null),
    ]);
    const data = res?.ok ? await res.json().catch(() => null) : null;
    setAction((data?.actions as ActionProposee[] | undefined)?.find((a) => a.id === "emettre_facture") ?? null);
    const fin = resFin?.ok ? await resFin.json().catch(() => null) : null;
    setFacture(fin?.facture ? { id: fin.facture.id, numero: fin.facture.numero } : null);
  }, [commandeId]);

  useEffect(() => {
    charger();
  }, [charger, refresh]);

  if (facture) {
    return (
      <LienImpression href={cheminImpression.facture(facture.id)} titre={`Imprimer ou enregistrer ${facture.numero} en PDF`} className="h-9">
        {facture.numero} · PDF
      </LienImpression>
    );
  }
  if (!action) return null;
  return (
    <>
      <Button
        size="sm"
        disabled={!action.autorise || action.conditions.some((c) => !c.ok)}
        onClick={() => setOuverte(action)}
        title={!action.autorise ? "Votre rôle ne permet pas cette action" : undefined}
      >
        <Receipt className="h-4 w-4" />
        Émettre la facture
      </Button>
      <ActionDialog
        commandeId={commandeId}
        action={ouverte}
        onClose={() => setOuverte(null)}
        onDone={() => {
          setOuverte(null);
          onChange();
        }}
      />
    </>
  );
}
