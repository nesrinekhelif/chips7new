import { dateFacultative, objet, texte } from "./commun";

// Corps de POST /api/clients/[id]/interactions (journal des échanges avec un client).

export const interactionSchema = objet({
  // Absent / "" → Appel
  typeInteraction: texte("Type d'échange")
    .nullish()
    .transform((v) => v || "Appel"),
  objet: texte("Objet")
    .nullish()
    .transform((v) => v || null),
  contenu: texte("Contenu")
    .nullish()
    .transform((v) => v || null),
  // Absent / "" : l'utilisateur connecté (route)
  collaborateur: texte("Collaborateur")
    .nullish()
    .transform((v) => v || undefined),
  // Absente / "" : maintenant (route)
  dateInteraction: dateFacultative("Date de l'échange"),
});
