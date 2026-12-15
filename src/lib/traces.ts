// CHIP7 — Traçabilité du tracé (procédure CHIP7-PROC-CMD-001, 11b) : base de tracés et recommande rapide.
// Pur (aucun accès base ni stockage) : utilisé par POST /api/commandes/[id]/recommander,
// GET /api/traces et la page « Base de tracés ».

import { cleStockageCommande, nomSansExtension, type ContexteStockageCommande, type TypeFichier } from "./fichiers";
import { STATUTS } from "./workflow";

/** Fichiers archivés d'un tracé (affichés dans la base de tracés, recopiés par une recommande). */
export const TYPES_TRACE: readonly TypeFichier[] = ["TRACE_CLIENT", "TRACE_CONVERTI", "FICHIER_MACHINE"];
/** Tracé de référence : une commande n'est recommandable que si elle en a au moins un. */
export const TYPES_TRACE_REFERENCE: readonly TypeFichier[] = ["TRACE_CLIENT", "TRACE_CONVERTI"];

/** Canaux proposés pour la recommande (mêmes valeurs que la réception, étape 1). */
export const CANAUX_RECOMMANDE = ["WhatsApp", "Email", "Téléphone", "Sur place"] as const;

/** Rôles autorisés à recommander (un administrateur passe toujours). */
export const ROLES_RECOMMANDE = ["administration", "gerant"] as const;

const estDe = (types: readonly string[], t: string) => types.includes(t);

/** La commande a au moins un tracé de référence (tracé client ou converti). */
export function aUnTrace(fichiers: readonly { type?: string | null }[]): boolean {
  return fichiers.some((f) => estDe(TYPES_TRACE_REFERENCE, f.type ?? ""));
}

/** Type du fichier dans la recommande : le tracé converti devient le tracé de référence fourni (cas A). */
export function typeDansRecommande(type: string): string {
  return type === "TRACE_CONVERTI" ? "TRACE_CLIENT" : type;
}

// ─────────────────────────── Copie des fichiers ───────────────────────────

export interface FichierSource {
  id: number;
  nomOriginal: string;
  cleStockage: string;
  taille: bigint | number;
  contentType: string | null;
  type: string;
}

export interface CopiePrevue {
  sourceId: number;
  sourceKey: string;
  destKey: string;
  nomOriginal: string;
  taille: bigint;
  contentType: string | null;
  type: string;
}

/** Extension d'un fichier (clé de stockage d'abord, puis nom d'origine) ; « dat » à défaut. */
export function extension(f: Pick<FichierSource, "cleStockage" | "nomOriginal">): string {
  for (const nom of [f.cleStockage.split("/").pop() ?? "", f.nomOriginal]) {
    const i = nom.lastIndexOf(".");
    if (i > 0 && i < nom.length - 1) return nom.slice(i + 1).toLowerCase();
  }
  return "dat";
}

/**
 * Fichiers à recopier dans la recommande (types TYPES_TRACE, dans l'ordre reçu) et leur nouvelle clé
 * `<client>/<date>/<commande>/<nom>-<suffixe>.<ext>` ; `contexte` décrit la commande destination et
 * `suffixe(i)` fournit la partie unique (horodatage + aléa).
 */
export function copiesPrevues(
  fichiers: readonly FichierSource[],
  contexte: ContexteStockageCommande,
  suffixe: (i: number) => string
): CopiePrevue[] {
  return fichiers
    .filter((f) => estDe(TYPES_TRACE, f.type))
    .map((f, i) => ({
      sourceId: f.id,
      sourceKey: f.cleStockage,
      destKey: cleStockageCommande(contexte, suffixe(i), extension(f), nomSansExtension(f.nomOriginal)),
      nomOriginal: f.nomOriginal,
      taille: BigInt(f.taille),
      contentType: f.contentType,
      type: typeDansRecommande(f.type),
    }));
}

// ─────────────────────────── Commande recommandée ───────────────────────────

/** Caractéristiques de la commande d'origine reprises telles quelles (Decimal/Float déjà en number). */
export interface CommandeOrigine {
  id: number;
  numeroCommande: string;
  clientId: number | null;
  nomFichier: string;
  typeCarton: string | null;
  typeMachine: string | null;
  longueurMm: number | null;
  largeurMm: number | null;
  surfaceM2: number | null;
  metrageCoupantMm: number;
  metrageRainantMm: number;
  metragePerforantMm: number;
  metrageMousseNoireMm: number;
  metrageMousseMm: number;
  effetMiroir: boolean;
  largeurContourMm: number;
  quantite: number;
  avecFacture: boolean;
}

/** Données de création de la recommande (hors identifiant et code commande, attribués par la route). */
export function donneesRecommande(
  o: CommandeOrigine,
  opts: { canalReception?: string | null; par?: string | null; maintenant: Date; avecFichiers: boolean }
) {
  return {
    clientId: o.clientId,
    commandeOrigineId: o.id,
    dateCommande: opts.maintenant,
    // Toute commande entre par l'étape 1 ; le devis est à refaire (prix non repris)
    statut: STATUTS.RECUE,
    origine: "APP",
    // Cas A : le tracé existe déjà
    typeEntree: "TRACE_FOURNI",
    canalReception: opts.canalReception?.trim() || null,
    recuPar: opts.par || null,
    saisiPar: opts.par || "Gérant",
    fichierRecu: opts.avecFichiers,
    nomFichier: o.nomFichier,
    typeCarton: o.typeCarton,
    typeMachine: o.typeMachine,
    longueurMm: o.longueurMm,
    largeurMm: o.largeurMm,
    surfaceM2: o.surfaceM2,
    metrageCoupantMm: o.metrageCoupantMm,
    metrageRainantMm: o.metrageRainantMm,
    metragePerforantMm: o.metragePerforantMm,
    metrageMousseNoireMm: o.metrageMousseNoireMm,
    metrageMousseMm: o.metrageMousseMm,
    effetMiroir: o.effetMiroir,
    largeurContourMm: o.largeurContourMm,
    quantite: Math.max(1, o.quantite || 1),
    avecFacture: o.avecFacture,
  };
}

/** Commentaire d'historique de la recommande. */
export function commentaireRecommande(codeOrigine: string, canal?: string | null): string {
  return `Recommande de ${codeOrigine}${canal?.trim() ? ` (${canal.trim()})` : ""}`;
}

// ─────────────────────────── Base de tracés ───────────────────────────

export interface FichierTrace {
  id: number;
  nom: string;
  type: string;
  taille: number;
  deposeLe: string;
}

export interface TraceCommande {
  commandeId: number;
  numeroCommande: string;
  clientId: number | null;
  clientNom: string | null;
  dateCommande: string;
  designation: string;
  longueurMm: number | null;
  largeurMm: number | null;
  typeCarton: string | null;
  typeMachine: string | null;
  statut: string;
  nbRecommandes: number;
  origine: { id: number; numeroCommande: string } | null;
  /** La commande a un tracé de référence (recommandable). */
  recommandable: boolean;
  fichiers: FichierTrace[];
}

const normaliser = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Filtre client (identifiant) et recherche libre (code, désignation, client, nom de fichier, carton, machine). */
export function filtrerTraces(
  lignes: readonly TraceCommande[],
  filtre: { client?: number | null; q?: string | null }
): TraceCommande[] {
  const q = normaliser(filtre.q);
  return lignes.filter((l) => {
    if (filtre.client && l.clientId !== filtre.client) return false;
    if (!q) return true;
    return [
      l.numeroCommande,
      l.designation,
      l.clientNom,
      l.typeCarton,
      l.typeMachine,
      ...l.fichiers.map((f) => f.nom),
    ].some((v) => normaliser(v).includes(q));
  });
}

/** Tri par client (ordre alphabétique, « sans client » en dernier) puis date de commande décroissante. */
export function trierTraces(lignes: readonly TraceCommande[]): TraceCommande[] {
  return [...lignes].sort((a, b) => {
    if (!a.clientNom !== !b.clientNom) return a.clientNom ? -1 : 1;
    const c = (a.clientNom ?? "").localeCompare(b.clientNom ?? "", "fr", { sensitivity: "base" });
    if (c !== 0) return c;
    // Homonymes : un client après l'autre (regroupement par identifiant)
    if (a.clientId !== b.clientId) return (a.clientId ?? 0) - (b.clientId ?? 0);
    const d = new Date(b.dateCommande).getTime() - new Date(a.dateCommande).getTime();
    return d !== 0 ? d : b.commandeId - a.commandeId;
  });
}

export interface GroupeClient {
  clientId: number | null;
  clientNom: string;
  commandes: TraceCommande[];
}

/** Regroupe des lignes déjà triées par client (ordre conservé). */
export function grouperParClient(lignes: readonly TraceCommande[]): GroupeClient[] {
  const groupes: GroupeClient[] = [];
  for (const l of lignes) {
    const dernier = groupes[groupes.length - 1];
    if (dernier && dernier.clientId === l.clientId) dernier.commandes.push(l);
    else groupes.push({ clientId: l.clientId, clientNom: l.clientNom ?? "Sans client", commandes: [l] });
  }
  return groupes;
}

/** Clients présents dans la base de tracés (pour le filtre), triés par nom. */
export function clientsDesTraces(lignes: readonly TraceCommande[]): { id: number; nom: string }[] {
  const vus = new Map<number, string>();
  for (const l of lignes) if (l.clientId !== null && !vus.has(l.clientId)) vus.set(l.clientId, l.clientNom ?? "");
  return [...vus.entries()]
    .map(([id, nom]) => ({ id, nom }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr", { sensitivity: "base" }));
}
