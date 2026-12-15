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

export interface ContexteStockageCommande {
  commandeId: number;
  numeroCommande?: string | null;
  dateCommande: Date | string;
  clientId?: number | null;
  clientNom?: string | null;
  /** Slug figé du client (clients.slug_stockage) : le dossier reste stable si le client est renommé. */
  clientSlug?: string | null;
}

/** Transforme un texte en segment sûr pour une clé S3/MinIO (ASCII, sans slash ni accents). */
export function segmentSlug(valeur: string): string {
  return valeur
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Slug d'un nom de client, figé à sa création (`client` si le nom n'a aucun caractère exploitable). */
export function slugClient(nom: string | null | undefined): string {
  return segmentSlug(nom ?? "") || "client";
}

/** Nom de fichier sans sa dernière extension. */
export function nomSansExtension(nom: string): string {
  const base = nom.split(/[/\\]/).pop() ?? nom;
  const i = base.lastIndexOf(".");
  return i > 0 ? base.slice(0, i) : base;
}

/** Dossier MinIO d'une commande : `<client>/<YYYY-MM-DD>/<commande>`. */
export function dossierStockageCommande(ctx: ContexteStockageCommande): string {
  // Slug figé s'il est fourni (client renommé), sinon slug courant du nom, sinon `client-<id>`.
  const nomSlug = segmentSlug(ctx.clientSlug ?? ctx.clientNom ?? "");
  const clientSegment = ctx.clientId == null ? nomSlug || "sans-client" : `${nomSlug || "client"}-${ctx.clientId}`;

  const d = ctx.dateCommande instanceof Date ? ctx.dateCommande : new Date(ctx.dateCommande);
  const dateSegment = Number.isNaN(d.getTime()) ? "date-inconnue" : d.toISOString().slice(0, 10);

  const cmdSlug = segmentSlug(ctx.numeroCommande ?? "");
  const commandeSegment = cmdSlug || `commande-${ctx.commandeId}`;

  return `${clientSegment}/${dateSegment}/${commandeSegment}`;
}

/** Clé complète d'un objet MinIO : `<client>/<YYYY-MM-DD>/<commande>/<nom>-<suffixe>.<ext>`. */
export function cleStockageCommande(
  ctx: ContexteStockageCommande,
  suffixe: string,
  ext: string,
  nomBase?: string
): string {
  const dossier = dossierStockageCommande(ctx);
  const baseSlug = nomBase ? segmentSlug(nomBase) : "";
  const extPropre = segmentSlug(ext) || "dat";
  const nomObjet = baseSlug ? `${baseSlug}-${suffixe}` : suffixe;
  return `${dossier}/${nomObjet}.${extPropre}`;
}
