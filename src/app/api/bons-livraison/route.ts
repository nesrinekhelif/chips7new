import { NextResponse } from "next/server";
import { lireCorps, route } from "@/lib/api";
import { creerBon, listerBons } from "@/lib/bons-livraison-serveur";
import { bonLivraisonSchema } from "@/lib/validations/bon-livraison";

// Bons de livraison groupés (lib/bons-livraison) : liste et création.

export const GET = route(async () => NextResponse.json(await listerBons()));

export const POST = route(
  async ({ req, droits }) => {
    const saisie = await lireCorps(req, bonLivraisonSchema);
    const bon = await creerBon(saisie, { maintenant: new Date(), par: droits.nom });
    return NextResponse.json(bon, { status: 201 });
  },
  { roles: ["administration", "gerant"] }
);
