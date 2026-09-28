import { z } from "zod";
import { MODES } from "@/lib/modes";

// Anciennes valeurs (défaut Prisma "Espece", saisies "Especes") ramenées au libellé canonique.
const LEGACY_MODES: Record<string, (typeof MODES)[number]> = {
  Espece: "Espèces",
  Especes: "Espèces",
  Espèce: "Espèces",
};

export function normalizeMode(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const v = value.trim();
  return LEGACY_MODES[v] ?? v;
}

// Champ texte optionnel : "" / espaces → null
const optionalText = (max = 255) =>
  z
    .string({ invalid_type_error: "Valeur texte attendue" })
    .trim()
    .max(max, `${max} caractères maximum`)
    .nullish()
    .transform((v) => (v ? v : null));

export const clientSchema = z.object({
  nom: z
    .string({ required_error: "Le nom est obligatoire", invalid_type_error: "Le nom est obligatoire" })
    .trim()
    .min(1, "Le nom est obligatoire")
    .max(255, "255 caractères maximum"),
  personnel: optionalText(),
  localisation: optionalText(),
  telephone: optionalText(50),
  email: z
    .string({ invalid_type_error: "Email invalide" })
    .trim()
    .nullish()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || z.string().email().safeParse(v).success, "Adresse email invalide"),
  adresse: optionalText(500),
  typeMachine: optionalText(),
  contour: optionalText(),
  // Absent → "Espèces" (comportement historique du POST)
  modePaiement: z.preprocess(
    (v) => (v === undefined || v === null || v === "" ? "Espèces" : normalizeMode(v)),
    z.enum(MODES, {
      errorMap: () => ({ message: `Mode de paiement invalide (attendu : ${MODES.join(", ")})` }),
    })
  ),
  // Absent → 1 ; accepte "1,2" comme "1.2"
  coefficientMarge: z.preprocess(
    (v) => (v === undefined || v === null || v === "" ? 1 : typeof v === "string" ? Number(v.replace(",", ".")) : v),
    z
      .number({ invalid_type_error: "Le coefficient de marge doit être un nombre" })
      .finite("Le coefficient de marge doit être un nombre")
      .positive("Le coefficient de marge doit être supérieur à 0")
  ),
});

/** Mise à jour partielle : seuls les champs présents dans le corps sont validés. */
export const clientUpdateSchema = clientSchema.partial();

/** Données validées, prêtes pour Prisma. */
export type ClientData = z.output<typeof clientSchema>;

/** Transforme une erreur zod en réponse API lisible. */
export function formatZodError(error: z.ZodError) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return {
    error: Object.values(fieldErrors).join(" · ") || "Données invalides",
    fieldErrors,
  };
}
