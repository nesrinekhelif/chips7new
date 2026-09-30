import { z } from "zod";
import { booleen, CORPS_INVALIDE, entier, nombre, objet, saisieNombre, texte, texteFacultatif } from "./commun";

// Corps de POST /api/clients/[id]/versements : enregistrement d'un versement / avoir / remboursement,
// ou annulation d'un versement (`action: "annuler"`).
// Les règles financières (mode connu, motif d'avoir, affectations, trop-perçu) restent dans lib/finances.

export const TYPES_VERSEMENT = ["versement", "avoir", "remboursement"] as const;
export type TypeVersement = (typeof TYPES_VERSEMENT)[number];

const annulationSchema = objet({
  action: z.literal("annuler"),
  versementId: saisieNombre(entier("Versement").positive("Versement invalide")),
  // Motif obligatoire : contrôlé par `annuler()` (« Un motif d'annulation est obligatoire »)
  motif: texte("Motif")
    .nullish()
    .transform((v) => v ?? ""),
});

const enregistrementSchema = objet({
  action: z.literal("enregistrer"),
  montant: saisieNombre(
    z
      .number({ invalid_type_error: "Montant invalide", required_error: "Montant invalide" })
      .finite("Montant invalide")
      .positive("Le montant doit être supérieur à 0")
  ),
  // Absent / "" → versement
  type: z.preprocess(
    (v) => (v ? v : "versement"),
    z.enum(TYPES_VERSEMENT, { errorMap: () => ({ message: "Type inconnu" }) })
  ),
  // Absent / "" → aujourd'hui (lib/finances)
  dateVersement: z.preprocess(
    (v) => (v ? v : undefined),
    texte("Date")
      .refine((v) => !Number.isNaN(new Date(v).getTime()), "Date invalide (format AAAA-MM-JJ)")
      .optional()
  ),
  mode: texteFacultatif("Mode de paiement"),
  reference: texteFacultatif("Référence"),
  note: texteFacultatif("Note"),
  // Absentes : affectation automatique aux commandes les plus anciennes (FIFO)
  affectations: z
    .array(
      objet({
        commandeId: saisieNombre(entier("Commande").positive("Commande invalide")),
        montant: saisieNombre(
          z
            .number({ invalid_type_error: "Montant affecté invalide", required_error: "Montant affecté invalide" })
            .finite("Montant affecté invalide")
        ),
      }),
      { invalid_type_error: "Affectations invalides : liste attendue" }
    )
    .nullish()
    .transform((v) => v ?? undefined),
  autoriserTropPercu: booleen("Autoriser le trop-perçu")
    .nullish()
    .transform((v) => v ?? undefined),
});

/**
 * `{ action: "annuler", versementId, motif }` ou `{ montant, type?, dateVersement?, mode?, reference?, note?,
 * affectations?, autoriserTropPercu? }` (toute autre valeur de `action` : enregistrement, comme avant).
 */
export const versementSchema = z.preprocess(
  (corps) =>
    corps !== null && typeof corps === "object" && !Array.isArray(corps)
      ? { ...corps, action: (corps as { action?: unknown }).action === "annuler" ? "annuler" : "enregistrer" }
      : corps,
  z.discriminatedUnion("action", [annulationSchema, enregistrementSchema], {
    errorMap: () => ({ message: CORPS_INVALIDE }),
  })
);

export type CorpsVersement = z.output<typeof versementSchema>;
