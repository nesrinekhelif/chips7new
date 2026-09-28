import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";

// Liste des devis (lecture seule). Un devis naît dans sa commande : /api/commandes/[id]/devis.

export const GET = route(async () => {
  const devis = await db.devis.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: {
      client: { select: { nom: true } },
      commande: { select: { numeroCommande: true, client: { select: { nom: true } } } },
    },
  });

  return NextResponse.json(
    devis.map((d) => ({
      id: d.id,
      numeroDevis: d.numeroDevis,
      version: d.version,
      statut: d.statut,
      montant: Number(d.montant),
      montantHt: Number(d.montantHt),
      montantTtc: Number(d.montantTtc),
      commandeId: d.commandeId,
      numeroCommande: d.commande?.numeroCommande ?? null,
      clientNom: d.commande?.client?.nom ?? d.client?.nom ?? null,
      dateCreation: d.createdAt,
      dateValidationGerant: d.dateValidationGerant,
      dateEnvoi: d.dateReceptionClient,
      dateValidationClient: d.dateValidationClient,
      estimationPreliminaire: d.estimationPreliminaire,
    }))
  );
});
