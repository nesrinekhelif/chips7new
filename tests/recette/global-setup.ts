// Recette : création de la base `chip7_recette`, migrations, puis suppression à la fin.
// Exécuté une fois par `vitest --config vitest.recette.config.ts` (globalSetup).

import { execSync } from "node:child_process";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { BASE_RECETTE, urlMaintenance, urlRecette } from "./base";

/** Exécute des commandes sur la base de maintenance (jamais sur `chip7`). */
async function maintenance(url: string, sql: string[]) {
  const admin = new PrismaClient({ adapter: new PrismaPg({ connectionString: urlMaintenance(url) }) });
  try {
    for (const requete of sql) await admin.$executeRawUnsafe(requete);
  } finally {
    await admin.$disconnect();
  }
}

// Le nom est une constante (`chip7_recette`) : aucune autre base ne peut être supprimée ici
const supprimer = (url: string) => maintenance(url, [`DROP DATABASE IF EXISTS "${BASE_RECETTE}" WITH (FORCE)`]);

export default async function setup() {
  const url = urlRecette();

  // Une base restée d'une exécution interrompue est recréée
  await supprimer(url);
  await maintenance(url, [`CREATE DATABASE "${BASE_RECETTE}"`]);

  try {
    const sortie = execSync("npx prisma migrate deploy", {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: url },
      stdio: "pipe",
      encoding: "utf8",
    });
    if (!sortie.includes(`"${BASE_RECETTE}"`)) {
      throw new Error(`Migrations appliquées à une base inattendue :\n${sortie}`);
    }
  } catch (e) {
    await supprimer(url);
    const detail = e as { stdout?: string; stderr?: string; message?: string };
    throw new Error(`Recette : échec de « prisma migrate deploy »\n${detail.stdout ?? ""}\n${detail.stderr ?? detail.message ?? ""}`);
  }

  return async () => {
    await supprimer(url);
  };
}
