"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  CommandeForm,
  formDepuisCommande,
  type CommandeFormValues,
} from "@/components/commandes/commande-form";

export default function ModifierCommandePage() {
  const { id } = useParams<{ id: string }>();
  const [commande, setCommande] = useState<{ id: number; numero: string; initial: CommandeFormValues } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const res = await fetch(`/api/commandes/${id}`);
      const cmd = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErreur(cmd.error || "Commande introuvable");
        return;
      }
      setCommande({ id: cmd.id, numero: cmd.numero_commande, initial: formDepuisCommande(cmd) });
    })();
  }, [id]);

  if (erreur) {
    return (
      <div className="space-y-4">
        <p className="text-destructive">{erreur}</p>
        <Button variant="outline" asChild>
          <Link href="/app/commandes">Retour aux commandes</Link>
        </Button>
      </div>
    );
  }

  if (!commande) {
    return <p className="py-8 text-center text-muted-foreground">Chargement…</p>;
  }

  return <CommandeForm commande={commande} />;
}
