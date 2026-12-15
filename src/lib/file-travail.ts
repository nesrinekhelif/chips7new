// CHIP7 — File de travail (« Ma file ») : ce que l'utilisateur connecté peut faire maintenant.
// Pur (aucun accès base) : lit les actions de lib/workflow sur des dossiers déjà chargés (lib/dossier).

import {
  ETAPES,
  ROLES,
  STATUTS,
  actionsDisponibles,
  etapeCourante,
  peutAgir,
  type ActionDef,
  type Condition,
  type Dossier,
  type Role,
} from "./workflow";

/**
 * Actions d'exception, jamais proposées dans la file : corrections (forcer, annuler, annuler la facture)
 * et actions « sur incident » ouvertes en permanence (avenant, anomalie), qui rempliraient la file
 * de toutes les commandes en cours.
 */
export const ACTIONS_EXCEPTION = ["forcer", "deplacer", "changer_mode", "annuler", "annuler_facture", "etablir_avenant", "signaler_anomalie"];

/** Tâches hors procédure ajoutées à la file (pas de transition : elles se font dans une section de la fiche). */
export const TACHES = {
  PREPARER_DEVIS: "preparer_devis",
  ENCAISSER_ACOMPTE: "encaisser_acompte",
  ENCAISSER_SOLDE: "encaisser_solde",
} as const;

/** Rôles qui préparent le devis (les mêmes que « Soumettre le devis au gérant »). */
const ROLES_DEVIS: Role[] = ["administration"];
/** Rôles qui encaissent : la finance, et l'administration qui reçoit le client. */
const ROLES_ENCAISSEMENT: Role[] = ["administration", "finance"];
/** Statuts où l'acompte est attendu : de la confirmation au bon de livraison (ensuite, c'est le solde). */
const STATUTS_ACOMPTE: string[] = [STATUTS.CONFIRMEE, STATUTS.EN_PRODUCTION, STATUTS.PRETE_LIVRAISON];
/** Statuts où le solde est attendu : du bon de livraison à la clôture. */
const STATUTS_SOLDE: string[] = [STATUTS.BL_EMIS, STATUTS.EXPEDIEE, STATUTS.LIVREE];
/** Tolérance d'arrondi (centimes), comme lib/finance-statut. */
const TOLERANCE = 0.004;

/** Délais (Paramètres) qui datent l'échéance d'une commande dans la file. */
export interface DelaisFile {
  /** Délai maximal d'une étape sans délai propre (jours). */
  delaiMaxEtapeJ: number;
  /** Entre la validation du devis par le gérant et son envoi (heures). */
  delaiEnvoiDevisH: number;
  /** Validité d'un devis envoyé (jours), à défaut de celle du devis. */
  validiteDevisJ: number;
}

export const DELAIS_DEFAUT: DelaisFile = { delaiMaxEtapeJ: 2, delaiEnvoiDevisH: 24, validiteDevisJ: 30 };

type DateLike = Date | string | null | undefined;

export interface ResumeCommande {
  id: number;
  numeroCommande: string;
  clientNom: string | null;
  statut: string;
  dateCommande: Date | string;
  /** Dernière action de procédure (historique) ; à défaut, la date de commande. */
  depuis?: DateLike;
  /** Lancement de la production et délai promis (jours). */
  dateProduction?: DateLike;
  delaiProductionJ?: number | null;
  /** Validité du devis courant (jours). */
  validiteDevisJ?: number | null;
  /** Devis courant : la file le présente à la place de la commande pour les actions sur le devis. */
  devis?: DevisFile | null;
}

export interface DevisFile {
  numero: string;
  version: number;
  /** Absent pour qui ne voit pas les montants (rbac.voitMontants). */
  montant?: number;
  statut: string;
}

/**
 * `prete` : faisable tout de suite ; `a_faire` : il reste un dépôt ou une saisie à faire soi-même (`consignes`) ;
 * `attente` : dépend d'un autre rôle (`attend`) ou d'une action précédente.
 */
export type EtatAction = "prete" | "a_faire" | "attente";

/** Section de la fiche commande où se fait le travail. */
export type Ancre = "procedure" | "devis" | "finance" | "fichiers";

export interface ActionFile {
  id: string;
  label: string;
  etape: number;
  etat: EtatAction;
  /** Au moins une condition bloquante non remplie. */
  bloquee: boolean;
  /** Libellés des conditions non remplies. */
  manquantes: string[];
  /** Parmi elles, celles que l'utilisateur lève lui-même par un dépôt ou une saisie. */
  consignes: string[];
  /** Rôles dont dépendent les autres conditions non remplies. */
  attend: Role[];
  /** Rôles de l'utilisateur concernés par cette action (regroupement de l'affichage). */
  roles: Role[];
  /** Action de la procédure (formulaire de la fiche) ; sinon tâche à faire dans la section `ancre`. */
  procedure: boolean;
  ancre: Ancre;
  /** Montant à encaisser (tâches d'encaissement). */
  montant?: number;
  /** Action d'un autre rôle que cette tâche débloque. */
  pour?: string;
}

export interface ElementFile {
  commandeId: number;
  numeroCommande: string;
  clientNom: string | null;
  statut: string;
  etape: number;
  etapeTitre: string;
  /** ISO 8601. */
  dateCommande: string;
  /** Dernière action de procédure (ISO 8601) et nombre de jours écoulés depuis. */
  depuis: string;
  ageJ: number;
  /** Échéance de l'étape (ISO 8601), dépassée ou non, et jours de retard. */
  echeance: string;
  enRetard: boolean;
  retardJ: number;
  actions: ActionFile[];
  devis: DevisFile | null;
  /** Union des rôles concernés par les actions. */
  roles: Role[];
}

/** Rôles affichés en sections : tous pour un administrateur, sinon les rôles connus de l'utilisateur. */
export function rolesAffiches(roles: readonly string[], estAdmin: boolean): Role[] {
  return estAdmin ? [...ROLES] : ROLES.filter((r) => roles.includes(r));
}

export const titreEtape = (num: number): string => ETAPES.find((e) => e.num === num)?.titre ?? "—";
const phaseDe = (num: number) => ETAPES.find((e) => e.num === num)?.phase;

/**
 * Rôles de l'utilisateur concernés par l'action : ceux de l'action qu'il détient (tous pour un administrateur),
 * restreints aux rôles de l'étape de l'action (ETAPES) quand l'intersection n'est pas vide.
 */
export function rolesConcernes(action: Pick<ActionDef, "roles" | "etape">, roles: readonly string[], estAdmin: boolean): Role[] {
  const siens = estAdmin ? action.roles : action.roles.filter((r) => roles.includes(r));
  const deLEtape = ETAPES.find((e) => e.num === action.etape)?.roles ?? [];
  const prioritaires = siens.filter((r) => deLEtape.includes(r));
  return prioritaires.length > 0 ? prioritaires : siens;
}

const JOUR_MS = 86_400_000;
const HEURE_MS = 3_600_000;
const ms = (d: DateLike): number | null => {
  if (d === null || d === undefined || d === "") return null;
  const t = (d instanceof Date ? d : new Date(d)).getTime();
  return Number.isNaN(t) ? null : t;
};

/**
 * Échéance de l'étape courante : délai d'envoi du devis validé (étape 3), validité du devis envoyé (étape 4),
 * délai de production promis (étape 6) ; ailleurs, dernière action + délai maximal par étape.
 */
export function echeanceEtape(etape: number, d: Dossier, c: ResumeCommande, p: DelaisFile): Date {
  const valide = ms(d.devisValideLe);
  if (etape === 3 && valide !== null) return new Date(valide + p.delaiEnvoiDevisH * HEURE_MS);
  const envoye = ms(d.dateDevisEnvoye);
  if (etape === 4 && envoye !== null) return new Date(envoye + (c.validiteDevisJ ?? p.validiteDevisJ) * JOUR_MS);
  const lancee = ms(c.dateProduction);
  if (etape === 6 && lancee !== null && c.delaiProductionJ) return new Date(lancee + c.delaiProductionJ * JOUR_MS);
  return new Date((ms(c.depuis) ?? ms(c.dateCommande) ?? 0) + p.delaiMaxEtapeJ * JOUR_MS);
}

/** Actions qui portent sur le devis : elles se traitent devant le devis (section Devis de la fiche). */
const ACTIONS_DEVIS = ["soumettre_devis", "valider_devis", "ajuster_devis", "valider_avenant"];

/** Action à traiter devant le devis plutôt que devant la commande. */
export const surDevis = (a: Pick<ActionFile, "id">) => ACTIONS_DEVIS.includes(a.id);

/** Section de la fiche où se lèvent les conditions de saisie d'une action (lignes du devis, sinon fichiers). */
const ancreSaisie = (actionId: string): Ancre => (ACTIONS_DEVIS.includes(actionId) ? "devis" : "fichiers");

/** Tâches hors procédure : devis à préparer, acompte et solde à encaisser. */
function tachesHorsProcedure(d: Dossier, roles: readonly string[], estAdmin: boolean): ActionFile[] {
  const tache = (id: string, label: string, etape: number, pour: Role[], ancre: Ancre, montant?: number): ActionFile => ({
    id,
    label,
    etape,
    etat: "prete",
    bloquee: false,
    manquantes: [],
    consignes: [],
    attend: [],
    roles: pour,
    procedure: false,
    ancre,
    ...(montant !== undefined && { montant }),
  });
  const taches: ActionFile[] = [];

  // Commande reçue sans aucun devis : sans cette tâche elle ne serait dans la file de personne
  if (d.statut === STATUTS.RECUE && d.devisStatut === null) {
    const pour = rolesConcernes({ roles: ROLES_DEVIS, etape: 2 }, roles, estAdmin);
    if (pour.length > 0) taches.push(tache(TACHES.PREPARER_DEVIS, "Préparer le devis", 2, pour, "devis"));
  }

  const encaisseurs = ROLES_ENCAISSEMENT.filter((r) => estAdmin || roles.includes(r));
  if (encaisseurs.length > 0) {
    const acompte = d.acompteRestant ?? 0;
    if (STATUTS_ACOMPTE.includes(d.statut) && acompte > TOLERANCE) {
      taches.push(tache(TACHES.ENCAISSER_ACOMPTE, "Encaisser l'acompte", 4, encaisseurs, "finance", acompte));
    }
    if (STATUTS_SOLDE.includes(d.statut) && d.reste > TOLERANCE) {
      taches.push(tache(TACHES.ENCAISSER_SOLDE, "Encaisser le solde", 11, encaisseurs, "finance", d.reste));
    }
  }
  return taches;
}

/**
 * File de travail : pour chaque commande, ce que l'utilisateur peut faire —
 * actions de la procédure (hors exceptions), tâches hors procédure (devis à préparer, encaissements)
 * et dépôts ou saisies qui débloquent l'action d'un autre rôle.
 * Seules les commandes avec au moins une ligne figurent ; tri par échéance (les retards d'abord).
 */
export function fileDeTravail(
  elements: { commande: ResumeCommande; dossier: Dossier }[],
  roles: readonly string[],
  estAdmin: boolean,
  options: { maintenant?: Date; delais?: DelaisFile } = {}
): ElementFile[] {
  const maintenant = (options.maintenant ?? new Date()).getTime();
  const delais = options.delais ?? DELAIS_DEFAUT;
  const file: ElementFile[] = [];

  for (const { commande, dossier } of elements) {
    const etape = etapeCourante(dossier);
    const proposees = actionsDisponibles(dossier).filter((a) => !ACTIONS_EXCEPTION.includes(a.id));

    const actions: ActionFile[] = proposees
      .filter((a) => peutAgir(a, roles, estAdmin))
      .map((a) => {
        const concernes = rolesConcernes(a, roles, estAdmin);
        // Un administrateur voit la file de chaque rôle : « les siens » sont alors ceux de l'action
        const siens: readonly string[] = estAdmin ? concernes : roles;
        const manquantes = (a.conditions?.(dossier) ?? []).filter((c) => !c.ok);
        const sienne = (c: Condition) => !c.par || c.par.some((r) => siens.includes(r));
        const consignes = manquantes.filter((c) => c.saisie && sienne(c));
        const autres = manquantes.filter((c) => !sienne(c));
        const etat: EtatAction =
          manquantes.length === 0 ? "prete" : consignes.length === manquantes.length ? "a_faire" : "attente";
        return {
          id: a.id,
          label: a.label,
          etape: a.etape,
          etat,
          bloquee: manquantes.length > 0,
          manquantes: manquantes.map((c) => c.label),
          consignes: consignes.map((c) => c.label),
          attend: ROLES.filter((r) => autres.some((c) => c.par?.includes(r))),
          roles: concernes,
          procedure: true,
          // Le gérant valide le devis en le voyant, pas la commande à l'aveugle
          ancre: etat === "a_faire" || ACTIONS_DEVIS.includes(a.id) ? ancreSaisie(a.id) : "procedure",
        } satisfies ActionFile;
      })
      // Une action en attente d'une étape ultérieure de la même phase (ex. envoi d'un devis pas encore validé)
      // attend simplement la fin de l'étape courante : ce n'est pas du travail à faire
      .filter((a) => !(a.etat === "attente" && a.etape > etape && phaseDe(a.etape) === phaseDe(etape)));

    // Dépôt ou saisie que l'utilisateur doit faire pour débloquer l'action d'un autre rôle
    const dejaVues = new Set<string>();
    for (const a of proposees) {
      if (peutAgir(a, roles, estAdmin)) continue;
      (a.conditions?.(dossier) ?? []).forEach((c, i) => {
        const pour = (c.par ?? []).filter((r) => roles.includes(r));
        if (c.ok || !c.saisie || pour.length === 0 || dejaVues.has(c.label)) return;
        dejaVues.add(c.label);
        actions.push({
          id: `fournir:${a.id}:${i}`,
          label: c.label,
          etape: a.etape,
          etat: "prete",
          bloquee: false,
          manquantes: [],
          consignes: [],
          attend: [],
          roles: pour,
          procedure: false,
          ancre: ancreSaisie(a.id),
          pour: a.label,
        });
      });
    }

    actions.push(...tachesHorsProcedure(dossier, roles, estAdmin));
    if (actions.length === 0) continue;

    const depuis = ms(commande.depuis) ?? ms(commande.dateCommande) ?? maintenant;
    const echeance = echeanceEtape(etape, dossier, commande, delais).getTime();
    file.push({
      commandeId: commande.id,
      numeroCommande: commande.numeroCommande,
      clientNom: commande.clientNom,
      statut: dossier.statut,
      etape,
      etapeTitre: titreEtape(etape),
      dateCommande: new Date(commande.dateCommande).toISOString(),
      depuis: new Date(depuis).toISOString(),
      ageJ: Math.max(0, Math.floor((maintenant - depuis) / JOUR_MS)),
      echeance: new Date(echeance).toISOString(),
      enRetard: maintenant > echeance,
      retardJ: Math.max(0, Math.floor((maintenant - echeance) / JOUR_MS)),
      actions,
      devis: commande.devis ?? null,
      roles: ROLES.filter((r) => actions.some((a) => a.roles.includes(r))),
    });
  }
  return file.sort((a, b) => a.echeance.localeCompare(b.echeance) || a.numeroCommande.localeCompare(b.numeroCommande));
}

/** Une action se traite maintenant : faisable, ou il ne manque qu'un dépôt / une saisie de l'utilisateur. */
export const aTraiter = (a: Pick<ActionFile, "etat">) => a.etat !== "attente";

/** Une commande est « prête » si au moins une de ses actions se traite maintenant. */
export const estPrete = (e: { actions: Pick<ActionFile, "etat">[] }) => e.actions.some(aTraiter);

/** Nombre de commandes avec au moins une action à traiter (badge du menu). */
export function nombrePretes(file: { actions: Pick<ActionFile, "etat">[] }[]): number {
  return file.filter(estPrete).length;
}

/**
 * Sections d'affichage par rôle (ordre de `roles`) : les commandes concernées par ce rôle,
 * réduites aux actions de ce rôle. Une commande peut figurer dans plusieurs sections.
 */
export function grouperParRole(
  file: ElementFile[],
  roles: readonly Role[]
): { role: Role; elements: ElementFile[] }[] {
  return roles.map((role) => ({
    role,
    elements: file
      .filter((e) => e.roles.includes(role))
      .map((e) => ({ ...e, actions: e.actions.filter((a) => a.roles.includes(role)) })),
  }));
}
