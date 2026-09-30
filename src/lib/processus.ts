// CHIP7 — Description de la procédure pour la page Processus, déduite de lib/workflow.
// Pur : la page ne s'écarte jamais de ce que l'application applique (étapes, actions, rôles, conditions).

import {
  ACTIONS,
  CAS_B,
  ETAPES,
  ROLES,
  type ActionDef,
  type Dossier,
  type Role,
} from "./workflow";

/** Dossier neutre : les conditions ne sont évaluées que pour lire leurs libellés. */
const DOSSIER_VIDE: Dossier = {
  statut: "",
  origine: "APP",
  typeEntree: "TRACE_FOURNI",
  avecFacture: false,
  clientId: null,
  prix: 0,
  reste: 0,
  reference: null,
  nbFichiers: 0,
  fichiers: {},
  devisStatut: null,
  devisMontant: 0,
  devisNbLignes: 0,
};

/** Variantes couvrant les branches des conditions : cas A / B, avec / sans facture, facture active ou non. */
const VARIANTES: Dossier[] = [CAS_B, "TRACE_FOURNI"].flatMap((typeEntree) =>
  [false, true].flatMap((avecFacture) =>
    [null, "FAC"].map((factureNumero) => ({ ...DOSSIER_VIDE, typeEntree, avecFacture, factureNumero }))
  )
);

/** Libellés de toutes les conditions bloquantes possibles d'une action (sans doublon, ordre d'apparition). */
export function conditionsDecrites(action: Pick<ActionDef, "conditions">): string[] {
  if (!action.conditions) return [];
  const vus = new Set<string>();
  for (const d of VARIANTES) for (const c of action.conditions(d)) vus.add(c.label);
  return [...vus];
}

/** Libellés des champs obligatoires de la saisie d'une action. */
export function champsRequis(action: Pick<ActionDef, "champs">): string[] {
  return (action.champs ?? []).filter((c) => c.requis).map((c) => c.label);
}

/** Actions d'une étape (0 : actions transverses, hors étape). */
export function actionsEtape(num: number): ActionDef[] {
  return ACTIONS.filter((a) => a.etape === num);
}

/** Pour chaque rôle : étapes dont il est responsable et actions qu'il peut exécuter. */
export function responsabilites(): { role: Role; etapes: number[]; actions: string[] }[] {
  return ROLES.map((role) => ({
    role,
    etapes: ETAPES.filter((e) => e.roles.includes(role)).map((e) => e.num),
    actions: ACTIONS.filter((a) => a.roles.includes(role)).map((a) => a.label),
  }));
}
