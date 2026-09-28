// CHIP7 — Types des fichiers d'une commande (table commande_fichiers, colonne `type`).
// Pur (aucun accès base) : partagé client / serveur, lu par les conditions de lib/workflow.

export const TYPES_FICHIER = [
  "TRACE_CLIENT",
  "MODELE",
  "TRACE_CONVERTI",
  "FICHIER_MACHINE",
  "PREUVE_CONFIRMATION",
  "BL_SIGNE",
  "PREUVE_LIVRAISON",
  "AUTRE",
] as const;

export type TypeFichier = (typeof TYPES_FICHIER)[number];

export const TYPE_FICHIER_LABELS: Record<TypeFichier, string> = {
  TRACE_CLIENT: "Tracé fourni par le client",
  MODELE: "Modèle / dessin / photo",
  TRACE_CONVERTI: "Tracé converti par le technique",
  FICHIER_MACHINE: "Fichier de production — format machine",
  PREUVE_CONFIRMATION: "Preuve de confirmation client",
  BL_SIGNE: "Bon de livraison signé",
  PREUVE_LIVRAISON: "Preuve de livraison : photo, accusé",
  AUTRE: "Autre",
};

export function estTypeFichier(v: unknown): v is TypeFichier {
  return typeof v === "string" && (TYPES_FICHIER as readonly string[]).includes(v);
}

/** Libellé d'un type (type inconnu : affiché tel quel). */
export function libelleTypeFichier(v: string | null | undefined): string {
  return estTypeFichier(v) ? TYPE_FICHIER_LABELS[v] : String(v ?? TYPE_FICHIER_LABELS.AUTRE);
}
