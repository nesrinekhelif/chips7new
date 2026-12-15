// Commercial (onglet du Pipeline) : de la demande reçue à la commande confirmée, par le devis.
import { DEVIS } from "./devis";
import { STATUTS } from "./workflow";

export const COLONNES = [
  { id: "chiffrer", titre: "À chiffrer", aide: "Accusé de réception, puis devis à préparer et soumettre" },
  { id: "validation", titre: "Validation du gérant", aide: "Devis soumis : valider ou demander un ajustement" },
  { id: "envoi", titre: "À envoyer", aide: "Devis validé : l'envoyer au client" },
  { id: "envoye", titre: "Devis envoyé", aide: "Réponse du client : confirmation, négociation ou refus" },
  { id: "confirmee", titre: "Confirmées", aide: "Confirmées ces 7 derniers jours, passées au service technique" },
] as const;
export type Colonne = (typeof COLONNES)[number]["id"];

/** Les confirmées restent visibles une semaine. */
export const JOURS_CONFIRMEES = 7;

/** Colonne d'une commande (null : hors du suivi commercial). */
export function colonneDe(c: { statut: string; devisStatut: string | null }): Colonne | null {
  if (c.statut === STATUTS.DEVIS_ENVOYE) return "envoye";
  if (c.statut === STATUTS.CONFIRMEE) return "confirmee";
  if (c.statut !== STATUTS.RECUE) return null;
  if (c.devisStatut === DEVIS.SOUMIS) return "validation";
  if (c.devisStatut === DEVIS.VALIDE) return "envoi";
  return "chiffrer";
}

const SUITE: Record<string, string> = {
  "chiffrer>validation": "soumettre_devis",
  "validation>envoi": "valider_devis",
  "validation>chiffrer": "ajuster_devis",
  "envoi>envoye": "envoyer_devis",
  "envoye>confirmee": "confirmer",
  "envoye>chiffrer": "negocier",
};

/** Action de la procédure déclenchée par un glisser de `de` vers `vers` (null : déplacement refusé). */
export const actionDuDeplacement = (de: Colonne, vers: Colonne): string | null => SUITE[`${de}>${vers}`] ?? null;
