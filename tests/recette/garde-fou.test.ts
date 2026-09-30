// Garde-fou de la recette : seule la base temporaire `chip7_recette` est acceptée.
// (La base `chip7` de l'application ne doit jamais être utilisée par ces tests.)

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { BASE_RECETTE, urlMaintenance, urlRecette, verifierUrlRecette } from "./base";

describe("Garde-fou — base de recette", () => {
  it("refuse toute URL qui ne désigne pas chip7_recette", () => {
    for (const url of [
      undefined,
      "",
      "postgresql://u:p@localhost:5433/chip7",
      "postgresql://u:p@localhost:5433/chip7?schema=public",
      "postgresql://u:p@localhost:5433/chip7_recette_2",
      "postgresql://u:p@localhost:5433/postgres",
    ]) {
      expect(() => verifierUrlRecette(url)).toThrow("Recette refusée");
    }
    expect(() => verifierUrlRecette("postgresql://u:p@localhost:5433/chip7_recette")).not.toThrow();
    expect(() => verifierUrlRecette("postgresql://u:p@localhost:5433/chip7_recette?schema=public")).not.toThrow();
  });

  it("l'URL de recette et la connexion Prisma visent chip7_recette ; la maintenance vise postgres", async () => {
    const url = urlRecette();
    expect(new URL(url).pathname).toBe(`/${BASE_RECETTE}`);
    expect(process.env.DATABASE_URL).toBe(url);
    expect(new URL(urlMaintenance(url)).pathname).toBe("/postgres");
    const lignes = await db.$queryRaw<Array<{ base: string }>>`SELECT current_database() AS base`;
    expect(lignes[0].base).toBe(BASE_RECETTE);
  });
});
