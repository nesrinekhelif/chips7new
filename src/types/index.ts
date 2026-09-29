// CHIP7 — Types partagés
// Reflète le schéma Prisma avec des helpers de sérialisation

export type Role = "admin" | "user";

export interface SessionUser {
  id: string;
  name?: string | null;
  role: Role;
  /** Rôles métier de la procédure (lib/workflow) */
  roles: string[];
  email?: string | null;
}

// ── Client ──

export interface ClientRow {
  id: number;
  nom: string;
  personnel?: string | null;
  localisation?: string | null;
  telephone?: string | null;
  email?: string | null;
  adresse?: string | null;
  typeMachine?: string | null;
  contour?: string | null;
  modePaiement?: string | null;
  coefficientMarge?: number | null;
}

export interface ClientWithStats extends ClientRow {
  nbCommandes: number;
  totalPrix: number;
  totalVerse: number;
  totalReste: number;
}

// ── Commande ──

export interface CommandeRow {
  id: number;
  clientId: number | null;
  numeroCommande: string;
  codeFichier?: string | null;
  nomFichier: string;
  dateCommande: string;
  statut: string;
  fichierRecu: boolean;
  saisiPar: string;
  effetMiroir: boolean;
  largeurContourMm: number;
  typeCarton?: string | null;
  typeMachine?: string | null;
  longueurMm?: number | null;
  largeurMm?: number | null;
  surfaceM2?: number | null;
  metrageCoupantMm: number;
  metrageRainantMm: number;
  metragePerforantMm: number;
  metrageMousseNoireMm: number;
  metrageMousseMm: number;
  prixChip7: number;
  prixPublic: number;
  verse: number;
  resteAPayer: number;
  dateReceptionTechnique?: string | null;
  dateProduction?: string | null;
  dateRecuperation?: string | null;
  dateLogistique?: string | null;
  dateLivraison?: string | null;
  observation?: string | null;
  delaiEnlevementJ: number;
  clientNom?: string | null;
  nbFichiers?: number;
}

// ── Devis ──

export interface DevisRow {
  id: number;
  commandeId: number | null;
  numeroDevis: string;
  montant: number;
  statut: string;
  dateEmission?: string | null;
  dateValidationGerant?: string | null;
  dateReceptionClient?: string | null;
  dateValidationClient?: string | null;
  datePaiement?: string | null;
  modePaiement?: string | null;
  montantPaye: number;
  notes?: string | null;
  clientId: number | null;
  nomFichier?: string | null;
  typeCarton?: string | null;
  typeMachine?: string | null;
  longueurMm?: number | null;
  largeurMm?: number | null;
  surfaceM2?: number | null;
  prixChip7: number;
  coefficient: number;
  prixVente: number;
  dateConversion?: string | null;
  clientNom?: string | null;
  numeroCommande?: string | null;
  lignes?: DevisLigneRow[];
}

export interface DevisLigneRow {
  id: number;
  devisId: number;
  articleId: number | null;
  designation: string;
  typeCalcul: string;
  quantite: number;
  prixUnitaire: number;
  totalLigne: number;
}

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

// ── Article ──

export type TypeCalcul = "surface" | "surface_mm" | "lineaire" | "lineaire_mm";

export interface ArticleRow {
  id: number;
  designation: string;
  typeCalcul: TypeCalcul;
  prixUnitaire: number;
  actif: boolean;
  suiviStock: boolean;
  quantiteDisponible: number;
  seuilAlerte?: number | null;
  nbDevis?: number;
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

// ── Dashboard ──

export interface DashboardData {
  totalCommandes: number;
  commandesEnCours: number;
  chiffreAffaires: number;
  enAttentePaiement: number;
  statsStatut: { statut: string; count: number }[];
  topClients: { nom: string; nbCommandes: number; total: number }[];
  dernieresCommandes: CommandeRow[];
  aRelancer: {
    id: number;
    clientId: number | null;
    numeroCommande: string;
    nomFichier: string;
    resteAPayer: number;
    dateCommande: string;
    clientNom: string;
    clientTel: string;
  }[];
  aDonnerPrix: number;
  fichiersManquants: number;
  devisAEmettre: number;
  alertesDelai: {
    id: number;
    numeroCommande: string;
    nomFichier: string;
    dateCommande: string;
    delaiEnlevementJ: number;
    clientNom: string;
  }[];
  dureeMoyenne: number | null;
}
