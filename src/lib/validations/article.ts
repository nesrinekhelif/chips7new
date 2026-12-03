import { z } from "zod";
import { booleen, booleenOuAbsent, nombre, objet, saisieNombre, texte, texteFacultatif } from "./commun";

// Corps de POST /api/articles et PUT /api/articles/[id] (catalogue et stock).
// Le type de calcul reste un texte libre (surface, lineaire, forfait… : cf. devis).

const DESIGNATION_OBLIGATOIRE = "La désignation est obligatoire";

const designation = z
  .string({ invalid_type_error: DESIGNATION_OBLIGATOIRE, required_error: DESIGNATION_OBLIGATOIRE })
  .trim()
  .min(1, DESIGNATION_OBLIGATOIRE);

const prixUnitaire = nombre("Prix unitaire").min(0, "Prix unitaire : montant négatif refusé");
const seuilAlerte = nombre("Seuil d'alerte").min(0, "Seuil d'alerte : valeur négative refusée");

/** Composition d'un article composé (contrôles métier : lib/articles-composes). */
const composants = z
  .array(
    z.object({
      composantId: z.coerce.number({ invalid_type_error: "Composant invalide" }).int().positive("Composant invalide"),
      quantite: z.coerce.number({ invalid_type_error: "Quantité de composant invalide" }).finite(),
    }),
    { invalid_type_error: "Composants : liste attendue" }
  )
  .optional();

/** Création : désignation obligatoire ; valeurs par défaut du formulaire pour le reste. */
export const articleCreationSchema = objet({
  designation,
  typeCalcul: texte("Type de calcul")
    .nullish()
    .transform((v) => v?.trim() || "surface"),
  prixUnitaire: saisieNombre(prixUnitaire.nullish().transform((v) => v ?? 0)),
  actif: booleen("Actif")
    .nullish()
    .transform((v) => v !== false),
  suiviStock: booleen("Suivi de stock")
    .nullish()
    .transform((v) => Boolean(v)),
  quantiteDisponible: saisieNombre(
    nombre("Quantité disponible")
      .nullish()
      .transform((v) => v ?? 0)
  ),
  // Absent / "" / 0 : pas de seuil
  seuilAlerte: saisieNombre(seuilAlerte.nullish().transform((v) => v || null)),
  // Article composé : son prix est calculé depuis `composants` (le prix saisi est ignoré)
  compose: booleen("Article composé")
    .nullish()
    .transform((v) => Boolean(v)),
  composants,
});

/** Modification : seuls les champs présents sont modifiés (absent = inchangé). */
export const articleUpdateSchema = objet({
  // null : inchangé
  designation: designation.nullish().transform((v) => v ?? undefined),
  // "" / null : inchangé
  typeCalcul: texte("Type de calcul")
    .nullish()
    .transform((v) => v?.trim() || undefined),
  // "" / null → 0
  prixUnitaire: saisieNombre(
    prixUnitaire
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? undefined : v ?? 0))
  ),
  actif: booleenOuAbsent("Actif"),
  suiviStock: booleenOuAbsent("Suivi de stock"),
  // "" / null / 0 : pas de seuil
  seuilAlerte: saisieNombre(
    seuilAlerte
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? undefined : v || null))
  ),
  // Ajustement de stock ("" / null → 0) : un mouvement est créé si la quantité change
  quantiteDisponible: saisieNombre(
    nombre("Quantité disponible")
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? undefined : v ?? 0))
  ),
  motifMouvement: texteFacultatif("Motif du mouvement"),
  compose: booleenOuAbsent("Article composé"),
  composants,
});
