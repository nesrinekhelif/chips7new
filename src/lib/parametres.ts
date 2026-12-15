import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db"; // chemin relatif : vitest ne résout pas l'alias @/

/** Paramètres de l'application (ligne unique id = 1), créée avec les valeurs par défaut si absente. */
export async function getParametres(tx?: Prisma.TransactionClient) {
  const client = tx ?? db;
  const existants = await client.parametres.findUnique({ where: { id: 1 } });
  return existants ?? client.parametres.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
}
