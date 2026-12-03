import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { db } from "@/lib/db";
import { soldeClient, listeVersements, commandesOuvertes } from "@/lib/finances";
import { STATUTS } from "@/lib/workflow";

export const GET = route<{ id: string }>(async ({ id }) => {
  const [solde, versements, ouvertes, avantConfirmation] = await Promise.all([
    soldeClient(id),
    listeVersements(id, true),
    commandesOuvertes(id),
    // Pas encore confirmées (non dues) : un versement peut leur être affecté comme acompte
    db.commande.findMany({
      where: { clientId: id, statut: { in: [STATUTS.RECUE, STATUTS.DEVIS_ENVOYE] } },
      orderBy: [{ dateCommande: "asc" }, { id: "asc" }],
      select: { id: true, numeroCommande: true, nomFichier: true, dateCommande: true, statut: true, prixChip7: true, verse: true },
    }),
  ]);

  return NextResponse.json({
    solde,
    versements,
    commandesOuvertes: ouvertes,
    commandesAcompte: avantConfirmation.map((c) => ({
      id: c.id,
      numeroCommande: c.numeroCommande,
      nomFichier: c.nomFichier,
      dateCommande: c.dateCommande,
      statut: c.statut,
      prix: Number(c.prixChip7 ?? 0),
      verse: Number(c.verse ?? 0),
    })),
  });
});
