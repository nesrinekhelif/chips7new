// CHIP7 — File de travail (« Ma file ») : ce que l'utilisateur connecté peut faire maintenant.
// Pur (aucun accès base) : lit les actions de lib/workflow sur des dossiers déjà chargés (lib/dossier).

import {
  ETAPES,
  ROLES,
  actionsDisponibles,
  etapeCourante,
  peutAgir,
  type ActionDef,
  type Dossier,
  type Role,
} from "./workflow";

/**
 * Actions d'exception, jamais proposées dans la file : corrections (forcer, annuler, annuler la facture)
 * et actions « sur incident » ouvertes en permanence (avenant, anomalie), qui rempliraient la file
 * de toutes les commandes en cours.
 */
export const ACTIONS_EXCEPTION = ["forcer", "annuler", "annuler_facture", "etablir_avenant", "signaler_anomalie"];

export interface ResumeCommande {
  id: number;
  numeroCommande: string;
  clientNom: string | null;
  statut: string;
  dateCommande: Date | string;
}

export interface ActionFile {
  id: string;
  label: string;
  etape: number;
  /** Au moins une condition bloquante non remplie. */
  bloquee: boolean;
  /** Libellés des conditions non remplies. */
  manquantes: string[];
  /** Rôles de l'utilisateur concernés par cette action (regroupement de l'affichage). */
  roles: Role[];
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
  actions: ActionFile[];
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
export function rolesConcernes(action: ActionDef, roles: readonly string[], estAdmin: boolean): Role[] {
  const siens = estAdmin ? action.roles : action.roles.filter((r) => roles.includes(r));
  const deLEtape = ETAPES.find((e) => e.num === action.etape)?.roles ?? [];
  const prioritaires = siens.filter((r) => deLEtape.includes(r));
  return prioritaires.length > 0 ? prioritaires : siens;
}

const iso = (d: Date | string) => (d instanceof Date ? d.toISOString() : new Date(d).toISOString());

/**
 * File de travail : pour chaque commande, les actions disponibles que l'utilisateur peut faire
 * (hors actions d'exception), avec l'état bloqué et les conditions manquantes.
 * Seules les commandes avec au moins une action figurent ; tri par étape puis date de commande.
 */
export function fileDeTravail(
  elements: { commande: ResumeCommande; dossier: Dossier }[],
  roles: readonly string[],
  estAdmin: boolean
): ElementFile[] {
  const file: ElementFile[] = [];
  for (const { commande, dossier } of elements) {
    const etape = etapeCourante(dossier);
    const actions: ActionFile[] = actionsDisponibles(dossier)
      .filter((a) => !ACTIONS_EXCEPTION.includes(a.id) && peutAgir(a, roles, estAdmin))
      .map((a) => {
        const manquantes = (a.conditions?.(dossier) ?? []).filter((c) => !c.ok).map((c) => c.label);
        return {
          id: a.id,
          label: a.label,
          etape: a.etape,
          bloquee: manquantes.length > 0,
          manquantes,
          roles: rolesConcernes(a, roles, estAdmin),
        };
      })
      // Une action bloquée d'une étape ultérieure de la même phase (ex. envoi d'un devis pas encore validé)
      // attend simplement la fin de l'étape courante : ce n'est pas du travail à faire
      .filter((a) => !(a.bloquee && a.etape > etape && phaseDe(a.etape) === phaseDe(etape)));
    if (actions.length === 0) continue;

    file.push({
      commandeId: commande.id,
      numeroCommande: commande.numeroCommande,
      clientNom: commande.clientNom,
      statut: dossier.statut,
      etape,
      etapeTitre: titreEtape(etape),
      dateCommande: iso(commande.dateCommande),
      actions,
      roles: ROLES.filter((r) => actions.some((a) => a.roles.includes(r))),
    });
  }
  return file.sort(
    (a, b) =>
      a.etape - b.etape ||
      a.dateCommande.localeCompare(b.dateCommande) ||
      a.numeroCommande.localeCompare(b.numeroCommande)
  );
}

/** Une commande est « prête » si au moins une de ses actions n'est pas bloquée. */
export const estPrete = (e: Pick<ElementFile, "actions">) => e.actions.some((a) => !a.bloquee);

/** Nombre de commandes avec au moins une action non bloquée (badge du menu). */
export function nombrePretes(file: Pick<ElementFile, "actions">[]): number {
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
