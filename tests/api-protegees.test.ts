// Garde-fou : aucune route API ne répond sans session. Chaque route.ts (hors NextAuth) doit
// envelopper ses handlers dans route() (session -> 401), ou, à défaut, appeler getServerSession
// dans chacun de ses handlers et répondre 401.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const RACINE = path.join(process.cwd(), "src", "app", "api");
const METHODES = "GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS";

function routes(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = path.join(dossier, nom);
    if (statSync(chemin).isDirectory()) return routes(chemin);
    return nom === "route.ts" ? [chemin] : [];
  });
}

const fichiers = routes(RACINE)
  .map((f) => path.relative(RACINE, f).split(path.sep).join("/"))
  .filter((f) => !f.startsWith("auth/"));

describe("routes API protégées", () => {
  it("trouve des routes", () => {
    expect(fichiers.length).toBeGreaterThan(30);
  });

  it.each(fichiers)("%s refuse sans session", (f) => {
    const source = readFileSync(path.join(RACINE, f), "utf8");
    const enveloppes = [...source.matchAll(new RegExp(String.raw`export const (${METHODES})\s*=\s*route\b`, "g"))].length;
    const nus = [...source.matchAll(new RegExp(String.raw`export (?:async )?function (${METHODES})\b`, "g"))].length;
    const autres = [...source.matchAll(new RegExp(String.raw`export const (${METHODES})\s*=(?!\s*route\b)`, "g"))].length;

    expect(enveloppes + nus + autres, "aucun handler exporté").toBeGreaterThan(0);
    expect(autres, "handler exporté sans route()").toBe(0);

    if (nus > 0) {
      // Contrôle manuel équivalent : une lecture de session par handler et un refus 401
      const sessions = [...source.matchAll(/getServerSession\(/g)].length;
      expect(sessions, "getServerSession dans chaque handler").toBeGreaterThanOrEqual(nus);
      expect(source).toMatch(/401/);
    }
  });
});
