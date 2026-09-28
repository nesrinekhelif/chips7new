import type { Prisma } from "@prisma/client";
import { db } from "./db"; // chemin relatif : vitest ne résout pas l'alias @/

/** Paramètres de l'application (ligne unique id = 1), créée avec les valeurs par défaut si absente. */
export async function getParametres(tx?: Prisma.TransactionClient) {
  const client = tx ?? db;
  const existants = await client.parametres.findUnique({ where: { id: 1 } });
  return existants ?? client.parametres.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
}

/** Liste de types (machines…) sans doublon — casse et espaces ignorés — triée par ordre alphabétique. */
export function normaliserTypes(types: string[]): string[] {
  const vus = new Map<string, string>();
  for (const brut of types) {
    const t = brut.trim().replace(/\s+/g, " ");
    const cle = t.toLocaleLowerCase("fr");
    if (t && !vus.has(cle)) vus.set(cle, t);
  }
  return [...vus.values()].sort((a, b) => a.localeCompare(b, "fr", { sensitivity: "base" }));
}
