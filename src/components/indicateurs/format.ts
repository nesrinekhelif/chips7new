// CHIP7 — Formats d'affichage des indicateurs (valeurs selon l'unité, écarts au mois précédent).

import { formatDA, formatNumber } from "@/lib/utils";
import { CIBLES_KPI, type CleKpi } from "@/lib/indicateurs";

/** Valeur affichée selon l'unité ; « — » si absente. */
export function formatValeur(valeur: number | null | undefined, unite: string): string {
  if (valeur === null || valeur === undefined || !Number.isFinite(valeur)) return "—";
  switch (unite) {
    case "DA":
      return formatDA(valeur, 0);
    case "%":
      return `${formatNumber(valeur, 1)} %`;
    case "j":
      return `${formatNumber(valeur, 1)} j`;
    default:
      return formatNumber(valeur);
  }
}

export interface Ecart {
  texte: string;
  /** true : amélioration, false : dégradation, null : stable ou sans objet. */
  favorable: boolean | null;
}

/** Écart au mois précédent : points pour un taux, % pour le CA, jours pour le délai. */
export function ecart(cle: CleKpi, valeur: number | null, precedent: number | null): Ecart | null {
  if (valeur === null || precedent === null) return null;
  const d = valeur - precedent;
  const sens = CIBLES_KPI[cle].sens;
  const favorable = Math.abs(d) < 1e-9 || sens === null ? null : sens === "<" ? d < 0 : d > 0;
  const signe = d > 0 ? "+" : d < 0 ? "−" : "";
  const abs = Math.abs(d);
  switch (CIBLES_KPI[cle].unite) {
    case "%":
      return { texte: `${signe}${formatNumber(abs, 1)} pt`, favorable };
    case "j":
      return { texte: `${signe}${formatNumber(abs, 1)} j`, favorable };
    case "DA":
      return {
        texte: precedent !== 0 ? `${signe}${formatNumber((100 * abs) / Math.abs(precedent), 1)} %` : `${signe}${formatDA(abs, 0)}`,
        favorable,
      };
    default:
      return { texte: `${signe}${formatNumber(abs)}`, favorable };
  }
}
