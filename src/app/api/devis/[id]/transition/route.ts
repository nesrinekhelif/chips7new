import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { STATUTS } from "@/lib/workflow";

// Devis workflow:
// En attente → Validé par gérant → Transmis au client → Converti en commande / Refusé

const TRANSITIONS: Record<string, string[]> = {
  "En attente": ["Validé par gérant", "Refusé"],
  "Validé par gérant": ["Transmis au client", "Refusé", "En attente"],
  "Transmis au client": ["Converti en commande", "Refusé", "Validé par gérant"],
  "Converti en commande": [],
  "Refusé": ["En attente"],
};

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const body = await req.json();
  const { action } = body as { action: string };

  const devis = await db.devis.findUnique({ where: { id } });
  if (!devis) return NextResponse.json({ error: "Devis introuvable" }, { status: 404 });

  const allowed = TRANSITIONS[devis.statut] || [];
  if (!allowed.includes(action)) {
    return NextResponse.json(
      { error: `Transition non autorée: ${devis.statut} → ${action}` },
      { status: 400 }
    );
  }

  const now = new Date();
  const updateData: Record<string, unknown> = { statut: action };

  switch (action) {
    case "Validé par gérant":
      updateData.dateValidationGerant = now;
      break;
    case "Transmis au client":
      updateData.dateReceptionClient = now;
      break;
    case "Converti en commande":
      updateData.dateConversion = now;
      break;
    case "Refusé":
      updateData.dateRefus = now;
      break;
  }

  // If converting to commande, create a new commande
  if (action === "Converti en commande" && devis.clientId) {
    const prefix = `CMD-${now.toISOString().slice(0, 7).replace("-", "")}`;
    const lastCmd = await db.$queryRaw<Array<{ max: number | null }>>`
      SELECT MAX((regexp_match(numero_commande, '(\\d{4})$'))[1]::INTEGER) as max
      FROM commandes WHERE numero_commande LIKE ${prefix + "-%"}
    `;
    const nextNum = `${prefix}-${String((lastCmd[0]?.max ?? 0) + 1).padStart(4, "0")}`;

    const commande = await db.commande.create({
      data: {
        clientId: devis.clientId,
        numeroCommande: nextNum,
        nomFichier: devis.nomFichier || `Devis ${devis.numeroDevis}`,
        dateCommande: now,
        // Devis validé, transmis puis accepté : la commande part directement au service technique
        statut: STATUTS.CONFIRMEE,
        recuPar: session.user?.name || null,
        devisValideLe: devis.dateValidationGerant ?? now,
        dateDevisEnvoye: devis.dateReceptionClient ?? now,
        dateConfirmation: now,
        dateReceptionTechnique: now,
        preuveConfirmation: `Devis ${devis.numeroDevis} accepté par le client`,
        saisiPar: session.user?.name || "Gérant",
        typeCarton: devis.typeCarton,
        typeMachine: devis.typeMachine,
        longueurMm: devis.longueurMm,
        largeurMm: devis.largeurMm,
        surfaceM2: devis.surfaceM2,
        prixChip7: devis.prixVente,
        prixPublic: devis.prixVente,
        resteAPayer: devis.prixVente,
      },
    });

    updateData.commandeId = commande.id;

    await db.historiqueStatut.create({
      data: {
        commandeId: commande.id,
        nouveauStatut: STATUTS.CONFIRMEE,
        action: "creation",
        par: session.user?.name || null,
        commentaire: `Créée depuis le devis ${devis.numeroDevis} (accepté par le client)`,
      },
    });

    await db.devis.update({ where: { id }, data: updateData });
    return NextResponse.json({
      message: "Devis converti en commande",
      commandeId: commande.id,
      numeroCommande: nextNum,
    });
  }

  await db.devis.update({ where: { id }, data: updateData });
  return NextResponse.json({ message: `Devis: ${action}`, statut: action });
}
