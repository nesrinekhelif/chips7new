// Variables d'environnement : schéma zod et contrôles de production.
// En développement et en test, la configuration reste tolérante ; en production, un secret par défaut
// ou trop court, ou une base non configurée, fait échouer le démarrage avec un message explicite.

import { z } from "zod";

/** Secrets d'exemple livrés avec le dépôt (.env.example, docker-compose.yml) : interdits en production. */
export const SECRETS_PAR_DEFAUT = ["chip7-dev-secret-change-me", "changeme", "secret"];

const texteOptionnel = z.string().trim().optional();

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().trim().min(1, "DATABASE_URL est obligatoire"),
  NEXTAUTH_SECRET: z.string().optional(),
  NEXTAUTH_URL: z.string().trim().url("NEXTAUTH_URL doit être une URL complète").optional(),
  // Stockage objet (MinIO / S3), tous optionnels : même repli que src/lib/storage.ts
  MINIO_ENDPOINT: texteOptionnel,
  MINIO_PUBLIC_ENDPOINT: texteOptionnel,
  MINIO_ACCESS_KEY: texteOptionnel,
  MINIO_SECRET_KEY: texteOptionnel,
  MINIO_BUCKET: texteOptionnel,
  S3_ENDPOINT_URL: texteOptionnel,
  S3_BUCKET: texteOptionnel,
  S3_ACCESS_KEY_ID: texteOptionnel,
  S3_SECRET_ACCESS_KEY: texteOptionnel,
  S3_REGION: texteOptionnel,
});

export type Env = z.infer<typeof envSchema>;

export class ErreurEnv extends Error {
  readonly problemes: string[];

  constructor(problemes: string[]) {
    super(`Configuration invalide :\n - ${problemes.join("\n - ")}`);
    this.name = "ErreurEnv";
    this.problemes = problemes;
  }
}

/**
 * Valide un environnement. Renvoie les variables typées, ou lève `ErreurEnv`.
 * Hors production : seule une valeur mal formée est refusée (DATABASE_URL absente tolérée, secret libre).
 */
export function analyserEnv(source: Record<string, string | undefined>): Env {
  const production = source.NODE_ENV === "production";
  const brut = production ? source : { ...source, DATABASE_URL: source.DATABASE_URL || "non-configuree" };
  const resultat = envSchema.safeParse(brut);
  const problemes = resultat.success
    ? []
    : resultat.error.issues.map((i) => `${i.path.join(".") || "env"} : ${i.message}`);

  if (production) {
    const secret = source.NEXTAUTH_SECRET ?? "";
    if (SECRETS_PAR_DEFAUT.includes(secret)) {
      problemes.push("NEXTAUTH_SECRET ne doit pas être le secret par défaut en production");
    } else if (secret.length < 32) {
      problemes.push("NEXTAUTH_SECRET doit contenir au moins 32 caractères en production");
    }
    if (!source.NEXTAUTH_URL) problemes.push("NEXTAUTH_URL est obligatoire en production");
  }

  if (problemes.length > 0 || !resultat.success) throw new ErreurEnv(problemes);
  return resultat.data;
}

let cache: Env | undefined;

/** Environnement du processus, validé une seule fois. */
export function env(): Env {
  return (cache ??= analyserEnv(process.env));
}

/**
 * Contrôle de démarrage (importé par auth.ts). Sans effet pendant `next build`,
 * où les variables d'exécution ne sont pas encore fournies.
 */
export function verifierEnv(): void {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  env();
}
