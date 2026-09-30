import { NextResponse } from "next/server";
import { ErreurApi, lireCorps, route } from "@/lib/api";
import { db } from "@/lib/db";
import { enregistrer, annuler, FinanceError } from "@/lib/finances";
import { versementSchema } from "@/lib/validations/versement";

export const POST = route<{ id: string }>(async ({ req, id, session }) => {
  // Forme du corps (lib/validations/versement) ; les règles financières restent dans lib/finances
  const body = await lireCorps(req, versementSchema);

  try {
    // Cancel a versement
    if (body.action === "annuler") {
      await annuler(body.versementId, body.motif, session.user?.name || undefined);
      return NextResponse.json({ message: "Versement annulé" });
    }

    // Record a new versement / avoir / remboursement
    const versementId = await enregistrer(id, body.montant, {
      type: body.type,
      dateVersement: body.dateVersement,
      mode: body.mode,
      reference: body.reference,
      note: body.note,
      source: "saisie",
      saisiPar: session.user?.name || undefined,
      affectations: body.affectations,
      autoriserTropPercu: body.autoriserTropPercu,
    });

    // Numéro de reçu attribué à l'enregistrement (null pour un avoir)
    const recu = await db.versement.findUnique({ where: { id: versementId }, select: { numeroRecu: true } });
    return NextResponse.json(
      { id: versementId, numeroRecu: recu?.numeroRecu ?? null, message: "Versement enregistré" },
      { status: 201 }
    );
  } catch (e) {
    if (e instanceof FinanceError) throw new ErreurApi(400, e.message);
    throw new ErreurApi(500, "Erreur interne");
  }
}, { roles: ["finance", "administration", "gerant"] });
