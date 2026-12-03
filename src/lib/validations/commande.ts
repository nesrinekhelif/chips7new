import { z } from "zod";
import { MODES } from "../modes";
import { CAS_B, type ValeurChamp } from "../workflow";
import {
  booleen,
  booleenOuAbsent,
  dateFacultative,
  entier,
  nombre,
  objet,
  saisieNombre,
  texte,
  texteOuNull,
} from "./commun";

// Corps des routes d'écriture d'une commande : /api/commandes/[id] (PUT), …/actions, …/paiement.

const NOM_FICHIER_OBLIGATOIRE = "Le nom du fichier est obligatoire";
const ACTION_INCONNUE = "Action inconnue";

const TYPES_ENTREE = ["TRACE_FOURNI", CAS_B] as const;

// ─────────────────────────── PUT /api/commandes/[id] ───────────────────────────

/**
 * Modification de la fiche : seuls les champs présents sont modifiés (absent = inchangé).
 * `statut` est lu pour refuser un changement hors procédure ; `verse` (envoyé par la liste) est ignoré.
 */
export const commandeUpdateSchema = objet({
  // Absent : inchangé ; une commande ne peut pas être sans client
  clientId: saisieNombre(
    z
      .number({ invalid_type_error: "Client obligatoire : toute commande est rattachée à un client" })
      .int("Client invalide")
      .positive("Client invalide")
      .optional()
  ),
  nomFichier: z
    .string({ invalid_type_error: NOM_FICHIER_OBLIGATOIRE })
    .trim()
    .min(1, NOM_FICHIER_OBLIGATOIRE)
    .optional(),
  dateCommande: dateFacultative("Date de commande"),
  canalReception: texteOuNull("Canal de réception"),
  // "" / null : inchangé
  typeEntree: z.preprocess(
    (v) => (v ? v : undefined),
    z
      .enum(TYPES_ENTREE, {
        errorMap: () => ({ message: `Type d'entrée invalide (attendu : ${TYPES_ENTREE.join(", ")})` }),
      })
      .optional()
  ),
  avecFacture: booleenOuAbsent("Avec facture"),
  // Toujours au moins 1
  quantite: saisieNombre(
    entier("Quantité")
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? undefined : Math.max(1, v || 1)))
  ),
  fichierRecu: booleenOuAbsent("Fichier reçu"),
  typeCarton: texteOuNull("Type de carton"),
  typeMachine: texteOuNull("Type de machine"),
  effetMiroir: booleenOuAbsent("Effet miroir"),
  // Entier de la liste des marges ; 0 mm est une marge valable
  largeurContourMm: saisieNombre(entier("Marge contour").min(0, "Marge contour : valeur négative refusée").optional()),
  longueurMm: saisieNombre(nombre("Longueur").nullable().optional()),
  largeurMm: saisieNombre(nombre("Largeur").nullable().optional()),
  surfaceM2: saisieNombre(nombre("Surface").min(0, "Surface : valeur négative refusée").nullable().optional()),
  // "" / null → 0
  prixChip7: saisieNombre(
    nombre("Prix")
      .min(0, "Prix : montant négatif refusé")
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? undefined : v ?? 0))
  ),
  observation: texteOuNull("Observation"),
  delaiEnlevementJ: saisieNombre(
    entier("Délai d'enlèvement")
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? undefined : v ?? 0))
  ),
  statut: texte("Statut").nullable().optional(),
});

// ─────────────────────────── POST /api/commandes/[id]/actions ───────────────────────────

const valeurSaisie = z.union([z.string(), z.number(), z.boolean()], {
  errorMap: () => ({ message: "Valeur de saisie invalide (texte, nombre ou oui / non attendu)" }),
});

/**
 * `{ action, saisie? }` : la saisie est un objet de valeurs simples (une valeur null compte comme absente).
 * Les contrôles métier (champs requis, conditions) restent dans `verifier()` de lib/workflow.
 */
export const actionSchema = objet({
  action: z.string({ required_error: ACTION_INCONNUE, invalid_type_error: ACTION_INCONNUE }),
  saisie: z
    .record(valeurSaisie.nullable(), { invalid_type_error: "Saisie invalide : objet attendu" })
    .nullish()
    .transform((s) => {
      const saisie: Record<string, ValeurChamp> = {};
      for (const [cle, v] of Object.entries(s ?? {})) if (v !== null) saisie[cle] = v;
      return saisie;
    }),
});

// ─────────────────────────── POST /api/commandes/[id]/paiement ───────────────────────────

/** `solder` : mode (défaut Espèces), référence, utiliserCredit (défaut oui) ; `detacher` : motif. */
export const paiementSchema = objet({
  action: z.enum(["solder", "detacher"], { errorMap: () => ({ message: ACTION_INCONNUE }) }),
  mode: z.preprocess(
    (v) => (v === undefined || v === null || v === "" ? "Espèces" : v),
    z.enum(MODES, {
      errorMap: (_issue, ctx) => ({ message: `Mode de paiement inconnu : ${String(ctx.data)}` }),
    })
  ),
  reference: texte("Référence")
    .nullish()
    .transform((v) => v ?? undefined),
  utiliserCredit: booleen("Utiliser le crédit")
    .nullish()
    .transform((v) => v !== false),
  motif: texte("Motif")
    .nullish()
    .transform((v) => v || "Remise en non payée"),
});
