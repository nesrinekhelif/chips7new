import { NextResponse } from "next/server";
import { lireCorps, route } from "@/lib/api";
import { agirSurBon, chargerBon } from "@/lib/bons-livraison-serveur";
import { actionBonSchema } from "@/lib/validations/bon-livraison";

// Suivi d'un bon, appliqué à toutes ses commandes : remis au livreur, livré, annulé.

export const POST = route<{ id: string }>(
  async ({ req, id, droits }) => {
    const { action, ...saisie } = await lireCorps(req, actionBonSchema);
    await agirSurBon(id, action, saisie, { maintenant: new Date(), par: droits.nom });
    return NextResponse.json(await chargerBon(id));
  },
  { roles: ["administration", "gerant"] }
);
