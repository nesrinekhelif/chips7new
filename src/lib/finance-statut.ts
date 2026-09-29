// CHIP7 — Suivi financier d'une commande (procédure §11c, rapprochement §6) :
// statut financier, rapprochement devis / commande / facture / encaissé, acompte.
// Pur (aucun accès base) pour être testable et partagé client / serveur.
// Import de type seulement depuis lib/workflow : pas de dépendance circulaire (workflow utilise `rapprochement`).

import { arrondi2 } from "./devis";
import type { Statut } from "./workflow";

export const STATUTS_FINANCIERS = {
  EN_ATTENTE_CONFIRMATION: "En attente de confirmation",
  ACOMPTE: "Acompte encaissé",
  EN_ATTENTE_REGLEMENT: "En attente de règlement",
  FACTUREE: "Facturée — en attente de règlement",
  SOLDEE: "Soldée",
  CLOTUREE: "Clôturée — soldée",
  ANNULEE: "Annulée",
} as const;

export type StatutFinancier = (typeof STATUTS_FINANCIERS)[keyof typeof STATUTS_FINANCIERS];

export const LISTE_STATUTS_FINANCIERS: StatutFinancier[] = Object.values(STATUTS_FINANCIERS);

// Statuts de commande utiles ici (typés : une faute de frappe ne compile pas)
const RECUE: Statut = "Reçue";
const DEVIS_ENVOYE: Statut = "Devis envoyé";
const CLOTUREE: Statut = "Clôturée — soldée";
const ANNULEE: Statut = "Annulée";

/** Tolérance d'arrondi (centimes). */
export const TOLERANCE = 0.004;

const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

export interface EntreeStatutFinancier {
  statut: string;
  prix: number;
  verse: number;
  reste: number;
  avecFacture: boolean;
  /** Une facture non annulée existe. */
  factureActive: boolean;
}

/**
 * Statut financier affiché (liste et fiche commande).
 * Avant confirmation (Reçue, Devis envoyé) rien n'est dû : « En attente de confirmation »,
 * ou « Acompte encaissé » si le client a déjà versé.
 */
export function statutFinancier(e: EntreeStatutFinancier): StatutFinancier {
  const verse = n(e.verse);
  const reste = n(e.reste);
  if (e.statut === ANNULEE) return STATUTS_FINANCIERS.ANNULEE;
  if (e.statut === CLOTUREE) return STATUTS_FINANCIERS.CLOTUREE;
  if (e.statut === RECUE || e.statut === DEVIS_ENVOYE) {
    return verse > TOLERANCE ? STATUTS_FINANCIERS.ACOMPTE : STATUTS_FINANCIERS.EN_ATTENTE_CONFIRMATION;
  }
  // Commande due (Confirmée → Livrée)
  if (reste <= TOLERANCE) return STATUTS_FINANCIERS.SOLDEE;
  if (e.avecFacture && e.factureActive) return STATUTS_FINANCIERS.FACTUREE;
  return verse > TOLERANCE ? STATUTS_FINANCIERS.ACOMPTE : STATUTS_FINANCIERS.EN_ATTENTE_REGLEMENT;
}

// ─────────────────────────── Rapprochement ───────────────────────────

export interface EntreeRapprochement {
  /** Montant de la version de devis acceptée (en vigueur) ; null : pas de devis (commande ancienne). */
  montantDevis: number | null;
  /** Montant dû de la commande (prixChip7). */
  prix: number;
  /** Montant TTC de la facture active ; null : pas de facture. */
  montantFacture: number | null;
  /** Montant encaissé (versé) ; null : non contrôlé. */
  encaisse: number | null;
}

export interface ControleRapprochement {
  cle: "devis" | "facture" | "encaisse";
  label: string;
  ok: boolean;
}

export interface Rapprochement {
  ok: boolean;
  ecarts: string[];
  /** Détail des contrôles effectués (pastilles). */
  controles: ControleRapprochement[];
}

const egal = (a: number, b: number) => Math.abs(arrondi2(a) - arrondi2(b)) <= TOLERANCE;
const da = (x: number) => `${arrondi2(x).toFixed(2)} DA`;

/** Devis = montant dû ; facture TTC = montant dû ; encaissé = montant dû (exigé à la clôture). */
export function rapprochement(e: EntreeRapprochement): Rapprochement {
  const prix = n(e.prix);
  const controles: ControleRapprochement[] = [];
  const ecarts: string[] = [];

  if (e.montantDevis !== null) {
    const ok = egal(n(e.montantDevis), prix);
    controles.push({ cle: "devis", label: "Devis accepté = montant dû", ok });
    if (!ok) ecarts.push(`Devis ${da(n(e.montantDevis))} ≠ montant dû ${da(prix)} (avenant requis)`);
  }
  if (e.montantFacture !== null) {
    const ok = egal(n(e.montantFacture), prix);
    controles.push({ cle: "facture", label: "Facture TTC = montant dû", ok });
    if (!ok) ecarts.push(`Facture ${da(n(e.montantFacture))} ≠ montant dû ${da(prix)}`);
  }
  if (e.encaisse !== null) {
    const ok = egal(n(e.encaisse), prix);
    controles.push({ cle: "encaisse", label: "Encaissé = montant dû", ok });
    if (!ok) ecarts.push(`Encaissé ${da(n(e.encaisse))} ≠ montant dû ${da(prix)}`);
  }
  return { ok: ecarts.length === 0, ecarts, controles };
}

// ─────────────────────────── Acompte ───────────────────────────

export interface Acompte {
  /** Montant × % d'acompte du devis. */
  attendu: number;
  /** Part de l'acompte couverte par les versements (plafonnée à l'attendu). */
  encaisse: number;
  /** Acompte restant à encaisser. */
  restant: number;
}

export function acompte(e: { montant: number; acomptePct: number; verse: number }): Acompte {
  const pct = Math.min(Math.max(n(e.acomptePct), 0), 100);
  const attendu = arrondi2((Math.max(n(e.montant), 0) * pct) / 100);
  const encaisse = arrondi2(Math.min(Math.max(n(e.verse), 0), attendu));
  return { attendu, encaisse, restant: arrondi2(attendu - encaisse) };
}
