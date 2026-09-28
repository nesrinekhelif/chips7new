import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { versDevisDTO } from "@/lib/devis-serveur";

// Lecture d'un devis (avec lignes et commande). Il se modifie depuis sa commande : /api/commandes/[id]/devis.

export const GET = route<{ id: string }>(async ({ id }) => {
  const devis = await db.devis.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, nom: true } },
      lignes: { orderBy: { id: "asc" } },
      commande: {
        select: { id: true, numeroCommande: true, statut: true, nomFichier: true, avecFacture: true, codeFichier: true },
      },
    },
  });

  if (!devis) return NextResponse.json({ error: "Devis introuvable" }, { status: 404 });

  const { client, commande, ...reste } = devis;
  return NextResponse.json({ ...versDevisDTO(reste), client, commande });
});
