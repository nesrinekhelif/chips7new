import { NextRequest, NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { soldeClient, listeVersements, commandesOuvertes } from "@/lib/finances";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const [solde, versements, ouvertes] = await Promise.all([
    soldeClient(id),
    listeVersements(id, true),
    commandesOuvertes(id),
  ]);

  return NextResponse.json({ solde, versements, commandesOuvertes: ouvertes });
}
