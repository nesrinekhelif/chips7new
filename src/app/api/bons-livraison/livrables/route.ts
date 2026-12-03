import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { commandesLivrables } from "@/lib/bons-livraison-serveur";

// Commandes qu'on peut mettre sur un nouveau bon : confirmées, pas encore parties, sans BL actif.

export const GET = route(async () => NextResponse.json(await commandesLivrables()));
