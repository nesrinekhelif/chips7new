import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { solderCommande, detacherCommande } from "@/lib/finances";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const body = await req.json();
  const action = body.action as "solder" | "detacher";
  const saisiPar = session.user?.name || undefined;

  if (action === "solder") {
    const result = await solderCommande(
      id,
      saisiPar,
      body.mode || "Espèces",
      body.reference,
      body.utiliserCredit !== false
    );
    return NextResponse.json({
      message: "Commande soldée",
      creditUtilise: result.credit,
      verseAjoute: result.verse,
    });
  } else if (action === "detacher") {
    await detacherCommande(id, body.motif || "Remise en non payée", saisiPar);
    return NextResponse.json({ message: "Commande remise en non payée" });
  }

  return NextResponse.json({ error: "Action inconnue" }, { status: 400 });
}
