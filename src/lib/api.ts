// CHIP7 — Outils communs aux routes API (src/app/api).
//
// `route()` regroupe ce que chaque route répétait : session obligatoire (401),
// contrôle administrateur / rôle optionnel (403), lecture de l'identifiant (400),
// et traduction des erreurs levées par le handler (`ErreurApi`, erreurs zod) en réponse JSON.

import { NextResponse, type NextRequest } from "next/server";
import { getServerSession, type Session } from "next-auth";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { authOptions, droits as droitsDe } from "./auth";
import type { Role } from "./workflow";

export type Droits = ReturnType<typeof droitsDe>;

// ─────────────────────────── Erreurs ───────────────────────────

/** Erreur à lever depuis un handler : devient `{ error: message, ...details }` avec le statut donné. */
export class ErreurApi extends Error {
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(status: number, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "ErreurApi";
    this.status = status;
    this.details = details;
  }
}

/** Réponse d'erreur JSON au format de l'application : `{ error, ...details }`. */
export function jsonErreur(status: number, message: string, details?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...details }, { status });
}

/**
 * Erreur zod → corps lisible : un message par champ (le premier), joints par « · »
 * (un même message porté par plusieurs champs n'est écrit qu'une fois).
 */
export function formatErreurZod(error: ZodError): { error: string; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return {
    error: [...new Set(Object.values(fieldErrors))].join(" · ") || "Données invalides",
    fieldErrors,
  };
}

/**
 * Traduit une erreur connue en réponse (`ErreurApi` → son statut, `ZodError` → 400).
 * Toute autre erreur est relancée telle quelle : Next.js répond 500 comme avant.
 */
export function reponseErreur(e: unknown): Response {
  if (e instanceof ErreurApi) return jsonErreur(e.status, e.message, e.details);
  if (e instanceof ZodError) return NextResponse.json(formatErreurZod(e), { status: 400 });
  throw e;
}

// ─────────────────────────── Lecture de la requête ───────────────────────────

/** Identifiant numérique d'un paramètre d'URL ; sinon ErreurApi 400 « ID invalide ». */
export function lireId(valeur: string | undefined): number {
  const id = parseInt(valeur as string, 10);
  if (isNaN(id)) throw new ErreurApi(400, "ID invalide");
  return id;
}

/**
 * Corps JSON de la requête (400 « Corps de requête JSON invalide » s'il est illisible),
 * validé par le schéma zod s'il est fourni (erreur zod → 400 via `route()`).
 */
export async function lireCorps(req: Request): Promise<unknown>;
export async function lireCorps<S extends ZodTypeAny>(req: Request, schema: S): Promise<z.output<S>>;
export async function lireCorps(req: Request, schema?: ZodTypeAny): Promise<unknown> {
  let corps: unknown;
  try {
    corps = await req.json();
  } catch {
    throw new ErreurApi(400, "Corps de requête JSON invalide");
  }
  return schema ? schema.parse(corps) : corps;
}

/** Formulaire (multipart) de la requête ; 400 s'il est illisible (autre type de contenu, corps tronqué). */
export async function lireFormulaire(req: Request): Promise<FormData> {
  try {
    return await req.formData();
  } catch {
    throw new ErreurApi(400, "Formulaire invalide : envoi de fichier (multipart/form-data) attendu");
  }
}

/** Fichier d'un champ du formulaire ; 400 « Aucun fichier fourni » s'il manque ou si le champ est un texte. */
export function lireFichier(formulaire: FormData, champ = "file"): File {
  const valeur = formulaire.get(champ);
  if (!valeur || typeof valeur === "string") throw new ErreurApi(400, "Aucun fichier fourni");
  return valeur;
}

// ─────────────────────────── Enveloppe de route ───────────────────────────

type ParamsRoute = Record<string, string>;

export type OptionsRoute<P extends ParamsRoute> = {
  /** Réservé aux administrateurs (403). */
  admin?: boolean;
  /** Réservé à ces rôles métier (403) ; un administrateur passe toujours (cf. `peutAgir`). */
  roles?: readonly Role[];
  /** Message du 403 (défaut : « Réservé aux administrateurs » / « Réservé à : … »). */
  refus?: string;
  /** Paramètre d'URL à lire comme identifiant (défaut : `id` s'il existe) ; `false` : aucun. */
  id?: Extract<keyof P, string> | false;
};

export type ContexteRoute<P extends ParamsRoute> = {
  req: NextRequest;
  params: P;
  session: Session;
  droits: Droits;
  /** Identifiant validé (paramètre `id`, ou celui désigné par `options.id`). */
  id: [keyof P] extends [never] ? undefined : number;
};

/** Contrôle d'accès de `route()` : `null` si autorisé, sinon le message du refus. */
export function refusAcces(d: Droits, options: Pick<OptionsRoute<ParamsRoute>, "admin" | "roles" | "refus">): string | null {
  if (d.estAdmin) return null;
  if (options.admin) return options.refus ?? "Réservé aux administrateurs";
  if (options.roles && !options.roles.some((r) => d.roles.includes(r))) {
    return options.refus ?? `Réservé à : ${options.roles.join(", ")}`;
  }
  return null;
}

/**
 * Enveloppe un handler de route :
 * 1. session obligatoire → 401 « Authentification requise » ;
 * 2. `admin` / `roles` → 403 ;
 * 3. identifiant (`params.id` ou `options.id`) → 400 « ID invalide » ;
 * 4. `ErreurApi` / `ZodError` levées par le handler → réponse JSON (les autres erreurs remontent).
 *
 * @example
 * export const GET = route<{ id: string }>(async ({ id }) => NextResponse.json(await charger(id)));
 */
export function route<P extends ParamsRoute = Record<never, never>>(
  handler: (ctx: ContexteRoute<P>) => Promise<Response>,
  options: OptionsRoute<P> = {}
) {
  return async (req: NextRequest, ctx?: { params?: P }): Promise<Response> => {
    try {
      const session = await getServerSession(authOptions);
      if (!session) return jsonErreur(401, "Authentification requise");

      const droits = droitsDe(session);
      const refus = refusAcces(droits, options);
      if (refus) return jsonErreur(403, refus);

      const params = (ctx?.params ?? {}) as P;
      const cle: string | false = options.id ?? "id";
      const id = cle !== false && cle in params ? lireId((params as ParamsRoute)[cle]) : undefined;

      return await handler({ req, params, session, droits, id: id as ContexteRoute<P>["id"] });
    } catch (e) {
      return reponseErreur(e);
    }
  };
}
