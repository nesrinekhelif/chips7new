import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Bouton « Imprimer » : ouvre la page d'impression (/app/imprimer/…) dans un nouvel onglet. */
export function LienImpression({
  href,
  children = "Imprimer",
  className,
  titre,
}: {
  href: string;
  children?: React.ReactNode;
  className?: string;
  /** Infobulle (ex. « Imprimer le reçu REC 00031/26 »). */
  titre?: string;
}) {
  return (
    <Button asChild variant="outline" size="sm" className={cn("h-8", className)}>
      <a href={href} target="_blank" rel="noopener noreferrer" title={titre}>
        <Printer className="h-3.5 w-3.5" />
        {children}
      </a>
    </Button>
  );
}

/** Chemins des pages d'impression. */
export const cheminImpression = {
  reception: (commandeId: number | string) => `/app/imprimer/reception/${commandeId}`,
  devis: (devisId: number) => `/app/imprimer/devis/${devisId}`,
  document: (documentId: number) => `/app/imprimer/document/${documentId}`,
  finProduction: (commandeId: number | string) => `/app/imprimer/fin-production/${commandeId}`,
  facture: (factureId: number) => `/app/imprimer/facture/${factureId}`,
  recu: (versementId: number) => `/app/imprimer/recu/${versementId}`,
  bonLivraison: (bonId: number) => `/app/imprimer/bon-livraison/${bonId}`,
};
