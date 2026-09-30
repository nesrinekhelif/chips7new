import { z } from "zod";
import { rolesValides } from "../workflow";
import { booleen, booleenOuAbsent, objet, texte, texteOuNull } from "./commun";

// Corps de POST /api/utilisateurs et PUT /api/utilisateurs/[id].
// `role` = accès à l'application : « admin » donne tous les droits, toute autre valeur vaut « user »
// (texte libre, comme avant : la valeur d'un compte existant n'est jamais refusée à la modification).
// `roles` = rôles métier de la procédure (lib/workflow) : les rôles inconnus sont écartés (rolesValides).

const IDENTIFIANTS_REQUIS = "Nom d'utilisateur et mot de passe requis";

const rolesMetier = z.array(z.unknown(), { invalid_type_error: "Rôles métier : liste attendue" });

export const utilisateurCreationSchema = objet({
  // Sans espaces autour : la connexion compare le nom saisi sans espaces (lib/auth)
  username: z
    .string({ required_error: IDENTIFIANTS_REQUIS, invalid_type_error: IDENTIFIANTS_REQUIS })
    .trim()
    .min(1, IDENTIFIANTS_REQUIS),
  password: z
    .string({ required_error: IDENTIFIANTS_REQUIS, invalid_type_error: IDENTIFIANTS_REQUIS })
    .min(1, IDENTIFIANTS_REQUIS),
  nom: texte("Nom")
    .nullish()
    .transform((v) => v || null),
  // Absent / "" → user
  role: texte("Accès")
    .nullish()
    .transform((v) => v || "user"),
  roles: rolesMetier.nullish().transform((v) => rolesValides(v)),
  actif: booleen("Actif")
    .nullish()
    .transform((v) => v !== false),
});

/** Modification : seuls les champs présents sont modifiés ; mot de passe vide = conservé. */
export const utilisateurUpdateSchema = objet({
  nom: texteOuNull("Nom"),
  role: texte("Accès").min(1, "Accès : valeur obligatoire").optional(),
  roles: rolesMetier
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : rolesValides(v))),
  actif: booleenOuAbsent("Actif"),
  password: texte("Mot de passe")
    .nullish()
    .transform((v) => v || undefined),
});
