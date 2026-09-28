import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { lireCorps, route } from "@/lib/api";
import { getParametres, normaliserTypes } from "@/lib/parametres";

// Types de machine proposés dans les commandes et les fiches client (Paramètres).
// Les commandes et clients gardent le texte : renommer ou retirer un type ne modifie pas l'existant.

const schema = z.object({
  typesMachine: z
    .array(z.string().trim().min(1, "Nom de type vide").max(100, "Nom de type trop long (100 caractères)"))
    .max(200, "200 types au maximum"),
});

export const GET = route(async () => {
  const { typesMachine } = await getParametres();
  return NextResponse.json({ typesMachine });
});

export const PUT = route(
  async ({ req }) => {
    const { typesMachine } = await lireCorps(req, schema);
    const liste = normaliserTypes(typesMachine);
    const p = await db.parametres.upsert({
      where: { id: 1 },
      create: { id: 1, typesMachine: liste },
      update: { typesMachine: liste },
    });
    return NextResponse.json({ typesMachine: p.typesMachine });
  },
  { roles: ["gerant"], refus: "Réservé au gérant et aux administrateurs" }
);
