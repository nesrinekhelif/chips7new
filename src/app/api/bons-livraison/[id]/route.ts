import { NextResponse } from "next/server";
import { jsonErreur, route } from "@/lib/api";
import { chargerBon } from "@/lib/bons-livraison-serveur";

export const GET = route<{ id: string }>(async ({ id }) => {
  const bon = await chargerBon(id);
  return bon ? NextResponse.json(bon) : jsonErreur(404, "Bon de livraison introuvable");
});
