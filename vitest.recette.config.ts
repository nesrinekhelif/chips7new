// Recette automatisée (lot 8-B) : `npm run test:recette`.
// Scénarios de bout en bout de la procédure CHIP7-PROC-CMD-001 contre la base temporaire `chip7_recette`
// (créée, migrée puis supprimée par tests/recette/global-setup.ts). Indépendante de `npm test`.

import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { urlRecette } from "./tests/recette/base";

export default defineConfig({
  resolve: {
    // Les routes (src/app/api) importent leurs modules par l'alias @/
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/recette/**/*.test.ts"],
    globalSetup: ["tests/recette/global-setup.ts"],
    setupFiles: ["tests/recette/setup.ts"],
    // Une seule base : les scénarios s'exécutent l'un après l'autre, dans un seul processus
    fileParallelism: false,
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
    // Défini avant tout import de src/lib/db ; urlRecette() refuse toute autre base que chip7_recette
    env: { DATABASE_URL: urlRecette() },
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
