import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";

export const GET = route<{ id: string }>(async ({ id }) => {
  const interactions = await db.clientInteraction.findMany({
    where: { clientId: id },
    orderBy: { dateInteraction: "desc" },
  });

  return NextResponse.json(interactions);
});

// Lecture : tout utilisateur connecté ; écriture : administration, gérant, finance (comme les fiches clients)
export const POST = route<{ id: string }>(async ({ req, id, session }) => {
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
}, { roles: ["administration", "gerant", "finance"] });
