// CHIP7 — Devis : statuts, calcul des montants, numéro de version, échéances.
// Pur (aucun accès base) pour être testable et partagé client / serveur.
// Un devis = une version rattachée à une commande ; il avance avec les actions de lib/workflow.

export const DEVIS = {
  BROUILLON: "Brouillon",
  SOUMIS: "Soumis",
  VALIDE: "Validé",
  ENVOYE: "Envoyé",
  ACCEPTE: "Accepté",
  REFUSE: "Refusé",
  REMPLACE: "Remplacé",
} as const;

export type StatutDevis = (typeof DEVIS)[keyof typeof DEVIS];

export const STATUTS_DEVIS: StatutDevis[] = Object.values(DEVIS);

/** Statuts choisis directement depuis la liste des devis (« Remplacé » reste réservé aux nouvelles versions). */
export const STATUTS_DEVIS_LIBRES = [
  DEVIS.BROUILLON,
  DEVIS.SOUMIS,
  DEVIS.VALIDE,
  DEVIS.ENVOYE,
  DEVIS.ACCEPTE,
  DEVIS.REFUSE,
] as const;

/** Seul un brouillon se modifie (lignes, coefficient, conditions). */
export function devisModifiable(statut: string | null | undefined): boolean {
  return statut === DEVIS.BROUILLON;
}

/**
 * Devis courant d'une commande = plus grande version qui n'est ni « Remplacé » ni un avenant abandonné
 * (avenant « Refusé » : la version acceptée reste en vigueur).
 */
export function estDevisCourant(v: { statut: string; avenant?: boolean | null }): boolean {
  return v.statut !== DEVIS.REMPLACE && !(v.avenant && v.statut === DEVIS.REFUSE);
}

/** Avenant en cours : brouillon d'avenant (établi après confirmation, pas encore validé ni abandonné). */
export function estAvenantEnCours(v: { statut: string; avenant?: boolean | null } | null | undefined): boolean {
  return !!v?.avenant && v.statut === DEVIS.BROUILLON;
}

// ─────────────────────────── Calcul ───────────────────────────

/** Arrondi à 2 décimales (toPrecision corrige 1.005 × 100 = 100.49999…). */
export function arrondi2(x: number): number {
  return Math.round(Number((x * 100).toPrecision(15))) / 100;
}

export function totalLigne(quantite: number, prixUnitaire: number): number {
  return arrondi2((Number(quantite) || 0) * (Number(prixUnitaire) || 0));
}

export interface EntreeCalcul {
  lignes: { quantite: number; prixUnitaire: number }[];
  coefficient: number;
  avecFacture: boolean;
  tauxTva: number;
}

export interface ResultatCalcul {
  totalLignes: number;
  ht: number;
  /** 0 sans facture. */
  tauxTva: number;
  tva: number;
  ttc: number;
  /** Montant dû au client : TTC avec facture, HT sinon. */
  du: number;
}

/** HT = Σ (quantité × prix unitaire) × coefficient ; TVA seulement avec facture. */
export function calculerDevis({ lignes, coefficient, avecFacture, tauxTva }: EntreeCalcul): ResultatCalcul {
  const totalLignes = arrondi2(lignes.reduce((s, l) => s + totalLigne(l.quantite, l.prixUnitaire), 0));
  const coef = Number.isFinite(coefficient) && coefficient > 0 ? coefficient : 1;
  const ht = arrondi2(totalLignes * coef);
  const taux = avecFacture ? Number(tauxTva) || 0 : 0;
  const tva = arrondi2((ht * taux) / 100);
  const ttc = arrondi2(ht + tva);
  return { totalLignes, ht, tauxTva: taux, tva, ttc, du: avecFacture ? ttc : ht };
}

// ─────────────────────────── Numéro ───────────────────────────

/** Numéro du devis d'une commande : même numéro, préfixe D (C12/2026 → D12/2026 ; ancien 01545/26 → D01545/26). */
export function numeroDevisDeCommande(codeCommande: string): string {
  return /^C\d/.test(codeCommande) ? `D${codeCommande.slice(1)}` : `D${codeCommande}`;
}

/** D12/2026 (numéro de la commande C12/2026), puis D12/2026 v2 après négociation. */
export function numeroDevis(codeCommande: string, version = 1): string {
  const base = numeroDevisDeCommande(codeCommande);
  return version > 1 ? `${base} v${version}` : base;
}

// ─────────────────────────── Échéances ───────────────────────────

type DateLike = Date | string | null | undefined;

const enDate = (v: DateLike): Date | null => {
  if (v === null || v === undefined || v === "") return null;
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? null : d;
};

export interface Echeances {
  /** Validation gérant + délai d'envoi (Parametres.delaiEnvoiDevisH). */
  envoyerAvant: Date | null;
  envoiEnRetard: boolean;
  /** Envoi au client + validité (jours). */
  valableJusquau: Date | null;
  expire: boolean;
}

/**
 * Échéances du devis. `statut` (facultatif) : un devis accepté, refusé ou remplacé
 * n'est plus ni en retard ni expiré.
 */
export function echeances(
  e: {
    dateValidationGerant: DateLike;
    dateEnvoi: DateLike;
    validiteJ: number;
    delaiEnvoiDevisH: number;
    statut?: string | null;
  },
  maintenant: Date = new Date()
): Echeances {
  const valide = enDate(e.dateValidationGerant);
  const envoi = enDate(e.dateEnvoi);
  const clos = e.statut === DEVIS.ACCEPTE || e.statut === DEVIS.REFUSE || e.statut === DEVIS.REMPLACE;

  const envoyerAvant = valide ? new Date(valide.getTime() + e.delaiEnvoiDevisH * 3_600_000) : null;
  const valableJusquau = envoi ? new Date(envoi.getTime() + e.validiteJ * 86_400_000) : null;

  return {
    envoyerAvant,
    envoiEnRetard: !clos && !envoi && !!envoyerAvant && maintenant.getTime() > envoyerAvant.getTime(),
    valableJusquau,
    expire: !clos && !!valableJusquau && maintenant.getTime() > valableJusquau.getTime(),
  };
}

/**
 * Découpe d'une page dans la liste « dossiers à chiffrer, puis devis » : les `nbAChiffrer` premiers
 * rangs viennent des dossiers (calculés en mémoire), la suite des devis (paginés en base).
 */
export function decouperPage(nbAChiffrer: number, page: number, taille: number) {
  const debut = (page - 1) * taille;
  const finAChiffrer = Math.min(debut + taille, nbAChiffrer);
  const aChiffrer = debut < nbAChiffrer ? { debut, fin: finAChiffrer } : { debut: 0, fin: 0 };
  const nbPris = aChiffrer.fin - aChiffrer.debut;
  return { aChiffrer, devisSkip: Math.max(0, debut - nbAChiffrer), devisTake: taille - nbPris };
}
