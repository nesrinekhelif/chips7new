// Recette : exécuté avant chaque fichier de scénario (setupFiles).
// - session simulée : `getServerSession` de next-auth est remplacé (cf. src/lib/api.test.ts) ;
// - garde-fou : la connexion Prisma doit viser `chip7_recette`, sinon rien ne tourne.

import { afterAll, afterEach, beforeAll, expect, vi } from "vitest";
import { BASE_RECETTE, verifierUrlRecette } from "./base";

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

// Avant tout import de src/lib/db (import dynamique ci-dessous)
verifierUrlRecette(process.env.DATABASE_URL);

let verifications = 0;

beforeAll(async () => {
  const { db } = await import("@/lib/db");
  const lignes = await db.$queryRaw<Array<{ base: string }>>`SELECT current_database() AS base`;
  if (lignes[0]?.base !== BASE_RECETTE) {
    throw new Error(`Recette refusée : connecté à « ${lignes[0]?.base} » au lieu de « ${BASE_RECETTE} »`);
  }
});

afterEach(() => {
  verifications += expect.getState().assertionCalls ?? 0;
});

afterAll(async () => {
  const fichier = (expect.getState().testPath ?? "").split(/[\\/]/).pop();
  console.log(`[recette] ${fichier} : ${verifications} vérifications`);
  const { db } = await import("@/lib/db");
  await db.$disconnect();
});
