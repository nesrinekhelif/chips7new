// Finance (onglet du Pipeline) : de la forme remise au client jusqu'à la clôture.
import { STATUTS } from "./workflow";
import { TOLERANCE } from "./finance-statut";

export const COLONNES = [
  { id: "encaisser", titre: "À encaisser", aide: "BL émis ou livrée, reste à payer" },
  { id: "facturer", titre: "À facturer", aide: "Soldée, facture demandée par le client" },
  { id: "cloturer", titre: "À clôturer", aide: "Livrée et soldée : vérifier les conditions et clôturer" },
  { id: "cloturees", titre: "Clôturées", aide: "Clôturées ces 7 derniers jours" },
] as const;
export type Colonne = (typeof COLONNES)[number]["id"];

export const JOURS_CLOTUREES = 7;
export const STATUTS_FINANCE: string[] = [STATUTS.BL_EMIS, STATUTS.EXPEDIEE, STATUTS.LIVREE, STATUTS.CLOTUREE];

interface EtatFinance {
  statut: string;
  reste: number;
  avecFacture: boolean;
  factureNumero?: string | null;
}

/** Colonne d'une commande (null : rien à faire côté finance pour l'instant, ex. soldée mais pas encore livrée). */
export function colonneDe(d: EtatFinance): Colonne | null {
  if (!STATUTS_FINANCE.includes(d.statut)) return null;
  if (d.statut === STATUTS.CLOTUREE) return "cloturees";
  if (d.reste > TOLERANCE) return "encaisser";
  if (d.avecFacture && !d.factureNumero) return "facturer";
  return d.statut === STATUTS.LIVREE ? "cloturer" : null;
}

// L'encaissement n'est pas une action de la procédure (fiche commande, section Finance) : pas de glisser depuis « À encaisser »
const SUITE: Record<string, string> = {
  "facturer>cloturer": "emettre_facture",
  "cloturer>cloturees": "cloturer",
};

export const actionDuDeplacement = (de: Colonne, vers: Colonne): string | null => SUITE[`${de}>${vers}`] ?? null;
