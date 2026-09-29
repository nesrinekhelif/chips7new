import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { bilanArchive, piecesArchive } from "@/lib/archive";
import { DEVIS } from "@/lib/devis";
import { chargerDossier } from "@/lib/dossier";
import { etapeCourante } from "@/lib/workflow";

// Dossier d'archive (procédure 11a) : les 8 pièces, présentes / requises selon l'étape atteinte.
// GET /api/commandes/[id]/archive → { pieces, completes, requises }

export const GET = route<{ id: string }>(async ({ id }) => {
  const charge = await chargerDossier(id);
  if (!charge) return NextResponse.json({ error: "Commande introuvable" }, { status: 404 });
  const { commande, dossier } = charge;

  const [fichiers, devisAccepte, op] = await Promise.all([
    db.commandeFichier.findMany({
      where: { commandeId: id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, type: true, nomOriginal: true },
    }),
    db.devis.findFirst({
      where: { commandeId: id, statut: DEVIS.ACCEPTE },
      orderBy: { version: "desc" },
      select: { id: true, numeroDevis: true, validePar: true },
    }),
    db.documentCommande.findFirst({
      where: { commandeId: id, type: "OP", annuleLe: null },
      orderBy: { version: "desc" },
      select: { id: true, numero: true },
    }),
  ]);

  const pieces = piecesArchive({
    commandeId: id,
    etape: etapeCourante(dossier),
    origine: commande.origine,
    modeReception: commande.modeReception,
    preuveConfirmation: commande.preuveConfirmation,
    preuveLivraison: commande.preuveLivraison,
    dateFinProduction: commande.dateFinProduction,
    controleQualiteLe: commande.controleQualiteLe,
    controleQualitePar: commande.controleQualitePar,
    fichiers: fichiers.map((f) => ({ id: f.id, type: f.type, nom: f.nomOriginal })),
    devisAccepte: devisAccepte
      ? { id: devisAccepte.id, numero: devisAccepte.numeroDevis, validePar: devisAccepte.validePar }
      : null,
    opActif: op,
  });

  return NextResponse.json({ pieces, ...bilanArchive(pieces) });
});
