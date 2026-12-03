// CHIP7 — Crédit client : plafond d'encours et délai de paiement (règles pures).
// Accès base : src/lib/credit-serveur.ts.
//
// Deux barrières, réglées client par client (fiche client, champ vide = pas de limite) :
//   - plafond de créance : encours HT + montant HT de la commande à confirmer ≤ plafond (0 : paiement d'avance) ;
//   - délai de paiement : aucune commande due ne doit rester impayée au-delà du délai (en jours) du client.
// Elles s'appliquent à l'acceptation du devis par le client (action `confirmer`) et à la validation d'un avenant
// qui augmente le montant. Le gérant ou l'administrateur peut déroger, avec un motif, tracé dans l'historique.

export interface PositionCredit {
  /** Plafond d'encours HT en DA ; null : pas de limite. */
  plafond: number | null;
  /**
   * Encours HT : reste à payer des commandes dues (converti en HT) moins le crédit non affecté du client
   * (acompte sur une commande pas encore due compris). Négatif : le client est créditeur.
   */
  encoursHt: number;
  /** Délai de paiement toléré en jours ; null : pas de limite de délai. */
  delaiJours: number | null;
  /** Ancienneté en jours de la plus ancienne commande due non soldée ; null s'il n'y en a pas. */
  plusAncienneJours: number | null;
}

export interface ControleCredit {
  bloque: boolean;
  /** Une phrase par barrière franchie. */
  raisons: string[];
}

/** Seuil d'alerte de la jauge (part du plafond consommée). */
export const SEUIL_ALERTE = 0.8;

const arrondi2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const da = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} DA`;

/**
 * Contrôle de crédit pour une confirmation qui ajoute `ajoutHt` à l'encours (rien à ajouter : jamais bloquée).
 * `ajout` : libellé de ce qui s'ajoute dans le message (« ce devis », « cet avenant »).
 */
export function evaluerCredit(p: PositionCredit, ajoutHt = 0, ajout = "ce devis"): ControleCredit {
  // Une action qui n'ajoute rien à l'encours (avenant à la baisse) n'est jamais bloquée
  if (ajoutHt <= 0) return { bloque: false, raisons: [] };

  const raisons: string[] = [];

  if (p.plafond !== null) {
    const projete = arrondi2(p.encoursHt + ajoutHt);
    if (projete > p.plafond + 0.004) {
      raisons.push(
        `Plafond de créance dépassé : encours ${da(p.encoursHt)} HT + ${ajout} ${da(ajoutHt)} HT = ${da(projete)} HT, ` +
          `plafond ${da(p.plafond)} HT`
      );
    }
  }

  if (p.delaiJours !== null && p.plusAncienneJours !== null && p.plusAncienneJours > p.delaiJours) {
    raisons.push(
      `Délai de paiement dépassé : une commande reste impayée depuis ${p.plusAncienneJours} j ` +
        `(délai autorisé pour ce client : ${p.delaiJours} j)`
    );
  }

  return { bloque: raisons.length > 0, raisons };
}

/** Qui peut accorder une dérogation : le gérant ou l'administrateur. */
export function peutDeroger(roles: readonly string[], estAdmin: boolean): boolean {
  return estAdmin || roles.includes("gerant");
}

export type NiveauCredit = "libre" | "ok" | "alerte" | "depasse";

/** État de la jauge d'encours (fiche client, formulaire de commande). */
export function jaugeCredit(p: PositionCredit): { niveau: NiveauCredit; pourcent: number | null } {
  const echu = p.delaiJours !== null && p.plusAncienneJours !== null && p.plusAncienneJours > p.delaiJours;
  if (p.plafond === null) return { niveau: echu ? "depasse" : "libre", pourcent: null };
  // Plafond à 0 (paiement d'avance) : pas de pourcentage, seulement dépassé ou non
  const pourcent = p.plafond > 0 ? Math.max(0, Math.round((p.encoursHt / p.plafond) * 100)) : null;
  const depasse = p.encoursHt > p.plafond + 0.004 || echu;
  if (depasse) return { niveau: "depasse", pourcent };
  if (p.plafond > 0 && p.encoursHt / p.plafond >= SEUIL_ALERTE) return { niveau: "alerte", pourcent };
  return { niveau: "ok", pourcent };
}
