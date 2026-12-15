// Atelier et production (/app/atelier) : du tracé au service technique jusqu'à la forme prête pour livraison.
import { CAS_B, STATUTS } from "./workflow";

const JOUR_MS = 86_400_000;

export const COLONNES = [
  { id: "trace", titre: "Tracé à valider", aide: "Service technique : vérifier ou convertir le tracé" },
  { id: "client", titre: "Validation client", aide: "Cas B : tracé converti à faire valider par le client" },
  { id: "lancement", titre: "À lancer", aide: "Service technique : fichier machine, lame, matière, puis lancement" },
  { id: "production", titre: "En production", aide: "Ordre de production lancé" },
  { id: "terminee", titre: "Terminées, à réceptionner", aide: "Fin de production déclarée" },
  { id: "prete", titre: "Prêtes pour livraison", aide: "Réceptionnées et rangées" },
] as const;
export type Colonne = (typeof COLONNES)[number]["id"];

export interface EtatCommande {
  statut: string;
  typeEntree: string;
  demandeTraceLe: Date | null;
  traceValideLe: Date | null;
  traceValideClientLe: Date | null;
  dateFinProduction: Date | null;
}

/** Colonne d'une commande (null : hors du suivi technique et production). */
export function colonneDe(c: EtatCommande): Colonne | null {
  const casB = c.typeEntree === CAS_B;
  // Cas B : la conception du tracé, demandée par l'administration, peut précéder le devis
  if (c.statut === STATUTS.RECUE) return casB && c.demandeTraceLe && !c.traceValideLe ? "trace" : null;
  if (c.statut === STATUTS.CONFIRMEE) {
    if (!c.traceValideLe) return "trace";
    return casB && !c.traceValideClientLe ? "client" : "lancement";
  }
  if (c.statut === STATUTS.EN_PRODUCTION) return c.dateFinProduction ? "terminee" : "production";
  if (c.statut === STATUTS.PRETE_LIVRAISON) return "prete";
  return null;
}

// Déplacements permis (vers la colonne suivante) et l'action de la procédure qu'ils déclenchent
const SUITE: Record<string, string> = {
  "trace>client": "valider_trace",
  "trace>lancement": "valider_trace",
  "client>lancement": "valider_trace_client",
  "lancement>production": "lancer_production",
  "production>terminee": "fin_production",
  "terminee>prete": "receptionner",
};

/** Action de la procédure que déclenche un glisser de `de` vers `vers` (null : déplacement refusé). */
export function actionDuDeplacement(de: Colonne, vers: Colonne): string | null {
  return SUITE[`${de}>${vers}`] ?? null;
}

/** Date limite de production : lancement + délai en jours (null si l'un des deux manque). */
export function echeance(lancement: Date | null, delaiJ: number | null): Date | null {
  return lancement && delaiJ != null ? new Date(lancement.getTime() + delaiJ * JOUR_MS) : null;
}

/** Jours restants avant l'échéance (négatif : en retard), arrondis au jour entamé. */
export function joursRestants(echeanceIso: string, maintenant = new Date()): number {
  return Math.ceil((new Date(echeanceIso).getTime() - maintenant.getTime()) / JOUR_MS);
}

/** Échéance la plus proche d'abord ; sans échéance en dernier. */
export function trierAtelier<T extends { echeance: string | null }>(formes: T[]): T[] {
  const t = (e: string | null) => (e ? Date.parse(e) : Infinity);
  return [...formes].sort((a, b) => t(a.echeance) - t(b.echeance) || 0);
}
