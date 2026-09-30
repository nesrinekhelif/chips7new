// CHIP7 — Types partagés (formes renvoyées par lib/finances et lib/analysis)

// ── Finances ──

export interface VersementRow {
  id: number;
  clientId: number;
  type: "versement" | "avoir" | "remboursement";
  dateVersement: string;
  montant: number;
  mode?: string | null;
  reference?: string | null;
  note?: string | null;
  source: string;
  saisiPar?: string | null;
  annule: boolean;
  annuleMotif?: string | null;
  annulePar?: string | null;
  annuleLe?: string | null;
  /** Numéro de reçu (REC 00031/26) ; null pour un avoir ou un versement antérieur au lot 5. */
  numeroRecu?: string | null;
  affecte: number;
}

export interface SoldeClient {
  totalFacture: number;
  totalVerse: number;
  totalAvoirs: number;
  totalRembourse: number;
  balance: number;
  nonAffecte: number;
}

export interface CreanceRow {
  id: number;
  nom: string;
  telephone?: string | null;
  facture: number;
  verse: number;
  avoirs: number;
  balance: number;
  t1: number;
  t2: number;
  t3: number;
  t4: number;
  nbOuvertes: number;
  plusAncienne?: number | null;
  dernier?: string | null;
}

export interface Encours {
  creances: number;
  credits: number;
  tropPercu: number;
  nbTropPercu: number;
  verse: number;
  avoirs: number;
  clients: CreanceRow[];
}

// ── Analyse ──

export interface AnalyseKPIs {
  annee: number;
  nbTotal: number;
  caTotal: number;
  caAnnee: number;
  nbAnnee: number;
  panierAnnee: number;
  panierGlobal: number;
  verse: number;
  attente: number;
  avoirs: number;
  credits: number;
  tropPercu: number;
  nbTropPercu: number;
  tauxRecouvrement: number;
  nbClients: number;
  clientsAvecNaissance: number;
  clientsActifs90j: number;
  dateDebut: string;
  dateFin: string;
}

export interface MensuelRow {
  mois: string;
  annee: string;
  label: string;
  nb: number;
  ca: number;
  verse: number;
  reste: number;
  panier: number;
  cumul: number;
  cumulVerse: number;
  momCa: number | null;
}

export interface PrevisionRow {
  mois: string;
  label: string;
  prevu: number;
  bas: number;
  haut: number;
  methode: string;
}

export interface AnalyseContext {
  kpis: AnalyseKPIs;
  periode: { debut: string; fin: string };
  mensuel: MensuelRow[];
  dernierMois: {
    label: string;
    ca: number;
    nb: number;
    panier: number;
    momCa: number | null;
  } | null;
  prevision: PrevisionRow | null;
  debiteurs: { nom: string; telephone: string; nb: number; reste: number }[];
  etatsPaiement: { etat: string; nb: number; reste: number }[];
  topClients: {
    id: number;
    nom: string;
    nb: number;
    ca: number;
    verse: number;
    reste: number;
    part: number;
    panier: number;
    moisActifs: number;
    premiere: string;
    derniere: string;
  }[];
  concentration: {
    top1Nom: string;
    top1Ca: number;
    top1Part: number;
    top3Part: number;
    top5Part: number;
  } | null;
  cycles: Record<string, number | null>;
  delais: {
    respect: number;
    depasse: number;
    sansDonnee: number;
    taux: number | null;
  };
  operational: {
    aChiffrer: number;
    fichiersManquants: number;
    devisAEmettre: number;
    enCours: number;
  };
}
