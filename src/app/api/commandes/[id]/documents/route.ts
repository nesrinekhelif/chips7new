import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { documentsDeLaCommande } from "@/lib/documents-serveur";

// Documents figés (OP, BL — toutes versions) et tentatives de livraison, récents d'abord.
// Lecture seule : ils sont émis par les actions de la procédure (route actions).

export const GET = route<{ id: string }>(async ({ id }) => {
  const existe = await db.commande.findUnique({ where: { id }, select: { id: true } });
  if (!existe) return NextResponse.json({ error: "Commande introuvable" }, { status: 404 });
  return NextResponse.json(await documentsDeLaCommande(id));
});
