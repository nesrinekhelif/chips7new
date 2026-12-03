"use client";

import { CommandeForm } from "@/components/commandes/commande-form";

/** Un dossier naît comme devis (n° 01545/26 dès la création) ; il devient commande à l'acceptation du client. */
export default function NouveauDevisPage() {
  return <CommandeForm />;
}
