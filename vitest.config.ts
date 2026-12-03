// Tests unitaires (`npm test`) : modules purs de src/, sans base de données.
// La recette de bout en bout (tests/recette, base temporaire) a sa propre configuration :
// vitest.recette.config.ts, lancée par `npm run test:recette`.

import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "tests/recette/**"],
    coverage: {
      provider: "v8",
      include: ["src/lib/**"],
      exclude: ["**/*.test.ts", "**/*.d.ts"],
      reporter: ["text-summary", "lcov"],
      // Seuils = couverture mesurée de src/lib (arrondie vers le bas) ; à relever au fil des lots
      thresholds: { statements: 52, lines: 52, functions: 81, branches: 93 },
    },
  },
});
