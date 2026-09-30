// CHIP7 — Indicateurs de la procédure (§7) et tableau de bord financier (§6.2).
// Pur (aucun accès base) : calculs à partir de lignes déjà chargées (lib/indicateurs-serveur),
// partagé client / serveur. Période = mois civil en heure d'Algérie (Africa/Algiers, UTC+1 sans heure d'été).

import { arrondi2 } from "./devis";
import { acompte, statutFinancier, STATUTS_FINANCIERS, TOLERANCE, type StatutFinancier } from "./finance-statut";
import { STATUTS, STATUTS_DUS } from "./workflow";

// ─────────────────────────── Mois (heure d'Algérie) ───────────────────────────

/** Décalage d'Africa/Algiers : UTC+1 toute l'année (pas d'heure d'été depuis 1981). */
export const DECALAGE_ALGER_MS = 60 * 60 * 1000;

/** Mois au format AAAA-MM. */
export type Mois = string;

const RE_MOIS = /^(\d{4})-(0[1-9]|1[0-2])$/;

type DateLike = Date | string | null | undefined;

const enDate = (v: DateLike): Date | null => {
  if (v === null || v === undefined || v === "") return null;
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? null : d;
};

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Mois civil (heure d'Algérie) d'un instant ; null si date absente ou invalide. */
export function moisDe(v: DateLike): Mois | null {
  const d = enDate(v);
  if (!d) return null;
  const local = new Date(d.getTime() + DECALAGE_ALGER_MS);
  return `${local.getUTCFullYear()}-${pad2(local.getUTCMonth() + 1)}`;
}

/** « 2026-09 » valide → lui-même ; sinon null. */
export function lireMois(v: string | null | undefined): Mois | null {
  const s = String(v ?? "").trim();
  return RE_MOIS.test(s) ? s : null;
}

const parties = (m: Mois) => {
  const r = RE_MOIS.exec(m);
  if (!r) throw new Error(`Mois invalide : ${m}`);
  return { annee: Number(r[1]), mois: Number(r[2]) };
};

/** Décale un mois de `n` mois (négatif : vers le passé). */
export function decalerMois(m: Mois, n: number): Mois {
  const { annee, mois } = parties(m);
  const i = annee * 12 + (mois - 1) + n;
  return `${Math.floor(i / 12)}-${pad2((i % 12) + 1)}`;
}

export const moisPrecedent = (m: Mois) => decalerMois(m, -1);

/** Les `n` mois se terminant par `m`, du plus ancien au plus récent. */
export function derniersMois(m: Mois, n: number): Mois[] {
  return Array.from({ length: n }, (_, i) => decalerMois(m, i - n + 1));
}

/** Bornes UTC du mois en heure d'Algérie : [debut, fin[. */
export function bornesMois(m: Mois): { debut: Date; fin: Date } {
  const { annee, mois } = parties(m);
  return {
    debut: new Date(Date.UTC(annee, mois - 1, 1) - DECALAGE_ALGER_MS),
    fin: new Date(Date.UTC(annee, mois, 1) - DECALAGE_ALGER_MS),
  };
}

const MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const MOIS_LONGS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

/** « sept. 2026 » (court) ou « septembre 2026 ». */
export function libelleMois(m: Mois, court = false): string {
  const { annee, mois } = parties(m);
  return `${(court ? MOIS_COURTS : MOIS_LONGS)[mois - 1]} ${annee}`;
}

// ─────────────────────────── Lignes chargées ───────────────────────────

/** Commande dont la production s'est terminée (dateFinProduction renseignée). */
export interface LigneProduction {
  dateFinProduction: DateLike;
  /** Émission de l'OP version 1 (premier lancement), null si aucun OP. */
  opV1EmisLe: DateLike;
  /** Repli si pas d'OP (commandes anciennes). */
  dateProduction: DateLike;
}

/** Commande reçue (dateCommande). */
export interface LigneReception {
  dateCommande: DateLike;
  statut: string;
}

/** Commande comptée dans le CA : par sa facture active, ou (sans facture) par son BL v1. */
export interface LigneCA {
  commandeId: number;
  source: "FACTURE" | "BL";
  /** Émission de la facture active, ou du BL v1 pour une commande sans facture. */
  date: DateLike;
  /** HT facturé, ou prixChip7 (montant dû, HT) sans facture. */
  montantHt: number;
  /** TTC facturé ; null sans facture. */
  montantTtc: number | null;
  /** Montant dû de la commande (prixChip7). */
  prix: number;
  /** Versé sur la commande (commandes.verse). */
  verse: number;
}

/** Commande dont le devis a été envoyé (dateDevisEnvoye). */
export interface LigneDevisEnvoye {
  dateDevisEnvoye: DateLike;
  statut: string;
  dateConfirmation: DateLike;
}

export interface DonneesIndicateurs {
  /** Instantané : commandes ni clôturées ni annulées. */
  commandesEnCours: number;
  production: LigneProduction[];
  receptions: LigneReception[];
  ca: LigneCA[];
  devisEnvoyes: LigneDevisEnvoye[];
}

// ─────────────────────────── Calculs par mois ───────────────────────────

const JOUR_MS = 24 * 60 * 60 * 1000;
const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const arrondi1 = (x: number) => Math.round(x * 10) / 10;
/** Pourcentage arrondi à 0,1 ; null si le dénominateur est nul. */
export const pourcentage = (num: number, den: number): number | null => (den > 0 ? arrondi1((100 * num) / den) : null);

/**
 * Délai moyen de production (jours, 0,1) : fin de production − émission de l'OP v1 (à défaut dateProduction),
 * pour les commandes dont la fin de production tombe dans le mois. Lignes sans début ou à délai négatif ignorées.
 */
export function delaiMoyenProduction(lignes: LigneProduction[], m: Mois): { valeur: number | null; nb: number } {
  const delais: number[] = [];
  for (const l of lignes) {
    const fin = enDate(l.dateFinProduction);
    if (!fin || moisDe(fin) !== m) continue;
    const debut = enDate(l.opV1EmisLe) ?? enDate(l.dateProduction);
    if (!debut) continue;
    const j = (fin.getTime() - debut.getTime()) / JOUR_MS;
    if (j >= 0) delais.push(j);
  }
  return {
    valeur: delais.length > 0 ? arrondi1(delais.reduce((s, x) => s + x, 0) / delais.length) : null,
    nb: delais.length,
  };
}

/** Taux d'annulation (%) : annulées / reçues, sur les commandes reçues dans le mois. */
export function tauxAnnulation(lignes: LigneReception[], m: Mois): { valeur: number | null; annulees: number; recues: number } {
  const du = lignes.filter((l) => moisDe(l.dateCommande) === m);
  const annulees = du.filter((l) => l.statut === STATUTS.ANNULEE).length;
  return { valeur: pourcentage(annulees, du.length), annulees, recues: du.length };
}

/**
 * Lignes du CA d'un mois. Une commande comptée par sa facture n'est jamais recomptée par son BL
 * (garde-fou : une seule ligne par commande, la facture l'emporte).
 */
export function lignesCaDuMois(lignes: LigneCA[], m: Mois): LigneCA[] {
  const facturees = new Set(lignes.filter((l) => l.source === "FACTURE").map((l) => l.commandeId));
  const vues = new Set<number>();
  const res: LigneCA[] = [];
  for (const l of lignes) {
    if (moisDe(l.date) !== m) continue;
    if (l.source === "BL" && facturees.has(l.commandeId)) continue;
    if (vues.has(l.commandeId)) continue;
    vues.add(l.commandeId);
    res.push(l);
  }
  return res;
}

/** CA mensuel : HT (facturé + sans facture au BL v1), TTC facturé, nombre de commandes. */
export function caMensuel(lignes: LigneCA[], m: Mois) {
  const du = lignesCaDuMois(lignes, m);
  const fact = du.filter((l) => l.source === "FACTURE");
  const sans = du.filter((l) => l.source === "BL");
  const htFacture = arrondi2(fact.reduce((s, l) => s + n(l.montantHt), 0));
  const htSansFacture = arrondi2(sans.reduce((s, l) => s + n(l.montantHt), 0));
  return {
    ht: arrondi2(htFacture + htSansFacture),
    ttcFacture: arrondi2(fact.reduce((s, l) => s + n(l.montantTtc), 0)),
    htFacture,
    htSansFacture,
    nb: du.length,
  };
}

/**
 * Taux d'encaissement (%) des commandes comptées dans le CA du mois : Σ versé / Σ montant dû (prixChip7).
 * Le versé est plafonné au dû par commande (un trop-perçu ne compense pas un impayé).
 */
export function tauxEncaissement(lignes: LigneCA[], m: Mois): { valeur: number | null; verse: number; du: number } {
  const du = lignesCaDuMois(lignes, m);
  const totalDu = arrondi2(du.reduce((s, l) => s + Math.max(n(l.prix), 0), 0));
  const verse = arrondi2(du.reduce((s, l) => s + Math.min(Math.max(n(l.verse), 0), Math.max(n(l.prix), 0)), 0));
  return { valeur: pourcentage(verse, totalDu), verse, du: totalDu };
}

/** La commande a atteint « Confirmée » ou au-delà (une commande confirmée puis annulée compte). */
export function estConvertie(l: Pick<LigneDevisEnvoye, "statut" | "dateConfirmation">): boolean {
  if ((STATUTS_DUS as string[]).includes(l.statut)) return true;
  return l.statut === STATUTS.ANNULEE && enDate(l.dateConfirmation) !== null;
}

/** Taux de conversion des devis (%) : devis envoyés dans le mois dont la commande a été confirmée. */
export function tauxConversion(lignes: LigneDevisEnvoye[], m: Mois): { valeur: number | null; converties: number; envoyes: number } {
  const du = lignes.filter((l) => moisDe(l.dateDevisEnvoye) === m);
  const converties = du.filter(estConvertie).length;
  return { valeur: pourcentage(converties, du.length), converties, envoyes: du.length };
}

// ─────────────────────────── Cibles ───────────────────────────

export const CLES_KPI = ["en_cours", "delai_production", "taux_annulation", "ca_mensuel", "taux_encaissement", "taux_conversion"] as const;
export type CleKpi = (typeof CLES_KPI)[number];

export type EtatKpi = "ok" | "alerte" | "na";

export interface CibleKpi {
  label: string;
  unite: string;
  /** `<` / `>` : seuil strict ; `croissance` : supérieur au mois précédent ; null : pas de cible. */
  sens: "<" | ">" | "croissance" | null;
  seuil: number | null;
  /** Libellé de la cible (« < 5 j »). */
  cible: string | null;
}

export const CIBLES_KPI: Record<CleKpi, CibleKpi> = {
  en_cours: { label: "Commandes en cours", unite: "commandes", sens: null, seuil: null, cible: null },
  delai_production: { label: "Délai moyen de production", unite: "j", sens: "<", seuil: 5, cible: "< 5 j" },
  taux_annulation: { label: "Taux d'annulation", unite: "%", sens: "<", seuil: 5, cible: "< 5 %" },
  ca_mensuel: { label: "CA mensuel (HT)", unite: "DA", sens: "croissance", seuil: null, cible: "Croissance / mois précédent" },
  taux_encaissement: { label: "Taux d'encaissement", unite: "%", sens: ">", seuil: 95, cible: "> 95 %" },
  taux_conversion: { label: "Taux de conversion des devis", unite: "%", sens: ">", seuil: 70, cible: "> 70 %" },
};

/**
 * État d'un KPI par rapport à sa cible : `na` sans valeur ou sans cible ;
 * CA : `ok` s'il dépasse le mois précédent, `na` sans point de comparaison (précédent absent, ou deux mois à 0).
 */
export function evaluerCible(cle: CleKpi, valeur: number | null, precedent: number | null = null): EtatKpi {
  const c = CIBLES_KPI[cle];
  if (valeur === null || !Number.isFinite(valeur) || c.sens === null) return "na";
  if (c.sens === "croissance") {
    if (precedent === null || !Number.isFinite(precedent)) return "na";
    if (valeur === 0 && precedent === 0) return "na";
    return valeur > precedent ? "ok" : "alerte";
  }
  const seuil = c.seuil as number;
  return (c.sens === "<" ? valeur < seuil : valeur > seuil) ? "ok" : "alerte";
}

// ─────────────────────────── Assemblage (GET /api/indicateurs) ───────────────────────────

export interface Kpi {
  cle: CleKpi;
  label: string;
  valeur: number | null;
  unite: string;
  /** Libellé de la cible ; null si aucune. */
  cible: string | null;
  etat: EtatKpi;
  /** Valeur du mois précédent ; null pour un instantané ou un mois sans données. */
  precedent: number | null;
  /** Détail du calcul (numérateur, dénominateur, TTC…). */
  details: Record<string, number | null>;
}

export interface PointTendance {
  mois: Mois;
  caHt: number;
  caTtc: number;
  delaiMoyenJ: number | null;
  tauxAnnulation: number | null;
  tauxEncaissement: number | null;
  tauxConversion: number | null;
}

export interface ReponseIndicateurs {
  mois: Mois;
  kpis: Kpi[];
  tendance: PointTendance[];
}

/** Toutes les mesures d'un mois. */
export function mesuresDuMois(d: DonneesIndicateurs, m: Mois) {
  return {
    delai: delaiMoyenProduction(d.production, m),
    annulation: tauxAnnulation(d.receptions, m),
    ca: caMensuel(d.ca, m),
    encaissement: tauxEncaissement(d.ca, m),
    conversion: tauxConversion(d.devisEnvoyes, m),
  };
}

export const NB_MOIS_TENDANCE = 12;

/** KPI du mois (comparés au mois précédent) et tendance des 12 derniers mois (mois choisi inclus). */
export function calculerIndicateurs(d: DonneesIndicateurs, m: Mois): ReponseIndicateurs {
  const cur = mesuresDuMois(d, m);
  const prec = mesuresDuMois(d, moisPrecedent(m));

  const kpi = (cle: CleKpi, valeur: number | null, precedent: number | null, details: Kpi["details"]): Kpi => ({
    cle,
    label: CIBLES_KPI[cle].label,
    valeur,
    unite: CIBLES_KPI[cle].unite,
    cible: CIBLES_KPI[cle].cible,
    etat: evaluerCible(cle, valeur, precedent),
    precedent,
    details,
  });

  const kpis: Kpi[] = [
    kpi("en_cours", d.commandesEnCours, null, {}),
    kpi("delai_production", cur.delai.valeur, prec.delai.valeur, { nb: cur.delai.nb }),
    kpi("taux_annulation", cur.annulation.valeur, prec.annulation.valeur, {
      annulees: cur.annulation.annulees,
      recues: cur.annulation.recues,
    }),
    kpi("ca_mensuel", cur.ca.ht, prec.ca.ht, {
      ttcFacture: cur.ca.ttcFacture,
      htFacture: cur.ca.htFacture,
      htSansFacture: cur.ca.htSansFacture,
      nb: cur.ca.nb,
    }),
    kpi("taux_encaissement", cur.encaissement.valeur, prec.encaissement.valeur, {
      verse: cur.encaissement.verse,
      du: cur.encaissement.du,
    }),
    kpi("taux_conversion", cur.conversion.valeur, prec.conversion.valeur, {
      converties: cur.conversion.converties,
      envoyes: cur.conversion.envoyes,
    }),
  ];

  const tendance = derniersMois(m, NB_MOIS_TENDANCE).map((mm): PointTendance => {
    const x = mm === m ? cur : mesuresDuMois(d, mm);
    return {
      mois: mm,
      caHt: x.ca.ht,
      caTtc: x.ca.ttcFacture,
      delaiMoyenJ: x.delai.valeur,
      tauxAnnulation: x.annulation.valeur,
      tauxEncaissement: x.encaissement.valeur,
      tauxConversion: x.conversion.valeur,
    };
  });

  return { mois: m, kpis, tendance };
}

// ─────────────────────────── Tableau de bord financier (§6.2) ───────────────────────────

/** Commande (non annulée) telle que chargée pour le tableau de bord. */
export interface SourceLigneFinance {
  commandeId: number;
  numeroCommande: string;
  clientId: number | null;
  clientNom: string | null;
  statut: string;
  avecFacture: boolean;
  dateCommande: DateLike;
  prix: number;
  verse: number;
  /** Montant de la version de devis acceptée en vigueur ; null si aucune. */
  devisMontant: number | null;
  acomptePct: number;
  /** Numéro de la facture active ; null si aucune. */
  factureNumero: string | null;
}

export interface LigneTableauFinance {
  commandeId: number;
  numeroCommande: string;
  clientId: number | null;
  clientNom: string | null;
  statut: string;
  dateCommande: string | null;
  avecFacture: boolean;
  /** Montant dû de la commande (prixChip7). */
  montantDu: number;
  /** Montant du devis accepté (TTC avec facture, HT sinon) ; null si aucun. */
  devisTtc: number | null;
  acompteAttendu: number;
  verse: number;
  /** Reste à encaisser sur une commande due (0 avant confirmation, jamais négatif). */
  soldeDu: number;
  statutFinancier: StatutFinancier;
  facture: string | null;
}

export interface TotauxTableauFinance {
  nb: number;
  devisTtc: number;
  acompteAttendu: number;
  verse: number;
  soldeDu: number;
}

export function ligneTableauFinance(s: SourceLigneFinance): LigneTableauFinance {
  const prix = n(s.prix);
  const verse = n(s.verse);
  const reste = arrondi2(prix - verse);
  const due = (STATUTS_DUS as string[]).includes(s.statut);
  const date = enDate(s.dateCommande);
  return {
    commandeId: s.commandeId,
    numeroCommande: s.numeroCommande,
    clientId: s.clientId,
    clientNom: s.clientNom,
    statut: s.statut,
    dateCommande: date ? date.toISOString() : null,
    avecFacture: s.avecFacture,
    montantDu: arrondi2(prix),
    devisTtc: s.devisMontant === null ? null : arrondi2(n(s.devisMontant)),
    acompteAttendu: acompte({ montant: prix, acomptePct: s.acomptePct, verse }).attendu,
    verse: arrondi2(verse),
    soldeDu: due && reste > TOLERANCE ? reste : 0,
    statutFinancier: statutFinancier({
      statut: s.statut,
      prix,
      verse,
      reste,
      avecFacture: s.avecFacture,
      factureActive: s.factureNumero !== null,
    }),
    facture: s.factureNumero,
  };
}

/** Filtre « statut » spécial : toutes sauf « Clôturée — soldée ». */
export const FILTRE_OUVERTES = "ouvertes";

export interface FiltresTableauFinance {
  /** Statut financier exact, FILTRE_OUVERTES, ou vide (toutes). */
  statut?: string | null;
  clientId?: number | null;
  /** Recherche : code commande, client, n° de facture (insensible à la casse et aux accents). */
  q?: string | null;
}

const normaliser = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

export function filtrerTableauFinance(lignes: LigneTableauFinance[], f: FiltresTableauFinance): LigneTableauFinance[] {
  const statut = (f.statut ?? "").trim();
  const q = normaliser(f.q ?? "");
  return lignes.filter((l) => {
    if (statut === FILTRE_OUVERTES && l.statutFinancier === STATUTS_FINANCIERS.CLOTUREE) return false;
    if (statut && statut !== FILTRE_OUVERTES && l.statutFinancier !== statut) return false;
    if (f.clientId !== null && f.clientId !== undefined && l.clientId !== f.clientId) return false;
    if (q) {
      const texte = normaliser([l.numeroCommande, l.clientNom ?? "", l.facture ?? ""].join(" "));
      if (!texte.includes(q)) return false;
    }
    return true;
  });
}

export function totauxTableauFinance(lignes: LigneTableauFinance[]): TotauxTableauFinance {
  const somme = (f: (l: LigneTableauFinance) => number) => arrondi2(lignes.reduce((s, l) => s + f(l), 0));
  return {
    nb: lignes.length,
    devisTtc: somme((l) => l.devisTtc ?? 0),
    acompteAttendu: somme((l) => l.acompteAttendu),
    verse: somme((l) => l.verse),
    soldeDu: somme((l) => l.soldeDu),
  };
}

/** Réponse de GET /api/finances/tableau-de-bord. */
export interface ReponseTableauFinance {
  lignes: LigneTableauFinance[];
  totaux: TotauxTableauFinance;
  /** Clients présents (avant filtres), pour le sélecteur. */
  clients: { id: number; nom: string }[];
}
