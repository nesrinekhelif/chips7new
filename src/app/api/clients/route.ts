import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lireCorps, route } from "@/lib/api";
import { clientSchema } from "@/lib/validations/client";

export const GET = route(async () => {
  const clients = await db.client.findMany({
    orderBy: { nom: "asc" },
  });
  return NextResponse.json(clients);
});

export const POST = route(async ({ req }) => {
  const data = await lireCorps(req, clientSchema);

  const client = await db.client.create({ data });
  return NextResponse.json({ id: client.id, message: "Client créé" }, { status: 201 });
}, { roles: ["administration", "gerant", "finance"] });
