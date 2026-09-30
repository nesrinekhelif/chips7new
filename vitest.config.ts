// Tests unitaires (`npm test`) : modules purs de src/, sans base de données.
// La recette de bout en bout (tests/recette, base temporaire) a sa propre configuration :
// vitest.recette.config.ts, lancée par `npm run test:recette`.

import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "tests/recette/**"],
  },
});
