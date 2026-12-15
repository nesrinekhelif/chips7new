// Logistique (onglet du Pipeline) : de la forme prête au client, par le bon de livraison.
import { STATUTS } from "./workflow";

export const COLONNES = [
  { id: "prete", titre: "BL à émettre", aide: "Forme prête : créer le bon de livraison" },
  { id: "bl", titre: "BL émis", aide: "Retrait à planifier ou forme à remettre au livreur" },
  { id: "expediee", titre: "Chez le livreur", aide: "Livraison à confirmer avec le BL signé" },
  { id: "livree", titre: "Livrées", aide: "Livrées ces 7 derniers jours" },
] as const;
export type Colonne = (typeof COLONNES)[number]["id"];

/** Les livrées restent visibles une semaine (ensuite, c'est la finance qui les suit jusqu'à la clôture). */
export const JOURS_LIVREES = 7;

const PAR_STATUT: Record<string, Colonne> = {
  [STATUTS.PRETE_LIVRAISON]: "prete",
  [STATUTS.BL_EMIS]: "bl",
  [STATUTS.EXPEDIEE]: "expediee",
  [STATUTS.LIVREE]: "livree",
};
export const STATUTS_LOGISTIQUE = Object.keys(PAR_STATUT);

export const colonneDe = (statut: string): Colonne | null => PAR_STATUT[statut] ?? null;

// Déplacements permis et action de la procédure déclenchée ; « emettre_bl » passe par la page Bons de livraison
const SUITE: Record<string, string> = {
  "prete>bl": "emettre_bl",
  "bl>expediee": "expedier",
  "bl>livree": "remettre_client",
  "expediee>livree": "confirmer_livraison",
  "expediee>bl": "echec_livraison",
};

/** Action déclenchée par un glisser de `de` vers `vers` ; le mode de réception choisit entre retrait et livreur. */
export function actionDuDeplacement(de: Colonne, vers: Colonne, mode: string | null): string | null {
  const action = SUITE[`${de}>${vers}`] ?? null;
  if (action === "expedier" && mode === "RETRAIT") return null;
  if (action === "remettre_client" && mode !== "RETRAIT") return null;
  return action;
}
