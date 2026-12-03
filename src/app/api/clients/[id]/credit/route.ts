import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { positionCredit } from "@/lib/credit-serveur";

// Position de crédit du client (encours HT, plafond, ancienneté, délai) : jauge de la fiche client
// et alerte du formulaire de devis.
export const GET = route<{ id: string }>(async ({ id }) => {
  const client = await db.client.findUnique({ where: { id }, select: { id: true } });
  if (!client) return NextResponse.json({ error: "Client introuvable" }, { status: 404 });
  return NextResponse.json(await positionCredit(id));
});
