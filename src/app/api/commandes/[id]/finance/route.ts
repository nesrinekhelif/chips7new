import { NextResponse } from "next/server";
import { ErreurApi, route } from "@/lib/api";
import { financeDeLaCommande } from "@/lib/factures-serveur";

// Suivi financier d'une commande (§11c) : statut financier, acompte, rapprochement, factures,
// versements affectés avec numéro de reçu. Lecture seule : factures émises par les actions de la procédure.

export const GET = route<{ id: string }>(async ({ id }) => {
  const finance = await financeDeLaCommande(id);
  if (!finance) throw new ErreurApi(404, "Commande introuvable");
  return NextResponse.json(finance);
});
