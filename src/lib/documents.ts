// CHIP7 — Documents figés d'une commande : ordre de production (OP) et bon de livraison (BL).
// Pur (aucun accès base) : numéros, instantanés (modèles §5.3 / §5.4 de la procédure) et formats API.
// L'écriture en base se fait dans la transaction des actions (lib/documents-serveur).

import type { DonneesFacture } from "./factures";
import { estCasB } from "./workflow";

export const TYPES_DOCUMENT = ["OP", "BL"] as const;
export type TypeDocument = (typeof TYPES_DOCUMENT)[number];

/** Types affichés dans le panneau Documents : OP, BL et factures (FAC, table `factures`, lib/factures). */
export type TypeDocumentAffiche = TypeDocument | "FAC";

export const TYPE_DOCUMENT_LABELS: Record<TypeDocumentAffiche, string> = {
  OP: "Ordre de production",
  BL: "Bon de livraison",
  FAC: "Facture",
};

export function estTypeDocument(v: unknown): v is TypeDocument {
  return typeof v === "string" && (TYPES_DOCUMENT as readonly string[]).includes(v);
}

/** OP 01545/26, puis OP 01545/26 v2 après réémission (même convention que numeroDevis). */
export function numeroDocumentVersion(type: TypeDocument, code: string, version = 1): string {
  const base = `${type} ${code}`;
  return version > 1 ? `${base} v${version}` : base;
}

/** Version suivante pour ce type (annulées comprises) : 1 si aucun document. */
export function prochaineVersion(existants: { type: string; version: number }[], type: TypeDocument): number {
  return existants.filter((d) => d.type === type).reduce((m, d) => Math.max(m, d.version), 0) + 1;
}

// ─────────────────────────── Instantanés ───────────────────────────

export interface DonneesOP {
  numero: string;
  codeCommande: string;
  /** ISO 8601. */
  dateLancement: string;
  lancePar: string | null;
  client: { nom: string | null; telephone: string | null };
  designation: string;
  /** Nom du dernier fichier FICHIER_MACHINE déposé. */
  fichierMachine: string | null;
  dimensions: { longueurMm: number | null; largeurMm: number | null; surfaceM2: number | null };
  typeMachine: string | null;
  typeCarton: string | null;
  typeLame: string | null;
  matiereSupport: string | null;
  effetMiroir: boolean;
  largeurContourMm: number;
  metrages: { coupantMm: number; rainantMm: number; perforantMm: number; mousseNoireMm: number; mousseMm: number };
  quantite: number;
  delaiProductionJ: number | null;
  casB: boolean;
  observation: string | null;
}

export interface DonneesBL {
  numero: string;
  codeCommande: string;
  /** Devis « Accepté » courant, sinon null. */
  numeroDevis: string | null;
  /** ISO 8601. */
  dateEmission: string;
  emisPar: string | null;
  client: { nom: string | null; adresse: string | null; telephone: string | null };
  adresseLivraison: string | null;
  designation: string;
  /** Code commande gravé / étiqueté sur la forme. */
  identification: string;
  quantite: number;
  modeReception: string | null;
}

/** Données lues pour construire un instantané (champs de `Commande` + compléments). */
export interface SourceDocument {
  numeroCommande: string;
  nomFichier: string;
  typeEntree: string;
  quantite: number;
  typeMachine: string | null;
  typeCarton: string | null;
  typeLame: string | null;
  matiereSupport: string | null;
  effetMiroir: boolean;
  largeurContourMm: number;
  longueurMm: number | null;
  largeurMm: number | null;
  surfaceM2: number | null;
  metrageCoupantMm: number;
  metrageRainantMm: number;
  metragePerforantMm: number;
  metrageMousseNoireMm: number;
  metrageMousseMm: number;
  delaiProductionJ: number | null;
  observation: string | null;
  modeReception: string | null;
  adresseLivraison: string | null;
  client: { nom: string; telephone: string | null; adresse: string | null } | null;
  fichierMachine: string | null;
  numeroDevisAccepte: string | null;
}

export interface Emission {
  numero: string;
  le: Date;
  par: string | null;
}

export function instantaneOP(src: SourceDocument, em: Emission): DonneesOP {
  return {
    numero: em.numero,
    codeCommande: src.numeroCommande,
    dateLancement: em.le.toISOString(),
    lancePar: em.par,
    client: { nom: src.client?.nom ?? null, telephone: src.client?.telephone ?? null },
    designation: src.nomFichier,
    fichierMachine: src.fichierMachine,
    dimensions: { longueurMm: src.longueurMm, largeurMm: src.largeurMm, surfaceM2: src.surfaceM2 },
    typeMachine: src.typeMachine,
    typeCarton: src.typeCarton,
    typeLame: src.typeLame,
    matiereSupport: src.matiereSupport,
    effetMiroir: src.effetMiroir,
    largeurContourMm: src.largeurContourMm,
    metrages: {
      coupantMm: src.metrageCoupantMm,
      rainantMm: src.metrageRainantMm,
      perforantMm: src.metragePerforantMm,
      mousseNoireMm: src.metrageMousseNoireMm,
      mousseMm: src.metrageMousseMm,
    },
    quantite: src.quantite,
    delaiProductionJ: src.delaiProductionJ,
    casB: estCasB(src),
    observation: src.observation,
  };
}

export function instantaneBL(src: SourceDocument, em: Emission): DonneesBL {
  return {
    numero: em.numero,
    codeCommande: src.numeroCommande,
    numeroDevis: src.numeroDevisAccepte,
    dateEmission: em.le.toISOString(),
    emisPar: em.par,
    client: {
      nom: src.client?.nom ?? null,
      adresse: src.client?.adresse ?? null,
      telephone: src.client?.telephone ?? null,
    },
    adresseLivraison: src.adresseLivraison,
    designation: src.nomFichier,
    identification: src.numeroCommande,
    quantite: src.quantite,
    modeReception: src.modeReception,
  };
}

export function instantane(type: TypeDocument, src: SourceDocument, em: Emission): DonneesOP | DonneesBL {
  return type === "OP" ? instantaneOP(src, em) : instantaneBL(src, em);
}

// ─────────────────────────── Tentatives de livraison ───────────────────────────

export const RESULTATS_TENTATIVE = ["LIVREE", "ECHEC"] as const;
export type ResultatTentative = (typeof RESULTATS_TENTATIVE)[number];

export const RESULTAT_TENTATIVE_LABELS: Record<ResultatTentative, string> = {
  LIVREE: "Livrée",
  ECHEC: "Échec",
};

// ─────────────────────────── Formats API ───────────────────────────
// GET /api/commandes/[id]/documents → { documents: DocumentDTO[], tentatives: TentativeDTO[] } (récents d'abord)
// Les factures y figurent avec type « FAC » (id de la table `factures` : clé d'affichage = type + id).

export interface DocumentDTO {
  id: number;
  type: TypeDocumentAffiche;
  numero: string;
  version: number;
  actif: boolean;
  emisLe: string;
  emisPar: string | null;
  annuleLe: string | null;
  motifAnnulation: string | null;
  donnees: DonneesOP | DonneesBL | DonneesFacture;
}

export interface TentativeDTO {
  id: number;
  livreurNom: string;
  creneau: string | null;
  consignes: string | null;
  priseEnChargeLe: string;
  resultat: ResultatTentative | null;
  resultatLe: string | null;
  motif: string | null;
  recuParNom: string | null;
  saisiPar: string | null;
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export function versDocumentDTO(d: {
  id: number;
  type: string;
  numero: string;
  version: number;
  donnees: unknown;
  emisLe: Date;
  emisPar: string | null;
  annuleLe: Date | null;
  motifAnnulation: string | null;
}): DocumentDTO {
  return {
    id: d.id,
    type: d.type as TypeDocument,
    numero: d.numero,
    version: d.version,
    actif: d.annuleLe === null,
    emisLe: d.emisLe.toISOString(),
    emisPar: d.emisPar,
    annuleLe: iso(d.annuleLe),
    motifAnnulation: d.motifAnnulation,
    donnees: d.donnees as DonneesOP | DonneesBL,
  };
}

export function versTentativeDTO(t: {
  id: number;
  livreurNom: string;
  creneau: string | null;
  consignes: string | null;
  priseEnChargeLe: Date;
  resultat: string | null;
  resultatLe: Date | null;
  motif: string | null;
  recuParNom: string | null;
  saisiPar: string | null;
}): TentativeDTO {
  return {
    id: t.id,
    livreurNom: t.livreurNom,
    creneau: t.creneau,
    consignes: t.consignes,
    priseEnChargeLe: t.priseEnChargeLe.toISOString(),
    resultat: (t.resultat as ResultatTentative | null) ?? null,
    resultatLe: iso(t.resultatLe),
    motif: t.motif,
    recuParNom: t.recuParNom,
    saisiPar: t.saisiPar,
  };
}
