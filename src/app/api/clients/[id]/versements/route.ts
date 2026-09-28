import { NextRequest, NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { enregistrer, annuler, FinanceError } from "@/lib/finances";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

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

    return NextResponse.json({ id: versementId, message: "Versement enregistré" }, { status: 201 });
  } catch (e: any) {
    if (e instanceof FinanceError) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    return NextResponse.json({ error: "Erreur interne" }, { status: 500 });
  }
}
