// CHIP7 — Recette automatisée (lot 8-B) : base PostgreSQL temporaire `chip7_recette`.
//
// L'URL vient de la variable d'environnement RECETTE_DATABASE_URL, sinon du DATABASE_URL de
// `.env.example` (serveur de développement) dont le nom de base est remplacé par `chip7_recette`.
// Aucun identifiant n'est écrit ici. La base `chip7` (données réelles) n'est jamais utilisée :
// toute URL qui ne désigne pas `chip7_recette` est refusée.

import { readFileSync } from "node:fs";
import path from "node:path";

export const BASE_RECETTE = "chip7_recette";

/** Refuse toute URL dont la base n'est pas `chip7_recette`. */
export function verifierUrlRecette(url: string | undefined): asserts url is string {
  const sansParametres = String(url ?? "").split("?")[0];
  if (!sansParametres.endsWith(`/${BASE_RECETTE}`)) {
    throw new Error(
      `Recette refusée : l'URL de la base doit se terminer par /${BASE_RECETTE} ` +
        `(base visée : « ${sansParametres.split("/").pop() || "inconnue"} »). La base de l'application n'est jamais utilisée.`
    );
  }
}

/** DATABASE_URL de `.env.example` (serveur de développement), base remplacée par `chip7_recette`. */
function depuisEnvExample(): string {
  const fichier = path.join(process.cwd(), ".env.example");
  const m = /^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?\s*$/m.exec(readFileSync(fichier, "utf8"));
  if (!m) throw new Error(`Recette : DATABASE_URL introuvable dans ${fichier} (ou définir RECETTE_DATABASE_URL)`);
  const url = new URL(m[1]);
  url.pathname = `/${BASE_RECETTE}`;
  return url.toString();
}

/** URL de la base de recette (vérifiée). */
export function urlRecette(): string {
  const url = process.env.RECETTE_DATABASE_URL?.trim() || depuisEnvExample();
  verifierUrlRecette(url);
  return url;
}

/** Même serveur, base de maintenance `postgres` : sert uniquement à créer / supprimer `chip7_recette`. */
export function urlMaintenance(url: string): string {
  verifierUrlRecette(url);
  const u = new URL(url);
  u.pathname = "/postgres";
  return u.toString();
}
