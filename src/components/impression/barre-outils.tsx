"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Barre des pages d'impression (masquée sur papier) : Retour et Imprimer. */
export function BarreImpression() {
  const router = useRouter();

  // Ouvert dans un nouvel onglet (lien target="_blank") : pas d'historique, on ferme l'onglet
  // (si le navigateur refuse, retour à la liste des commandes)
  function retour() {
    if (window.history.length > 1) {
      router.back();
      return;
    }
    window.close();
    setTimeout(() => router.push("/app/commandes"), 300);
  }

  return (
    <div className="sticky top-0 z-10 border-b bg-white/95 backdrop-blur print:hidden">
      <div className="mx-auto flex max-w-[210mm] items-center justify-between gap-2 px-4 py-2">
        <Button variant="outline" size="sm" onClick={retour}>
          <ArrowLeft />
          Retour
        </Button>
        <p className="hidden text-xs text-muted-foreground sm:block">Aperçu avant impression — format A4</p>
        <Button size="sm" onClick={() => window.print()}>
          <Printer />
          Imprimer
        </Button>
      </div>
    </div>
  );
}
