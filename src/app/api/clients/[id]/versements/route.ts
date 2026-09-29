import { NextResponse } from "next/server";
import { ErreurApi, route } from "@/lib/api";
import { db } from "@/lib/db";
import { enregistrer, annuler, FinanceError } from "@/lib/finances";

export const POST = route<{ id: string }>(async ({ req, id, session }) => {
  const body = await req.json();

  try {
    // Cancel a versement
    if (body.action === "annuler") {
      await annuler(Number(body.versementId), body.motif, session.user?.name || undefined);
      return NextResponse.json({ message: "Versement annulé" });
    }

    // Record a new versement / avoir / remboursement
    const versementId = await enregistrer(id, Number(body.montant), {
      type: body.type || "versement",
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
