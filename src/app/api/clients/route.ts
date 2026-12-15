import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ErreurApi, lireCorps, route } from "@/lib/api";
import { peutDeroger } from "@/lib/credit";
import { clientSchema } from "@/lib/validations/client";
import { slugClient } from "@/lib/fichiers";

export const GET = route(async () => {
  const clients = await db.client.findMany({
    orderBy: { nom: "asc" },
  });
  return NextResponse.json(clients);
});

export const POST = route(async ({ req, droits }) => {
  const data = await lireCorps(req, clientSchema);

  // Plafond de créance et délai de paiement : réservés au gérant ou à l'administrateur
  if ((data.plafondCreance != null || data.delaiPaiementJours != null) && !peutDeroger(droits.roles, droits.estAdmin)) {
    throw new ErreurApi(403, "Plafond de créance et délai de paiement : réservés au gérant ou à l'administrateur");
  }

  // Slug figé : le dossier MinIO du client ne changera pas s'il est renommé plus tard
  const client = await db.client.create({ data: { ...data, slugStockage: slugClient(data.nom) } });
  return NextResponse.json({ id: client.id, message: "Client créé" }, { status: 201 });
}, { roles: ["administration", "gerant", "finance"] });
