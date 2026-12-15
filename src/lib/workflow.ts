// CHIP7 — Moteur de la procédure de gestion des commandes (CHIP7-PROC-CMD-001)
//
// Source unique pour : statuts, phases, étapes, actions (transitions), conditions
// bloquantes, rôles autorisés (matrice RACI) et dates renseignées à chaque passage.
// Tout est pur (aucun accès base) pour être testable et partagé client / serveur.

import { DEVIS } from "./devis";
import type { TypeDocument } from "./documents";
import type { TypeFichier } from "./fichiers";
import { rapprochement } from "./finance-statut";

// ─────────────────────────── Rôles ───────────────────────────

export const ROLES = ["gerant", "administration", "technique", "atelier", "finance"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  gerant: "Gérant",
  administration: "Administration",
  technique: "Service technique",
  atelier: "Atelier",
  finance: "Finance",
};

/** Garde uniquement les rôles connus (saisie utilisateur). */
export function rolesValides(v: unknown): Role[] {
  return Array.isArray(v) ? ROLES.filter((r) => v.includes(r)) : [];
}

// ─────────────────────────── Statuts ───────────────────────────

export const STATUTS = {
  RECUE: "Reçue",
  DEVIS_ENVOYE: "Devis envoyé",
  CONFIRMEE: "Confirmée",
  EN_PRODUCTION: "En production",
  PRETE_LIVRAISON: "Prête pour livraison",
  BL_EMIS: "Bon de livraison émis",
  EXPEDIEE: "Expédiée",
  LIVREE: "Livrée",
  CLOTUREE: "Clôturée — soldée",
  ANNULEE: "Annulée",
} as const;

export type Statut = (typeof STATUTS)[keyof typeof STATUTS];

export const STATUTS_COMMANDE: Statut[] = Object.values(STATUTS);

export type Phase = "Commerciale" | "Technique" | "Production" | "Logistique" | "Clôture";

export const STATUT_INFO: Record<Statut, { phase: Phase | null; badge: string; couleur: string; description: string }> = {
  [STATUTS.RECUE]: { phase: "Commerciale", badge: "badge-info", couleur: "#00A4E4", description: "Commande enregistrée, en attente de devis" },
  [STATUTS.DEVIS_ENVOYE]: { phase: "Commerciale", badge: "badge-system", couleur: "#1b5e9e", description: "Devis validé par le gérant et envoyé au client" },
  [STATUTS.CONFIRMEE]: { phase: "Technique", badge: "badge-warning", couleur: "#FFD700", description: "Le client a accepté le devis — dossier au service technique" },
  [STATUTS.EN_PRODUCTION]: { phase: "Production", badge: "badge-priority", couleur: "#E4007F", description: "La forme de découpe est en cours de fabrication" },
  [STATUTS.PRETE_LIVRAISON]: { phase: "Production", badge: "badge-warning", couleur: "#FFA500", description: "Production terminée, transférée à l'administration" },
  [STATUTS.BL_EMIS]: { phase: "Logistique", badge: "badge-system", couleur: "#6c757d", description: "Bon de livraison créé, en attente de retrait ou d'expédition" },
  [STATUTS.EXPEDIEE]: { phase: "Logistique", badge: "badge-system", couleur: "#9b59b6", description: "Forme remise au livreur" },
  [STATUTS.LIVREE]: { phase: "Logistique", badge: "badge-success", couleur: "#22c55e", description: "Forme reçue par le client (retrait ou livraison)" },
  [STATUTS.CLOTUREE]: { phase: "Clôture", badge: "badge-success", couleur: "#15803d", description: "Archivée + tracé + règlement encaissé" },
  [STATUTS.ANNULEE]: { phase: null, badge: "badge-danger", couleur: "#d63838", description: "Commande refusée par le client ou abandonnée" },
};

/** Colonnes du pipeline : les statuts d'une commande proprement dite (« Reçue » et « Devis envoyé » sont des devis). */
export const STATUTS_PIPELINE: Statut[] = STATUTS_COMMANDE.filter(
  (s) => s !== STATUTS.RECUE && s !== STATUTS.DEVIS_ENVOYE
);

/** Commandes « en cours » au sens du KPI : tout ce qui n'est ni clôturé ni annulé. */
export const STATUTS_NON_CLOTURES: Statut[] = STATUTS_COMMANDE.filter(
  (s) => s !== STATUTS.CLOTUREE && s !== STATUTS.ANNULEE
);

/** Commandes dont la forme est sortie (ou abandonnée) : plus de travail interne à suivre. */
export const STATUTS_SORTIS: Statut[] = [STATUTS.LIVREE, STATUTS.CLOTUREE, STATUTS.ANNULEE];

/** Commandes dues par le client (devis confirmé, non annulées) : base du CA, des soldes et créances. */
export const STATUTS_DUS: Statut[] = STATUTS_COMMANDE.filter(
  (s) => s !== STATUTS.RECUE && s !== STATUTS.DEVIS_ENVOYE && s !== STATUTS.ANNULEE
);

// ─────────────────────────── Étapes (1 à 11) ───────────────────────────

export const ETAPES: { num: number; titre: string; phase: Phase; roles: Role[] }[] = [
  { num: 1, titre: "Réception commande", phase: "Commerciale", roles: ["administration"] },
  { num: 2, titre: "Devis — validation gérant", phase: "Commerciale", roles: ["administration", "gerant"] },
  { num: 3, titre: "Envoi devis client", phase: "Commerciale", roles: ["administration"] },
  { num: 4, titre: "Confirmation client", phase: "Commerciale", roles: ["administration"] },
  { num: 5, titre: "Service technique", phase: "Technique", roles: ["technique"] },
  { num: 6, titre: "Production", phase: "Production", roles: ["atelier"] },
  { num: 7, titre: "Transfert atelier → admin", phase: "Production", roles: ["atelier", "administration"] },
  { num: 8, titre: "Bon de livraison", phase: "Logistique", roles: ["administration"] },
  { num: 9, titre: "Retrait ou livraison", phase: "Logistique", roles: ["administration"] },
  { num: 10, titre: "Coordination livreur", phase: "Logistique", roles: ["administration"] },
  { num: 11, titre: "Archivage et clôture", phase: "Clôture", roles: ["finance", "gerant"] },
];

// ─────────────────────────── Dossier (état évalué) ───────────────────────────

type DateLike = Date | string | null | undefined;

export interface Dossier {
  statut: string;
  origine: string;
  typeEntree: string;
  avecFacture: boolean;
  clientId: number | null;
  prix: number;
  reste: number;
  /** Code fichier historique (import Excel) : affiché, n'est plus une condition. */
  reference: string | null;
  nbFichiers: number;
  /** Nombre de fichiers par type (TYPES_FICHIER, lib/fichiers). */
  fichiers: Record<string, number>;
  /** Numéro du document actif (non annulé) par type. */
  docActifs?: Partial<Record<TypeDocument, string>>;
  /** Une tentative de livraison sans résultat (livreur en route). */
  livraisonEnCours?: boolean;
  /** Devis courant (plus grande version non « Remplacé ») ; null si aucun devis. */
  devisStatut: string | null;
  devisMontant: number;
  devisNbLignes: number;
  devisDelaiProductionJ?: number | null;
  /** Le devis courant est un avenant (version établie après confirmation). */
  devisAvenant?: boolean;
  /** Montant de la version acceptée en vigueur (hors avenant en cours) ; null si aucune. */
  devisAccepteMontant?: number | null;
  /** Facture active (non annulée) : numéro et montant TTC ; null si aucune. */
  factureNumero?: string | null;
  factureMontantTtc?: number | null;
  /** Acompte prévu au devis accepté et pas encore encaissé (0 : aucun acompte ou acompte couvert). */
  acompteRestant?: number;
  accuseEnvoyeLe?: DateLike;
  devisValideLe?: DateLike;
  dateDevisEnvoye?: DateLike;
  dateConfirmation?: DateLike;
  /** Cas B : demande de conception du tracé transmise au service technique par l'administration. */
  demandeTraceLe?: DateLike;
  traceValideLe?: DateLike;
  traceValideClientLe?: DateLike;
  dateFinProduction?: DateLike;
  controleQualiteLe?: DateLike;
  modeReception?: string | null;
  livreurNom?: string | null;
  recuParNom?: string | null;
  blSigneLe?: DateLike;
}

/**
 * Dossier encore au stade du devis (pas accepté par le client) : il n'apparaît que dans « Devis ».
 * Il devient une commande à l'acceptation (action `confirmer`). Un devis refusé (annulé avant
 * confirmation) reste un devis ; les annulées importées restent des commandes.
 */
export function auStadeDevis(c: { statut: string; dateConfirmation?: DateLike; origine?: string }): boolean {
  if (c.statut === STATUTS.RECUE || c.statut === STATUTS.DEVIS_ENVOYE) return true;
  return c.statut === STATUTS.ANNULEE && !fait(c.dateConfirmation) && c.origine !== "IMPORT";
}

export const CAS_B = "MODELE_A_CONVERTIR";
export const estCasB = (d: Pick<Dossier, "typeEntree">) => d.typeEntree === CAS_B;
const estImport = (d: Dossier) => d.origine === "IMPORT";
const fait = (v: DateLike) => v !== null && v !== undefined && v !== "";
/** Nombre de fichiers déposés parmi ces types. */
export const nbFichiersType = (d: Pick<Dossier, "fichiers">, ...types: TypeFichier[]) =>
  types.reduce((n, t) => n + (d.fichiers?.[t] ?? 0), 0);

/** Étape courante (1 à 11), 12 quand la commande est clôturée, 0 si annulée. */
export function etapeCourante(d: Dossier): number {
  switch (d.statut) {
    case STATUTS.RECUE:
      return !fait(d.accuseEnvoyeLe) ? 1 : d.devisStatut !== DEVIS.VALIDE ? 2 : 3;
    case STATUTS.DEVIS_ENVOYE:
      return 4;
    case STATUTS.CONFIRMEE:
      return 5;
    case STATUTS.EN_PRODUCTION:
      return fait(d.dateFinProduction) ? 7 : 6;
    case STATUTS.PRETE_LIVRAISON:
      return 8;
    case STATUTS.BL_EMIS:
      return 9;
    case STATUTS.EXPEDIEE:
      return 10;
    case STATUTS.LIVREE:
      return 11;
    case STATUTS.CLOTUREE:
      return 12;
    default:
      return 0;
  }
}

// ─────────────────────────── Actions ───────────────────────────

export type ValeurChamp = string | number | boolean;
export type Saisie = Record<string, ValeurChamp | undefined>;

export interface Champ {
  cle: string;
  label: string;
  type: "text" | "textarea" | "select" | "checkbox" | "number";
  requis?: boolean;
  options?: { value: string; label: string }[];
  aide?: string;
}

export interface Condition {
  label: string;
  ok: boolean;
  /** Rôles qui peuvent lever la condition (« Ma file » : à faire pour eux, en attente pour les autres). */
  par?: Role[];
  /** Levée par un dépôt ou une saisie, pas par une action de la procédure : proposée comme tâche à `par`. */
  saisie?: boolean;
}

export interface Contexte {
  maintenant: Date;
  par: string;
}

export interface DemandeDocument {
  type: TypeDocument;
  /** Motif d'annulation du document actif remplacé. */
  motifRemplacement?: string;
}

export interface ActionDef {
  id: string;
  label: string;
  description: string;
  etape: number;
  de: Statut[];
  /** Statut atteint ; absent = action de saisie qui ne change pas le statut. */
  vers?: Statut;
  roles: Role[];
  variante?: "default" | "outline" | "destructive";
  visible?: (d: Dossier) => boolean;
  champs?: Champ[];
  conditions?: (d: Dossier) => Condition[];
  /** Mises en garde affichées avec l'action, sans la bloquer. */
  avertissements?: (d: Dossier) => string[];
  /** Contrôles dépendant de la saisie (erreurs supplémentaires de `verifier`). */
  valider?: (d: Dossier, s: Saisie) => string[];
  /** Champs Prisma `Commande` à écrire (hors statut). */
  effets?: (d: Dossier, s: Saisie, ctx: Contexte) => Record<string, unknown>;
  /** Champs Prisma `Devis` à écrire sur le devis courant (même transaction). */
  effetsDevis?: (d: Dossier, s: Saisie, ctx: Contexte) => Record<string, unknown>;
  /** Le devis courant passe « Remplacé » et une nouvelle version brouillon est créée. */
  nouvelleVersionDevis?: boolean;
  /** Documents à (ré)émettre dans la transaction : l'actif éventuel est annulé (motif), version + 1 créée. */
  documents?: (d: Dossier, s: Saisie, ctx: Contexte) => DemandeDocument[];
  /** Tentative de livraison : ouverte à la remise au livreur, close (livrée / échec) au retour. */
  tentative?: "ouvrir" | "livree" | "echec";
  /**
   * Avenant (§6.3) : `etablir` copie la version acceptée en brouillon d'avenant (motif = saisie `motif`) ;
   * `valider` : les autres versions acceptées passent « Remplacé » (l'avenant devient la version en vigueur).
   */
  avenant?: "etablir" | "valider";
  /** Facture : `emettre` crée la facture (numéro FAC, instantané) ; `annuler` annule la facture active (motif). */
  facture?: "emettre" | "annuler";
  /**
   * Contrôle de crédit client (lib/credit) avant l'action : `nouvelle` ajoute le devis courant à l'encours,
   * `avenant` l'écart de l'avenant. Bloquant, sauf dérogation du gérant ou de l'administrateur (motif tracé).
   */
  controleCredit?: "nouvelle" | "avenant";
  /** Commentaire de l'historique. */
  commentaire?: (d: Dossier, s: Saisie) => string;
}

const CANAUX = ["Email", "WhatsApp", "Téléphone", "Sur place"].map((c) => ({ value: c, label: c }));
const MODES_RECEPTION = [
  { value: "RETRAIT", label: "Retrait par le client" },
  { value: "LIVRAISON", label: "Livraison par un livreur" },
];

/** Statuts où un avenant peut être établi, validé ou abandonné (après confirmation, avant clôture). */
const STATUTS_AVENANT: Statut[] = [
  STATUTS.CONFIRMEE,
  STATUTS.EN_PRODUCTION,
  STATUTS.PRETE_LIVRAISON,
  STATUTS.BL_EMIS,
  STATUTS.EXPEDIEE,
  STATUTS.LIVREE,
];

const MATIERES_SUPPORT = ["Bois 18 mm", "Bois 15 mm", "Bois 12 mm", "Autre"].map((m) => ({ value: m, label: m }));

const txt = (s: Saisie, k: string) => String(s[k] ?? "").trim();
const coche = (s: Saisie, k: string) => s[k] === true;
/** Nouveau délai saisi à l'anomalie : null si vide ou 0 (champ facultatif), NaN si illisible. */
const nouveauDelai = (s: Saisie): number | null => {
  const v = txt(s, "nouveauDelaiJ");
  return v === "" || Number(v) === 0 ? null : Number(v);
};
const motif: Champ = { cle: "motif", label: "Motif", type: "textarea", requis: true };
const champsMode: Champ[] = [
  { cle: "mode", label: "Mode de réception", type: "select", requis: true, options: MODES_RECEPTION },
  { cle: "adresse", label: "Adresse de livraison (obligatoire en livraison)", type: "textarea" },
];
/** Adresse obligatoire quand la forme est livrée. */
const validerAdresse = (_d: Dossier, s: Saisie) =>
  txt(s, "mode") === "LIVRAISON" && !txt(s, "adresse") ? ["Champ obligatoire : adresse de livraison (mode livraison)"] : [];
/** Avenant en cours : le devis courant est un brouillon d'avenant. */
export const avenantEnCours = (d: Dossier) => !!d.devisAvenant && d.devisStatut === DEVIS.BROUILLON;
/** Commande entièrement encaissée (reste à payer = 0). */
const soldee = (d: Dossier) => d.prix > 0 && d.reste <= 0.004;
/** Le montant du devis accepté correspond au montant dû (sinon : avenant requis). */
const devisConforme = (d: Dossier) =>
  d.devisAccepteMontant !== null &&
  d.devisAccepteMontant !== undefined &&
  rapprochement({ montantDevis: d.devisAccepteMontant, prix: d.prix, montantFacture: null, encaisse: null }).ok;
/** Demande de document, avec motif d'annulation si un document de ce type est déjà actif. */
const siActif = (d: Dossier, type: TypeDocument, motifRemplacement: string): DemandeDocument =>
  d.docActifs?.[type] ? { type, motifRemplacement } : { type };

/** Conditions de clôture — « règle d'or » (section 11 du document). */
function conditionsCloture(d: Dossier): Condition[] {
  const conds: Condition[] = [
    { label: "Bon de livraison signé", ok: fait(d.blSigneLe) || estImport(d), par: ["administration"] },
    {
      label: "Tracé archivé (tracé client ou converti déposé)",
      ok: nbFichiersType(d, "TRACE_CLIENT", "TRACE_CONVERTI") > 0 || estImport(d),
      par: ["technique", "administration"],
      saisie: true,
    },
    { label: "Solde financier encaissé (reste à payer = 0)", ok: d.reste <= 0.004, par: ["finance", "administration"] },
  ];
  if (estImport(d)) return conds;
  // La facture n'est plus une condition de clôture : elle s'émet à la demande une fois la commande soldée
  const r = rapprochement({
    montantDevis: d.devisAccepteMontant ?? null,
    prix: d.prix,
    montantFacture: d.factureMontantTtc ?? null,
    encaisse: d.prix - d.reste,
  });
  conds.push({ label: "Rapprochement devis / facture / encaissé sans écart", ok: r.ok, par: ["finance", "gerant"] });
  return conds;
}

export const ACTIONS: ActionDef[] = [
  // ── Étape 1 — réception ──
  {
    id: "accuser_reception",
    label: "Accusé de réception envoyé",
    description: "Le client a reçu son numéro de commande.",
    etape: 1,
    de: [STATUTS.RECUE],
    roles: ["administration"],
    variante: "outline",
    visible: (d) => !fait(d.accuseEnvoyeLe),
    champs: [{ cle: "canal", label: "Canal", type: "select", requis: true, options: CANAUX }],
    effets: (_d, s, ctx) => ({ accuseEnvoyeLe: ctx.maintenant, accuseCanal: txt(s, "canal") }),
    commentaire: (_d, s) => `Accusé de réception envoyé (${txt(s, "canal")})`,
  },
  // ── Cas B — pas de tracé : l'administration demande sa conception au service technique ──
  {
    id: "demander_trace",
    label: "Demander la conception du tracé",
    description: "Cas B : le dessin, le modèle ou la boîte est transmis au service technique pour faire le tracé.",
    etape: 1,
    de: [STATUTS.RECUE],
    roles: ["administration"],
    variante: "outline",
    visible: (d) => estCasB(d) && !fait(d.demandeTraceLe) && !fait(d.traceValideLe),
    champs: [
      {
        cle: "note",
        label: "Consignes pour le service technique",
        type: "textarea",
        aide: "Ce qui a été reçu (dessin, photo, boîte, échantillon), dimensions connues, délai souhaité.",
      },
    ],
    effets: (_d, s, ctx) => ({
      demandeTraceLe: ctx.maintenant,
      demandeTracePar: ctx.par,
      demandeTraceNote: txt(s, "note") || null,
    }),
    commentaire: (_d, s) =>
      ["Demande de conception du tracé transmise au service technique", txt(s, "note")].filter(Boolean).join(" — "),
  },
  // ── Étape 2 — devis préparé par l'administration, validé par le gérant ──
  {
    id: "soumettre_devis",
    label: "Soumettre le devis au gérant",
    description: "Le devis (lignes, coefficient, délai) est proposé au gérant pour validation.",
    etape: 2,
    de: [STATUTS.RECUE],
    // L'administration prépare et soumet ; le gérant valide (ou demande un ajustement)
    roles: ["administration"],
    visible: (d) => d.devisStatut === DEVIS.BROUILLON,
    conditions: (d) => [
      { label: "Client identifié", ok: d.clientId !== null, par: ["administration"], saisie: true },
      { label: "Au moins une ligne de devis", ok: d.devisNbLignes > 0, par: ["administration"], saisie: true },
      { label: "Montant du devis supérieur à 0", ok: d.devisMontant > 0, par: ["administration"], saisie: true },
    ],
    effetsDevis: (d, _s, ctx) => ({
      statut: DEVIS.SOUMIS,
      proposePar: ctx.par,
      proposeLe: ctx.maintenant,
      estimationPreliminaire: estCasB(d) && !fait(d.traceValideLe),
    }),
    commentaire: (d) =>
      `Devis soumis au gérant : ${d.devisMontant} DA` +
      (estCasB(d) && !fait(d.traceValideLe) ? " (estimation préliminaire, tracé à convertir)" : ""),
  },
  {
    id: "valider_devis",
    label: "Valider le devis",
    description: "Le gérant valide le montant et le délai de production du devis soumis.",
    etape: 2,
    de: [STATUTS.RECUE],
    roles: ["gerant"],
    visible: (d) => d.devisStatut === DEVIS.SOUMIS,
    conditions: (d) => [
      { label: "Client identifié", ok: d.clientId !== null, par: ["administration", "gerant"] },
      { label: "Montant du devis supérieur à 0", ok: d.devisMontant > 0, par: ["administration", "gerant"] },
    ],
    effets: (d, _s, ctx) => ({
      prixChip7: d.devisMontant,
      delaiProductionJ: d.devisDelaiProductionJ ?? null,
      devisValideLe: ctx.maintenant,
      devisValidePar: ctx.par,
    }),
    effetsDevis: (_d, _s, ctx) => ({ statut: DEVIS.VALIDE, dateValidationGerant: ctx.maintenant, validePar: ctx.par }),
    commentaire: (d) => `Devis validé par le gérant : ${d.devisMontant} DA`,
  },
  {
    id: "ajuster_devis",
    label: "Demander un ajustement",
    description: "Le devis soumis repart en brouillon pour correction.",
    etape: 2,
    de: [STATUTS.RECUE],
    roles: ["gerant"],
    variante: "outline",
    visible: (d) => d.devisStatut === DEVIS.SOUMIS,
    champs: [motif],
    effetsDevis: (_d, s) => ({ statut: DEVIS.BROUILLON, motifAjustement: txt(s, "motif") }),
    commentaire: (_d, s) => `Devis à ajuster : ${txt(s, "motif")}`,
  },
  {
    id: "modifier_devis",
    label: "Modifier le devis",
    description: "Le devis validé, pas encore envoyé, repart en brouillon : il faudra le resoumettre au gérant.",
    etape: 2,
    de: [STATUTS.RECUE],
    roles: ["administration", "gerant"],
    variante: "outline",
    visible: (d) => d.devisStatut === DEVIS.VALIDE,
    champs: [motif],
    effets: () => ({ devisValideLe: null, devisValidePar: null }),
    effetsDevis: (_d, s) => ({
      statut: DEVIS.BROUILLON,
      dateValidationGerant: null,
      validePar: null,
      motifAjustement: txt(s, "motif"),
    }),
    commentaire: (_d, s) => `Devis validé rouvert pour modification : ${txt(s, "motif")}`,
  },
  // ── Étape 3 — envoi du devis ──
  {
    id: "envoyer_devis",
    label: "Devis envoyé au client",
    description: "Le devis validé a été transmis au client.",
    etape: 3,
    de: [STATUTS.RECUE],
    vers: STATUTS.DEVIS_ENVOYE,
    roles: ["administration", "gerant"],
    champs: [{ cle: "canal", label: "Canal d'envoi", type: "select", requis: true, options: CANAUX }],
    conditions: (d) => [
      { label: "Devis validé par le gérant", ok: fait(d.devisValideLe) && d.devisStatut === DEVIS.VALIDE, par: ["gerant"] },
      { label: "Montant du devis supérieur à 0", ok: d.prix > 0, par: ["gerant"] },
    ],
    effets: (_d, s, ctx) => ({ dateDevisEnvoye: ctx.maintenant, canalDevis: txt(s, "canal") }),
    effetsDevis: (_d, _s, ctx) => ({ statut: DEVIS.ENVOYE, dateReceptionClient: ctx.maintenant }),
    commentaire: (_d, s) => `Devis envoyé au client (${txt(s, "canal")})`,
  },
  // ── Étape 4 — réponse du client ──
  {
    id: "confirmer",
    label: "Client a accepté",
    description: "Point de non-retour commercial : le dossier part au service technique.",
    etape: 4,
    de: [STATUTS.DEVIS_ENVOYE],
    vers: STATUTS.CONFIRMEE,
    // Le gérant peut aussi confirmer : lui seul (avec l'administrateur) accorde la dérogation de crédit
    roles: ["administration", "gerant"],
    conditions: (d) => [
      { label: "Client identifié", ok: d.clientId !== null, par: ["administration", "gerant"], saisie: true },
    ],
    controleCredit: "nouvelle",
    // Pas de preuve demandée (décision du 2026-10-04) ; une preuve passée par l'API reste enregistrée
    effets: (_d, s, ctx) => ({
      dateConfirmation: ctx.maintenant,
      dateReceptionTechnique: ctx.maintenant,
      preuveConfirmation: txt(s, "preuve") || null,
    }),
    effetsDevis: (_d, _s, ctx) => ({ statut: DEVIS.ACCEPTE, dateValidationClient: ctx.maintenant }),
    commentaire: (_d, s) => ["Devis accepté par le client — commande confirmée", txt(s, "preuve")].filter(Boolean).join(" : "),
  },
  {
    id: "negocier",
    label: "Négociation / modification",
    description: "Retour à l'étape 2 : nouvelle version du devis à ajuster puis faire revalider par le gérant.",
    etape: 4,
    de: [STATUTS.DEVIS_ENVOYE],
    vers: STATUTS.RECUE,
    roles: ["administration"],
    variante: "outline",
    champs: [motif],
    effets: () => ({ devisValideLe: null, devisValidePar: null, dateDevisEnvoye: null }),
    // Le motif reste sur la version remplacée
    effetsDevis: (_d, s) => ({ motifAjustement: txt(s, "motif") }),
    nouvelleVersionDevis: true,
    commentaire: (_d, s) => `Négociation : ${txt(s, "motif")}`,
  },
  {
    id: "refuser",
    label: "Client a refusé",
    description: "La commande est clôturée comme « Annulée — non confirmée ».",
    etape: 4,
    de: [STATUTS.DEVIS_ENVOYE],
    vers: STATUTS.ANNULEE,
    roles: ["administration"],
    variante: "destructive",
    champs: [motif],
    effets: (_d, s, ctx) => ({
      dateAnnulation: ctx.maintenant,
      motifAnnulation: `Non confirmée — ${txt(s, "motif")}`,
    }),
    effetsDevis: (_d, _s, ctx) => ({ statut: DEVIS.REFUSE, dateRefus: ctx.maintenant }),
    commentaire: (_d, s) => `Annulée — non confirmée : ${txt(s, "motif")}`,
  },
  // ── Étape 5 — service technique ──
  {
    id: "valider_trace",
    label: "Tracé validé (technique)",
    description:
      "Cas A : tracé client vérifié. Cas B : modèle converti en tracé exploitable (dès la réception, sur demande de l'administration).",
    etape: 5,
    // Cas B : la conception du tracé peut précéder le devis, une fois demandée par l'administration
    de: [STATUTS.RECUE, STATUTS.CONFIRMEE],
    roles: ["technique"],
    visible: (d) =>
      !fait(d.traceValideLe) && (d.statut === STATUTS.CONFIRMEE || (estCasB(d) && fait(d.demandeTraceLe))),
    champs: [{ cle: "commentaire", label: "Commentaire (corrections, format, machine…)", type: "textarea" }],
    conditions: (d) => [
      estCasB(d)
        ? {
            label: "Tracé converti déposé (fichier « Tracé converti »)",
            ok: nbFichiersType(d, "TRACE_CONVERTI") > 0,
            par: ["technique"],
            saisie: true,
          }
        : {
            // Le fichier du client est déposé par l'administration, qui le reçoit
            label: "Tracé client déposé (fichier « Tracé fourni par le client »)",
            ok: nbFichiersType(d, "TRACE_CLIENT") > 0,
            par: ["administration"],
            saisie: true,
          },
    ],
    effets: (_d, _s, ctx) => ({ traceValideLe: ctx.maintenant, traceValidePar: ctx.par }),
    commentaire: (_d, s) => ["Tracé validé par le service technique", txt(s, "commentaire")].filter(Boolean).join(" — "),
  },
  {
    id: "valider_trace_client",
    label: "Tracé validé par le client",
    description: "Cas B : le tracé converti a été présenté au client et accepté (le prix reste celui du devis).",
    etape: 5,
    de: [STATUTS.CONFIRMEE],
    roles: ["technique", "administration"],
    visible: (d) => estCasB(d) && !fait(d.traceValideClientLe),
    champs: [{ cle: "preuve", label: "Preuve de validation client", type: "textarea", requis: true }],
    conditions: (d) => [
      { label: "Tracé converti validé par le service technique", ok: fait(d.traceValideLe), par: ["technique"] },
    ],
    effets: (_d, s, ctx) => ({ traceValideClientLe: ctx.maintenant, traceValideClientPreuve: txt(s, "preuve") }),
    commentaire: (_d, s) => `Tracé converti validé par le client : ${txt(s, "preuve")}`,
  },
  {
    id: "lancer_production",
    label: "Lancer la production",
    description: "Transmission du tracé validé à l'atelier avec l'ordre de production (OP).",
    etape: 5,
    de: [STATUTS.CONFIRMEE],
    vers: STATUTS.EN_PRODUCTION,
    roles: ["technique"],
    champs: [
      { cle: "typeLame", label: "Type de lame", type: "text", requis: true },
      { cle: "matiereSupport", label: "Matière support", type: "select", requis: true, options: MATIERES_SUPPORT },
      { cle: "commentaire", label: "Commentaire", type: "textarea" },
    ],
    conditions: (d) => {
      const conds: Condition[] = [
        { label: "Tracé validé par le service technique", ok: fait(d.traceValideLe), par: ["technique"] },
      ];
      if (estCasB(d)) {
        conds.push({
          label: "Tracé converti validé par le client (cas B)",
          ok: fait(d.traceValideClientLe),
          par: ["technique", "administration"],
        });
      }
      conds.push({
        label: "Fichier de production (format machine) déposé",
        ok: nbFichiersType(d, "FICHIER_MACHINE") > 0 || estImport(d),
        par: ["technique"],
        saisie: true,
      });
      return conds;
    },
    // L'acompte prévu au devis ne bloque pas le lancement : il est rappelé
    avertissements: (d) =>
      (d.acompteRestant ?? 0) > 0.004 ? [`Acompte non encaissé : ${d.acompteRestant} DA restent à encaisser`] : [],
    effets: (_d, s, ctx) => ({
      dateProduction: ctx.maintenant,
      typeLame: txt(s, "typeLame"),
      matiereSupport: txt(s, "matiereSupport"),
    }),
    documents: (d) => [siActif(d, "OP", "Nouveau lancement de la production")],
    commentaire: (_d, s) =>
      [`Production lancée — lame ${txt(s, "typeLame")}, ${txt(s, "matiereSupport")}`, txt(s, "commentaire")]
        .filter(Boolean)
        .join(" — "),
  },
  // ── Étape 6 — production ──
  {
    id: "fin_production",
    label: "Fin de production",
    description: "Forme conforme au tracé, contrôle dimensionnel validé, numéro gravé/étiqueté.",
    etape: 6,
    de: [STATUTS.EN_PRODUCTION],
    roles: ["atelier"],
    visible: (d) => !fait(d.dateFinProduction),
    champs: [
      { cle: "controle", label: "Contrôle qualité effectué et conforme", type: "checkbox", requis: true },
      { cle: "identification", label: "Numéro de commande gravé / étiqueté sur la forme", type: "checkbox", requis: true },
      { cle: "commentaire", label: "Commentaire", type: "textarea" },
    ],
    effets: (_d, _s, ctx) => ({
      dateFinProduction: ctx.maintenant,
      controleQualiteLe: ctx.maintenant,
      controleQualitePar: ctx.par,
    }),
    commentaire: (_d, s) => ["Fin de production — contrôle qualité OK", txt(s, "commentaire")].filter(Boolean).join(" — "),
  },
  {
    id: "signaler_anomalie",
    label: "Signaler une anomalie",
    description: "Défaut ou non-conformité : reprise ou refabrication, délai réévalué.",
    etape: 6,
    de: [STATUTS.EN_PRODUCTION],
    roles: ["atelier", "technique"],
    variante: "outline",
    champs: [
      { cle: "description", label: "Description de l'anomalie", type: "textarea", requis: true },
      {
        cle: "traitement",
        label: "Traitement",
        type: "select",
        requis: true,
        options: [
          { value: "Reprise", label: "Reprise" },
          { value: "Refabrication", label: "Refabrication" },
        ],
      },
      { cle: "nouveauDelaiJ", label: "Nouveau délai de production (jours)", type: "number" },
      { cle: "clientInforme", label: "Client informé de l'anomalie et du délai", type: "checkbox" },
    ],
    valider: (_d, s) => {
      const v = nouveauDelai(s);
      return v !== null && !(Number.isInteger(v) && v > 0)
        ? ["Nouveau délai de production : nombre de jours entier positif attendu"]
        : [];
    },
    // Une anomalie annule une fin de production déjà déclarée
    effets: (_d, s, ctx) => {
      const e: Record<string, unknown> = {
        dateFinProduction: null,
        controleQualiteLe: null,
        controleQualitePar: null,
        nbReprises: { increment: 1 },
      };
      const delai = nouveauDelai(s);
      if (delai !== null) e.delaiProductionJ = delai;
      if (coche(s, "clientInforme")) e.clientInformeAnomalieLe = ctx.maintenant;
      return e;
    },
    // Refabrication : l'ordre de production est réémis
    documents: (_d, s) =>
      txt(s, "traitement") === "Refabrication" ? [{ type: "OP", motifRemplacement: txt(s, "description") }] : [],
    commentaire: (_d, s) =>
      [
        `Anomalie (${txt(s, "traitement")}) : ${txt(s, "description")}`,
        nouveauDelai(s) !== null ? `nouveau délai ${nouveauDelai(s)} j` : "",
        coche(s, "clientInforme") ? "client informé" : "",
      ]
        .filter(Boolean)
        .join(" — "),
  },
  // ── Étape 7 — transfert atelier → administration ──
  {
    id: "receptionner",
    label: "Réceptionner la forme",
    description: "L'administration reçoit la forme et la stocke en zone d'expédition.",
    etape: 7,
    de: [STATUTS.EN_PRODUCTION],
    vers: STATUTS.PRETE_LIVRAISON,
    roles: ["administration", "atelier"],
    champs: [
      { cle: "verification", label: "Numéro de commande vérifié sur la forme", type: "checkbox", requis: true },
      { cle: "emplacement", label: "Emplacement de stockage", type: "text", requis: true },
    ],
    conditions: (d) => [
      { label: "Fin de production déclarée", ok: fait(d.dateFinProduction), par: ["atelier"] },
      { label: "Contrôle qualité validé", ok: fait(d.controleQualiteLe), par: ["atelier"] },
    ],
    effets: (_d, s, ctx) => ({ dateRecuperation: ctx.maintenant, emplacementStockage: txt(s, "emplacement") }),
    commentaire: (_d, s) => ["Forme réceptionnée par l'administration", txt(s, "emplacement")].filter(Boolean).join(" — "),
  },
  // ── Étape 8 — bon de livraison ──
  {
    id: "emettre_bl",
    label: "Émettre le bon de livraison",
    description: "Document de sortie officiel — choix du mode de réception.",
    etape: 8,
    de: [STATUTS.PRETE_LIVRAISON],
    vers: STATUTS.BL_EMIS,
    roles: ["administration"],
    champs: champsMode,
    valider: validerAdresse,
    effets: (_d, s, ctx) => ({
      dateLogistique: ctx.maintenant,
      modeReception: txt(s, "mode"),
      adresseLivraison: txt(s, "adresse") || null,
    }),
    documents: (d) => [siActif(d, "BL", "Nouvelle émission du bon de livraison")],
    commentaire: (_d, s) => `Bon de livraison émis — ${txt(s, "mode") === "RETRAIT" ? "retrait client" : "livraison"}`,
  },
  // ── Étape 9 — branchement logistique ──
  {
    id: "changer_mode",
    label: "Changer le mode de réception",
    description: "Passer de la livraison au retrait (ou l'inverse).",
    etape: 9,
    de: [STATUTS.BL_EMIS],
    roles: ["administration"],
    variante: "outline",
    champs: champsMode,
    valider: validerAdresse,
    effets: (_d, s) => ({ modeReception: txt(s, "mode"), adresseLivraison: txt(s, "adresse") || null }),
    documents: () => [{ type: "BL", motifRemplacement: "Changement de mode de réception" }],
    commentaire: (_d, s) => `Mode de réception : ${txt(s, "mode") === "RETRAIT" ? "retrait client" : "livraison"}`,
  },
  {
    id: "planifier_retrait",
    label: "Planifier le retrait",
    description: "Créneau de retrait convenu avec le client.",
    etape: 9,
    de: [STATUTS.BL_EMIS],
    roles: ["administration"],
    variante: "outline",
    visible: (d) => d.modeReception === "RETRAIT",
    champs: [{ cle: "creneau", label: "Créneau de retrait", type: "text", requis: true }],
    effets: (_d, s) => ({ creneauRetrait: txt(s, "creneau") }),
    commentaire: (_d, s) => `Retrait planifié : ${txt(s, "creneau")}`,
  },
  {
    id: "remettre_client",
    label: "Remis au client (retrait)",
    description: "Remise contre signature du bon de livraison.",
    etape: 9,
    de: [STATUTS.BL_EMIS],
    vers: STATUTS.LIVREE,
    roles: ["administration"],
    visible: (d) => d.modeReception === "RETRAIT",
    champs: [
      { cle: "recuPar", label: "Reçu par (nom)", type: "text", requis: true },
      { cle: "identiteVerifiee", label: "Identité de la personne vérifiée", type: "checkbox", requis: true },
      { cle: "tiers", label: "Retiré par un tiers", type: "checkbox" },
      { cle: "procuration", label: "Procuration écrite reçue (obligatoire si tiers)", type: "checkbox" },
    ],
    valider: (_d, s) =>
      coche(s, "tiers") && !coche(s, "procuration") ? ["Retrait par un tiers : procuration écrite obligatoire"] : [],
    conditions: (d) => [
      { label: "Mode de réception : retrait client", ok: d.modeReception === "RETRAIT", par: ["administration"] },
      {
        label: "Bon de livraison signé déposé",
        ok: nbFichiersType(d, "BL_SIGNE") > 0 || estImport(d),
        par: ["administration"],
        saisie: true,
      },
    ],
    effets: (_d, s, ctx) => ({ dateLivraison: ctx.maintenant, recuParNom: txt(s, "recuPar"), blSigneLe: ctx.maintenant }),
    commentaire: (_d, s) =>
      `Livrée — retrait client, reçu par ${txt(s, "recuPar")}${coche(s, "tiers") ? " (tiers, procuration)" : ""}`,
  },
  // ── Étape 10 — livreur ──
  {
    id: "expedier",
    label: "Remis au livreur",
    description: "Le livreur a pris en charge la forme avec le BL original + un exemplaire à faire signer.",
    etape: 10,
    de: [STATUTS.BL_EMIS],
    vers: STATUTS.EXPEDIEE,
    roles: ["administration"],
    visible: (d) => d.modeReception === "LIVRAISON",
    champs: [
      { cle: "livreur", label: "Livreur (nom / entreprise)", type: "text", requis: true },
      { cle: "creneau", label: "Créneau de livraison", type: "text" },
      { cle: "consignes", label: "Consignes au livreur", type: "textarea" },
      {
        cle: "priseEnCharge",
        label: "Le livreur a confirmé la prise en charge (BL original + exemplaire à faire signer)",
        type: "checkbox",
        requis: true,
      },
    ],
    conditions: (d) => [
      { label: "Mode de réception : livraison", ok: d.modeReception === "LIVRAISON", par: ["administration"] },
    ],
    effets: (_d, s, ctx) => ({
      dateExpedition: ctx.maintenant,
      livreurNom: txt(s, "livreur"),
      creneauLivraison: txt(s, "creneau") || null,
      consignesLivraison: txt(s, "consignes") || null,
    }),
    tentative: "ouvrir",
    commentaire: (_d, s) => `Expédiée — livreur : ${txt(s, "livreur")}`,
  },
  {
    id: "confirmer_livraison",
    label: "Livraison confirmée",
    description: "Le livreur a confirmé la réception et rapporté le BL signé.",
    etape: 10,
    de: [STATUTS.EXPEDIEE],
    vers: STATUTS.LIVREE,
    roles: ["administration"],
    champs: [
      { cle: "recuPar", label: "Reçu par (nom)", type: "text", requis: true },
      { cle: "blSigne", label: "Bon de livraison signé retourné par le livreur", type: "checkbox", requis: true },
      { cle: "preuve", label: "Preuve de livraison (photo, accusé du livreur…)", type: "textarea" },
    ],
    conditions: (d) => [
      {
        label: "Bon de livraison signé déposé",
        ok: nbFichiersType(d, "BL_SIGNE") > 0 || estImport(d),
        par: ["administration"],
        saisie: true,
      },
    ],
    tentative: "livree",
    effets: (_d, s, ctx) => ({
      dateLivraison: ctx.maintenant,
      recuParNom: txt(s, "recuPar"),
      blSigneLe: ctx.maintenant,
      preuveLivraison: txt(s, "preuve") || null,
    }),
    commentaire: (_d, s) => `Livrée — reçu par ${txt(s, "recuPar")}`,
  },
  {
    id: "echec_livraison",
    label: "Échec de livraison",
    description: "Client absent, adresse erronée, dommage : la forme revient, nouveau créneau à convenir.",
    etape: 10,
    de: [STATUTS.EXPEDIEE],
    vers: STATUTS.BL_EMIS,
    roles: ["administration"],
    variante: "outline",
    champs: [motif],
    // La tentative close garde l'historique (livreur, créneau, motif)
    tentative: "echec",
    effets: () => ({ dateExpedition: null, creneauLivraison: null }),
    commentaire: (_d, s) => `Échec de livraison : ${txt(s, "motif")}`,
  },
  // ── Avenant (§6.3) — écart de montant après confirmation ──
  {
    id: "etablir_avenant",
    label: "Établir un avenant",
    description:
      "Le montant change après confirmation : nouvelle version du devis (copie de la version acceptée) à modifier puis valider.",
    etape: 0,
    de: STATUTS_AVENANT,
    roles: ["gerant"],
    variante: "outline",
    visible: (d) => !d.factureNumero && !avenantEnCours(d),
    champs: [motif],
    conditions: (d) => [{ label: "Devis accepté en vigueur", ok: d.devisStatut === DEVIS.ACCEPTE, par: ["gerant"] }],
    avenant: "etablir",
    commentaire: (_d, s) => `Avenant établi : ${txt(s, "motif")}`,
  },
  {
    id: "valider_avenant",
    label: "Valider l'avenant",
    description: "L'avenant remplace la version acceptée : le montant dû de la commande devient celui de l'avenant.",
    etape: 0,
    de: STATUTS_AVENANT,
    roles: ["gerant"],
    visible: (d) => avenantEnCours(d) && d.devisNbLignes > 0,
    champs: [{ cle: "communique", label: "Avenant communiqué au client", type: "checkbox", requis: true }],
    conditions: (d) => [
      { label: "Montant de l'avenant supérieur à 0", ok: d.devisMontant > 0, par: ["gerant"], saisie: true },
      { label: "Aucune facture active (annulez-la d'abord)", ok: !d.factureNumero, par: ["gerant"] },
    ],
    effets: (d) => ({ prixChip7: d.devisMontant }),
    effetsDevis: (_d, _s, ctx) => ({
      statut: DEVIS.ACCEPTE,
      dateValidationGerant: ctx.maintenant,
      validePar: ctx.par,
      dateReceptionClient: ctx.maintenant,
    }),
    controleCredit: "avenant",
    avenant: "valider",
    commentaire: (d) =>
      `Avenant validé et communiqué au client : ${d.devisAccepteMontant ?? d.prix} DA → ${d.devisMontant} DA`,
  },
  {
    id: "abandonner_avenant",
    label: "Abandonner l'avenant",
    description: "L'avenant en cours est abandonné : la version acceptée reste en vigueur.",
    etape: 0,
    de: STATUTS_AVENANT,
    roles: ["gerant"],
    variante: "outline",
    visible: avenantEnCours,
    champs: [motif],
    effetsDevis: (_d, s, ctx) => ({
      statut: DEVIS.REFUSE,
      dateRefus: ctx.maintenant,
      motifAjustement: `Avenant abandonné : ${txt(s, "motif")}`,
    }),
    commentaire: (_d, s) => `Avenant abandonné : ${txt(s, "motif")}`,
  },
  // ── Étape 11 — facturation et clôture ──
  {
    id: "emettre_facture",
    label: "Émettre la facture",
    description: "Facture établie depuis le devis accepté, une fois la commande soldée (reste à payer = 0).",
    etape: 11,
    de: [STATUTS.BL_EMIS, STATUTS.EXPEDIEE, STATUTS.LIVREE, STATUTS.CLOTUREE],
    roles: ["finance", "gerant"],
    visible: (d) => !d.factureNumero && soldee(d),
    conditions: (d) => [
      { label: "Commande soldée (reste à payer = 0)", ok: soldee(d), par: ["finance", "administration"] },
      {
        label: "Montant du devis accepté = montant de la commande (sinon avenant requis)",
        ok: devisConforme(d),
        par: ["gerant"],
      },
      { label: "Aucun avenant en cours", ok: !avenantEnCours(d), par: ["gerant"] },
    ],
    facture: "emettre",
    commentaire: (d) => `Facture émise : ${d.prix} DA TTC`,
  },
  {
    id: "annuler_facture",
    label: "Annuler la facture",
    description: "La facture active est annulée (elle reste consultable) ; une nouvelle facture pourra être émise.",
    etape: 11,
    de: STATUTS_COMMANDE.filter((s) => s !== STATUTS.CLOTUREE),
    roles: ["gerant"],
    variante: "destructive",
    visible: (d) => !!d.factureNumero,
    champs: [motif],
    facture: "annuler",
    commentaire: (d, s) => `Facture ${d.factureNumero ?? ""} annulée : ${txt(s, "motif")}`,
  },
  {
    id: "cloturer",
    label: "Clôturer la commande",
    description: "BL signé + tracé archivé + solde encaissé (rapprochement sans écart).",
    etape: 11,
    de: [STATUTS.LIVREE],
    vers: STATUTS.CLOTUREE,
    roles: ["finance", "gerant"],
    conditions: conditionsCloture,
    effets: (_d, _s, ctx) => ({ dateCloture: ctx.maintenant }),
    commentaire: () => "Commande clôturée — soldée",
  },
  // ── Hors flux ──
  {
    id: "annuler",
    label: "Annuler la commande",
    description: "Commande abandonnée (décision du gérant).",
    etape: 0,
    de: [
      STATUTS.RECUE,
      STATUTS.DEVIS_ENVOYE,
      STATUTS.CONFIRMEE,
      STATUTS.EN_PRODUCTION,
      STATUTS.PRETE_LIVRAISON,
      STATUTS.BL_EMIS,
    ],
    vers: STATUTS.ANNULEE,
    roles: ["gerant"],
    variante: "destructive",
    champs: [motif],
    // Une facture active ne reste pas sur une commande annulée
    conditions: (d) => (d.factureNumero ? [{ label: "Facture annulée au préalable", ok: false, par: ["gerant"] }] : []),
    effets: (_d, s, ctx) => ({ dateAnnulation: ctx.maintenant, motifAnnulation: txt(s, "motif") }),
    // Un devis pas encore accepté par le client ne doit plus apparaître comme à envoyer ou en attente
    effetsDevis: (d, _s, ctx) =>
      d.devisStatut && d.devisStatut !== DEVIS.ACCEPTE ? { statut: DEVIS.REFUSE, dateRefus: ctx.maintenant } : {},
    commentaire: (_d, s) => `Annulée : ${txt(s, "motif")}`,
  },
  {
    id: "forcer",
    label: "Forcer le statut",
    description: "Correction exceptionnelle, tracée dans l'historique.",
    etape: 0,
    de: STATUTS_COMMANDE,
    roles: ["gerant"],
    variante: "outline",
    champs: [
      {
        cle: "statut",
        label: "Nouveau statut",
        type: "select",
        requis: true,
        options: STATUTS_COMMANDE.map((s) => ({ value: s, label: s })),
      },
      motif,
    ],
    commentaire: (d, s) => `Statut forcé (${d.statut} → ${txt(s, "statut")}) : ${txt(s, "motif")}`,
  },
  // Pipeline : déplacement libre d'une carte entre les colonnes des commandes (décision du 2026-10-04) —
  // aucune condition, aucun motif ; tracé dans l'historique. Pas proposé dans la fiche.
  // Réservé à l'administrateur depuis le 2026-12-15 (aucun rôle : peutAgir laisse passer l'admin seul).
  {
    id: "deplacer",
    label: "Déplacer dans le pipeline",
    description: "Changement de statut libre depuis le pipeline, tracé dans l'historique.",
    etape: 0,
    de: STATUTS_PIPELINE,
    roles: [],
    // Un devis refusé (annulé avant acceptation) n'est pas dans le pipeline
    visible: (d) => !auStadeDevis(d),
    champs: [
      {
        cle: "statut",
        label: "Nouveau statut",
        type: "select",
        requis: true,
        options: STATUTS_PIPELINE.map((s) => ({ value: s, label: s })),
      },
    ],
    commentaire: (d, s) => `Déplacé dans le pipeline : ${d.statut} → ${txt(s, "statut")}`,
  },
];

export function getAction(id: string): ActionDef | undefined {
  return ACTIONS.find((a) => a.id === id);
}

/** Statut visé par l'action (l'action « forcer » le lit dans la saisie). */
export function statutCible(action: ActionDef, s: Saisie): Statut | undefined {
  if (action.id === "forcer") {
    const v = txt(s, "statut");
    return (STATUTS_COMMANDE as string[]).includes(v) ? (v as Statut) : undefined;
  }
  if (action.id === "deplacer") {
    const v = txt(s, "statut");
    return (STATUTS_PIPELINE as string[]).includes(v) ? (v as Statut) : undefined;
  }
  return action.vers;
}

/** Actions proposées pour ce dossier (avant filtrage par rôle). */
export function actionsDisponibles(d: Dossier): ActionDef[] {
  return ACTIONS.filter(
    (a) => (a.de as string[]).includes(d.statut) && (a.visible ? a.visible(d) : true)
  );
}

export function peutAgir(action: ActionDef, roles: readonly string[], estAdmin: boolean): boolean {
  return estAdmin || action.roles.some((r) => roles.includes(r));
}

/** Contrôle complet d'une action : statut de départ, champs obligatoires, conditions bloquantes. */
export function verifier(action: ActionDef, d: Dossier, s: Saisie): { ok: boolean; erreurs: string[] } {
  const erreurs: string[] = [];
  if (!(action.de as string[]).includes(d.statut)) {
    erreurs.push(`Action « ${action.label} » impossible depuis le statut « ${d.statut} »`);
  }
  if (action.visible && !action.visible(d)) {
    erreurs.push(`Action « ${action.label} » non applicable à cette commande`);
  }
  for (const c of action.champs ?? []) {
    if (!c.requis) continue;
    const v = s[c.cle];
    const manquant =
      c.type === "checkbox"
        ? v !== true
        : c.type === "number"
          ? !(Number(v) > 0)
          : !String(v ?? "").trim() || (c.options ? !c.options.some((o) => o.value === String(v)) : false);
    if (manquant) erreurs.push(c.type === "checkbox" ? `À confirmer : ${c.label}` : `Champ obligatoire : ${c.label}`);
  }
  if ((action.id === "forcer" || action.id === "deplacer") && !statutCible(action, s)) erreurs.push("Statut inconnu");
  erreurs.push(...(action.valider?.(d, s) ?? []));
  for (const c of action.conditions?.(d) ?? []) {
    if (!c.ok) erreurs.push(`Condition non remplie : ${c.label}`);
  }
  return { ok: erreurs.length === 0, erreurs };
}
