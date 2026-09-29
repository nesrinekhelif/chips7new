import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { chargerDossiers } from "@/lib/dossier";
import { fileDeTravail, nombrePretes } from "@/lib/file-travail";

// « Ma file » : actions de la procédure que l'utilisateur connecté peut faire, commande par commande.
// GET /api/file → { elements, total, pretes } ; GET /api/file?compte=1 → { total } (commandes prêtes, badge du menu).

export const GET = route(async ({ req, droits }) => {
  const charges = await chargerDossiers();
  const elements = fileDeTravail(
    charges.map(({ commande, dossier }) => ({
      commande: {
        id: commande.id,
        numeroCommande: commande.numeroCommande,
        clientNom: commande.client?.nom ?? null,
        statut: commande.statut,
        dateCommande: commande.dateCommande,
      },
      dossier,
    })),
    droits.roles,
    droits.estAdmin
  );
  const pretes = nombrePretes(elements);

  if (req.nextUrl.searchParams.get("compte") === "1") return NextResponse.json({ total: pretes });
  return NextResponse.json({ elements, total: elements.length, pretes });
});
