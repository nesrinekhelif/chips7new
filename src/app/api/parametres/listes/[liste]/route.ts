import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ErreurApi, lireCorps, route } from "@/lib/api";
import { getParametres } from "@/lib/parametres";
import { LISTES, estListe, normaliserNombres, normaliserTypes, type NomListe } from "@/lib/listes";

// Listes de valeurs gérées dans Paramètres : types-machine, types-carton, marges-contour (src/lib/listes.ts).
// Lecture pour tous (formulaires) ; modification réservée au gérant. Réponse : `{ valeurs }`.

const schemaTextes = z.object({
  valeurs: z
    .array(z.string().trim().min(1, "Valeur vide").max(100, "Valeur trop longue (100 caractères)"))
    .max(200, "200 valeurs au maximum"),
});

const schemaNombres = z.object({
  valeurs: z
    .array(
      z.coerce
        .number({ invalid_type_error: "Nombre invalide" })
        .int("Nombre entier attendu")
        .min(0, "Valeur entre 0 et 1000")
        .max(1000, "Valeur entre 0 et 1000")
    )
    .max(200, "200 valeurs au maximum"),
});

function lireListe(nom: string): NomListe {
  if (!estListe(nom)) throw new ErreurApi(404, "Liste inconnue");
  return nom;
}

export const GET = route<{ liste: string }>(async ({ params }) => {
  const { champ } = LISTES[lireListe(params.liste)];
  const parametres = await getParametres();
  return NextResponse.json({ valeurs: parametres[champ] });
});

export const PUT = route<{ liste: string }>(
  async ({ req, params }) => {
    const { champ, nombre } = LISTES[lireListe(params.liste)];
    const valeurs = nombre
      ? normaliserNombres((await lireCorps(req, schemaNombres)).valeurs)
      : normaliserTypes((await lireCorps(req, schemaTextes)).valeurs);
    const data = { [champ]: valeurs } as Prisma.ParametresUpdateInput;
    const parametres = await db.parametres.upsert({
      where: { id: 1 },
      create: { id: 1, ...(data as Prisma.ParametresCreateInput) },
      update: data,
    });
    return NextResponse.json({ valeurs: parametres[champ] });
  },
  { roles: ["gerant"], refus: "Réservé au gérant et aux administrateurs" }
);
