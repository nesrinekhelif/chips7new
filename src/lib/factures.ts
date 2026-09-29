// CHIP7 — Factures (commandes « avec facture ») : instantané figé à l'émission et formats API.
// Pur (aucun accès base). L'écriture se fait dans la transaction des actions (lib/factures-serveur).

import { arrondi2, totalLigne } from "./devis";
import type { DocumentDTO } from "./documents";

// ─────────────────────────── Instantané ───────────────────────────

export interface LigneFacture {
  designation: string;
  typeCalcul: string;
  quantite: number;
  /** Prix unitaire HT facturé (coefficient du devis appliqué). */
  prixUnitaire: number;
  totalLigne: number;
}

export interface DonneesFacture {
  numero: string;
  /** ISO 8601. */
  dateEmission: string;
  emisPar: string | null;
  /** Références CMD / DEV / BL. */
  codeCommande: string;
  numeroDevis: string | null;
  numeroBL: string | null;
  entreprise: {
    raisonSociale: string;
    adresse: string | null;
    telephone: string | null;
    email: string | null;
    identifiantFiscal: string | null;
  };
  client: { nom: string | null; adresse: string | null; telephone: string | null; email: string | null };
  designation: string;
  lignes: LigneFacture[];
  devise: string;
  montantHt: number;
  tauxTva: number;
  montantTva: number;
  montantTtc: number;
  conditionsPaiement: string | null;
}

export interface SourceFacture {
  numeroCommande: string;
  nomFichier: string;
  numeroBL: string | null;
  entreprise: DonneesFacture["entreprise"];
  devise: string;
  client: { nom: string; adresse: string | null; telephone: string | null; email: string | null } | null;
  devis: {
    numeroDevis: string;
    coefficient: number;
    montantHt: number;
    tauxTva: number;
    montantTva: number;
    montantTtc: number;
    conditionsPaiement: string | null;
    lignes: { designation: string; typeCalcul: string; quantite: number; prixUnitaire: number }[];
  };
}

export const LIBELLE_ARRONDI = "Ajustement d'arrondi";

/**
 * Lignes facturées : le coefficient du devis est intégré au prix unitaire.
 * Si l'arrondi des lignes s'écarte du HT du devis, une ligne d'ajustement rétablit le total.
 */
export function lignesFacture(
  lignes: SourceFacture["devis"]["lignes"],
  coefficient: number,
  montantHt: number
): LigneFacture[] {
  const coef = Number.isFinite(coefficient) && coefficient > 0 ? coefficient : 1;
  const res: LigneFacture[] = lignes.map((l) => {
    const pu = arrondi2(Number(l.prixUnitaire) * coef);
    return {
      designation: l.designation,
      typeCalcul: l.typeCalcul,
      quantite: Number(l.quantite),
      prixUnitaire: pu,
      totalLigne: totalLigne(l.quantite, pu),
    };
  });
  const ecart = arrondi2(montantHt - res.reduce((s, l) => s + l.totalLigne, 0));
  if (res.length > 0 && ecart !== 0) {
    res.push({ designation: LIBELLE_ARRONDI, typeCalcul: "forfait", quantite: 1, prixUnitaire: ecart, totalLigne: ecart });
  }
  return res;
}

export function instantaneFacture(
  src: SourceFacture,
  em: { numero: string; le: Date; par: string | null }
): DonneesFacture {
  const d = src.devis;
  return {
    numero: em.numero,
    dateEmission: em.le.toISOString(),
    emisPar: em.par,
    codeCommande: src.numeroCommande,
    numeroDevis: d.numeroDevis,
    numeroBL: src.numeroBL,
    entreprise: src.entreprise,
    client: {
      nom: src.client?.nom ?? null,
      adresse: src.client?.adresse ?? null,
      telephone: src.client?.telephone ?? null,
      email: src.client?.email ?? null,
    },
    designation: src.nomFichier,
    lignes: lignesFacture(d.lignes, d.coefficient, d.montantHt),
    devise: src.devise,
    montantHt: arrondi2(d.montantHt),
    tauxTva: d.tauxTva,
    montantTva: arrondi2(d.montantTva),
    montantTtc: arrondi2(d.montantTtc),
    conditionsPaiement: d.conditionsPaiement,
  };
}

// ─────────────────────────── Formats API ───────────────────────────

export interface FactureDTO {
  id: number;
  numero: string;
  actif: boolean;
  /** ISO 8601. */
  dateEmission: string;
  emisPar: string | null;
  devisId: number | null;
  blNumero: string | null;
  montantHt: number;
  tauxTva: number;
  montantTva: number;
  montantTtc: number;
  annuleeLe: string | null;
  annuleePar: string | null;
  motifAnnulation: string | null;
  donnees: DonneesFacture;
}

/** Ligne `factures` telle que lue par Prisma (décimaux acceptés sous toute forme numérique). */
export interface LigneFactureBase {
  id: number;
  numero: string;
  dateEmission: Date;
  emisPar: string | null;
  devisId: number | null;
  blNumero: string | null;
  montantHt: unknown;
  tauxTva: number;
  montantTva: unknown;
  montantTtc: unknown;
  donnees: unknown;
  annuleeLe: Date | null;
  annuleePar: string | null;
  motifAnnulation: string | null;
}

export function versFactureDTO(f: LigneFactureBase): FactureDTO {
  return {
    id: f.id,
    numero: f.numero,
    actif: f.annuleeLe === null,
    dateEmission: f.dateEmission.toISOString(),
    emisPar: f.emisPar,
    devisId: f.devisId,
    blNumero: f.blNumero,
    montantHt: Number(f.montantHt),
    tauxTva: f.tauxTva,
    montantTva: Number(f.montantTva),
    montantTtc: Number(f.montantTtc),
    annuleeLe: f.annuleeLe ? f.annuleeLe.toISOString() : null,
    annuleePar: f.annuleePar,
    motifAnnulation: f.motifAnnulation,
    donnees: f.donnees as DonneesFacture,
  };
}

/**
 * Facture au format DocumentDTO (panneau Documents, type « FAC ») : `donnees` = instantané (montants compris).
 * `version` = rang de la facture pour la commande (1 = première émise).
 */
export function factureVersDocument(f: LigneFactureBase, version: number): DocumentDTO {
  const dto = versFactureDTO(f);
  return {
    id: dto.id,
    type: "FAC",
    numero: dto.numero,
    version,
    actif: dto.actif,
    emisLe: dto.dateEmission,
    emisPar: dto.emisPar,
    annuleLe: dto.annuleeLe,
    motifAnnulation: dto.motifAnnulation,
    donnees: {
      ...dto.donnees,
      montantHt: dto.montantHt,
      tauxTva: dto.tauxTva,
      montantTva: dto.montantTva,
      montantTtc: dto.montantTtc,
    },
  };
}
