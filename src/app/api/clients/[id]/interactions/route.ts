import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const interactions = await db.clientInteraction.findMany({
    where: { clientId: id },
    orderBy: { dateInteraction: "desc" },
  });

  return NextResponse.json(interactions);
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const data = await req.json();

  const interaction = await db.clientInteraction.create({
    data: {
      clientId: id,
      typeInteraction: data.typeInteraction || "Appel",
      objet: data.objet || null,
      contenu: data.contenu || null,
      collaborateur: data.collaborateur || session.user?.name || "Gérant",
      dateInteraction: data.dateInteraction ? new Date(data.dateInteraction) : new Date(),
    },
  });

  return NextResponse.json({ id: interaction.id, message: "Interaction enregistrée" }, { status: 201 });
}
