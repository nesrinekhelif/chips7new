// CHIP7 — Bons de livraison groupés : une ou plusieurs commandes d'un même client sur un bon (BL 00001/26).
// Pur (aucun accès base) : règles, état du bon et formats API. Écriture : lib/bons-livraison-serveur.
//
// Le bon remplace l'action « Émettre le bon de livraison » de la fiche (décision du 2026-10-04).
// Chaque commande du bon reçoit son document BL (documents_commande, même numéro) : facture, CA,
// panneau Documents et clôture continuent de lire « le BL actif de la commande ».

import { STATUTS, auStadeDevis, type Statut } from "./workflow";

export const MODES_RECEPTION = ["RETRAIT", "LIVRAISON"] as const;
export type ModeReception = (typeof MODES_RECEPTION)[number];

/** Statuts d'une commande qu'on peut mettre sur un bon (pas encore remise au livreur ni livrée). */
export const STATUTS_LIVRABLES: Statut[] = [
  STATUTS.CONFIRMEE,
  STATUTS.EN_PRODUCTION,
  STATUTS.PRETE_LIVRAISON,
  STATUTS.BL_EMIS,
];

/** Commande proposée pour un nouveau bon : confirmée, pas encore partie, sans BL actif. */
export function commandeLivrable(c: {
  statut: string;
  dateConfirmation?: Date | string | null;
  origine?: string;
  blActif: boolean;
}): boolean {
  return (
    !c.blActif &&
    (STATUTS_LIVRABLES as string[]).includes(c.statut) &&
    !auStadeDevis({ statut: c.statut, dateConfirmation: c.dateConfirmation, origine: c.origine })
  );
}

export const ETATS_BON = {
  EMIS: "Émis",
  CHEZ_LIVREUR: "Chez le livreur",
  LIVRE: "Livré",
  ANNULE: "Annulé",
} as const;
export type EtatBon = (typeof ETATS_BON)[keyof typeof ETATS_BON];

export const ETAT_BON_BADGE: Record<EtatBon, string> = {
  [ETATS_BON.EMIS]: "badge-system",
  [ETATS_BON.CHEZ_LIVREUR]: "badge-warning",
  [ETATS_BON.LIVRE]: "badge-success",
  [ETATS_BON.ANNULE]: "badge-danger",
};

type DateLike = Date | string | null | undefined;

export function etatBon(b: { annuleLe?: DateLike; livreLe?: DateLike; expedieLe?: DateLike }): EtatBon {
  if (b.annuleLe) return ETATS_BON.ANNULE;
  if (b.livreLe) return ETATS_BON.LIVRE;
  if (b.expedieLe) return ETATS_BON.CHEZ_LIVREUR;
  return ETATS_BON.EMIS;
}

/** Actions sur un bon, selon son état et son mode. */
export type ActionBon = "expedier" | "livrer" | "annuler";

export function actionsBon(b: { etat: EtatBon; modeReception: string }): ActionBon[] {
  if (b.etat === ETATS_BON.EMIS) return b.modeReception === "LIVRAISON" ? ["expedier", "livrer", "annuler"] : ["livrer", "annuler"];
  if (b.etat === ETATS_BON.CHEZ_LIVREUR) return ["livrer", "annuler"];
  return [];
}

/** Statut de chaque commande après une action sur le bon. */
export const STATUT_APRES: Record<"creer" | ActionBon, Statut | null> = {
  creer: STATUTS.BL_EMIS,
  expedier: STATUTS.EXPEDIEE,
  livrer: STATUTS.LIVREE,
  // Annulation : retour à « Prête pour livraison » pour les commandes encore « BL émis » ou « Expédiée »
  annuler: STATUTS.PRETE_LIVRAISON,
};

// ─────────────────────────── Formats API ───────────────────────────

export interface LigneBonDTO {
  commandeId: number;
  numeroCommande: string;
  designation: string;
  quantite: number;
  statut: string;
  /** Document BL de la commande (impression unitaire, panneau Documents). */
  documentId: number;
}

export interface BonLivraisonDTO {
  id: number;
  numero: string;
  client: { id: number; nom: string } | null;
  modeReception: string;
  adresseLivraison: string | null;
  observation: string | null;
  emisLe: string;
  emisPar: string | null;
  livreurNom: string | null;
  creneau: string | null;
  expedieLe: string | null;
  livreLe: string | null;
  recuParNom: string | null;
  annuleLe: string | null;
  motifAnnulation: string | null;
  etat: EtatBon;
  lignes: LigneBonDTO[];
}

/** Commande proposée à la création d'un bon (GET /api/bons-livraison/livrables). */
export interface CommandeLivrableDTO {
  id: number;
  numeroCommande: string;
  nomFichier: string;
  quantite: number;
  statut: string;
  clientId: number | null;
  clientNom: string | null;
  clientAdresse: string | null;
  modeReception: string | null;
  adresseLivraison: string | null;
}
