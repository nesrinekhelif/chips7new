// CHIP7 — Formats des documents imprimables (dates françaises, valeurs vides).
// Fuseau fixé : les pages d'impression sont rendues côté serveur (conteneur souvent en UTC).

export const FUSEAU = "Africa/Algiers";

type DateLike = Date | string | null | undefined;

const enDate = (v: DateLike): Date | null => {
  if (v === null || v === undefined || v === "") return null;
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? null : d;
};

/** 29/09/2026 ; « — » si absente. */
export function dateFr(v: DateLike): string {
  const d = enDate(v);
  return d ? d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: FUSEAU }) : "—";
}

/** 29/09/2026 à 14:05 ; « — » si absente. */
export function dateHeureFr(v: DateLike): string {
  const d = enDate(v);
  if (!d) return "—";
  const heure = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: FUSEAU });
  return `${dateFr(d)} à ${heure}`;
}

/** Valeur affichée : « — » si vide, suffixe (unité) sinon. */
export const val = (v: string | number | null | undefined, suffixe = "") =>
  v === null || v === undefined || v === "" ? "—" : `${v}${suffixe}`;

/** 420 × 297 mm (0,12 m²). */
export function dimensions(d: { longueurMm?: number | null; largeurMm?: number | null; surfaceM2?: number | null } | null | undefined): string {
  if (!d) return "—";
  const l = d.longueurMm ?? null;
  const w = d.largeurMm ?? null;
  const base = l || w ? `${l ?? "…"} × ${w ?? "…"} mm` : "—";
  return d.surfaceM2 ? `${base} (${d.surfaceM2} m²)` : base;
}
