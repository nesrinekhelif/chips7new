import { NextResponse } from "next/server";
import { ErreurApi, route } from "@/lib/api";
import { lireMois } from "@/lib/indicateurs";
import { indicateursDuMois, moisCourant } from "@/lib/indicateurs-serveur";

export const dynamic = "force-dynamic";

// GET /api/indicateurs?mois=AAAA-MM (défaut : mois courant, heure d'Algérie) — tout utilisateur connecté
export const GET = route(async ({ req }) => {
  const param = req.nextUrl.searchParams.get("mois");
  const mois = param ? lireMois(param) : moisCourant();
  if (!mois) throw new ErreurApi(400, "Mois invalide (format AAAA-MM)");
  return NextResponse.json(await indicateursDuMois(mois));
});
