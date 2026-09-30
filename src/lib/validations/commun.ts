import { z } from "zod";

// Briques communes aux schémas zod des routes d'écriture (src/app/api).
// Messages en français ; les formulaires envoient souvent les nombres sous forme de texte
// ("12,5", "") : ils sont convertis avant validation.
// Convention : un champ absent du corps reste absent du résultat (undefined = « ne pas modifier »).

export const CORPS_INVALIDE = "Corps de requête invalide : objet attendu";

/** Corps JSON : un objet (ni tableau, ni null). Les clés inconnues sont ignorées. */
export const objet = <T extends z.ZodRawShape>(champs: T) =>
  z.object(champs, { invalid_type_error: CORPS_INVALIDE, required_error: CORPS_INVALIDE });

/** "" / espaces → null ; "12,5" → 12.5 ; toute autre valeur est laissée telle quelle. */
export function versNombre(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const s = v.trim();
  if (s === "") return null;
  const n = Number(s.replace(",", "."));
  return Number.isNaN(n) ? v : n;
}

/** Applique `versNombre` avant le schéma : `saisieNombre(nombre("Prix").nullable().optional())`. */
export const saisieNombre = <S extends z.ZodTypeAny>(schema: S) => z.preprocess(versNombre, schema);

/** Nombre fini. */
export const nombre = (label: string) =>
  z
    .number({ invalid_type_error: `${label} : nombre attendu`, required_error: `${label} : valeur obligatoire` })
    .finite(`${label} : nombre attendu`);

/** Nombre entier. */
export const entier = (label: string) => nombre(label).int(`${label} : nombre entier attendu`);

export const texte = (label: string) =>
  z.string({ invalid_type_error: `${label} : texte attendu`, required_error: `${label} : valeur obligatoire` });

export const booleen = (label: string) =>
  z.boolean({ invalid_type_error: `${label} : oui / non attendu`, required_error: `${label} : valeur obligatoire` });

/** Texte facultatif enregistré tel quel : absent → absent ; "" / null → null. */
export const texteOuNull = (label: string) =>
  texte(label)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null));

/** Texte facultatif passé à une fonction : absent / "" / null → undefined. */
export const texteFacultatif = (label: string) =>
  texte(label)
    .nullish()
    .transform((v) => v || undefined);

/** Oui / non facultatif : absent → absent ; null → false. */
export const booleenOuAbsent = (label: string) =>
  booleen(label)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : Boolean(v)));

/** Date facultative ("AAAA-MM-JJ", ISO ou horodatage) : absent / "" / null → absent ; illisible → erreur. */
export const dateFacultative = (label: string) =>
  z.preprocess(
    (v) => (!v ? undefined : typeof v === "string" || typeof v === "number" ? new Date(v) : v),
    z.date({ errorMap: () => ({ message: `${label} invalide` }) }).optional()
  );
