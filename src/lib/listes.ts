// CHIP7 — Listes de valeurs gérées dans Paramètres (types de machine, types de carton, marges contour).
// Pur (aucun accès base) : partagé entre l'API (/api/parametres/listes/[liste]) et l'interface.
// Les commandes et clients gardent la valeur saisie : modifier une liste ne touche pas l'existant.

export const LISTES = {
  "types-machine": {
    champ: "typesMachine",
    nombre: false,
    titre: "Types de machine",
    description: "Proposés dans les commandes et les fiches client.",
    exemple: "ex. Bobst SP 102",
    suffixe: "",
  },
  "types-carton": {
    champ: "typesCarton",
    nombre: false,
    titre: "Types de carton",
    description: "Proposés dans les commandes.",
    exemple: "ex. Carton ondulé double cannelure",
    suffixe: "",
  },
  "marges-contour": {
    champ: "margesContourMm",
    nombre: true,
    titre: "Marges contour",
    description: "Largeurs de contour (mm) proposées dans les commandes et les fiches client.",
    exemple: "ex. 3",
    suffixe: " mm",
  },
} as const;

export type NomListe = keyof typeof LISTES;

export function estListe(v: string): v is NomListe {
  return Object.prototype.hasOwnProperty.call(LISTES, v);
}

/** Libellé d'une valeur de liste (« 3 mm » pour une marge). */
export function libelleValeur(liste: NomListe, valeur: string | number): string {
  return `${valeur}${LISTES[liste].suffixe}`;
}

/** Textes sans doublon — casse et espaces ignorés, première écriture gardée — triés par ordre alphabétique. */
export function normaliserTypes(types: string[]): string[] {
  const vus = new Map<string, string>();
  for (const brut of types) {
    const t = brut.trim().replace(/\s+/g, " ");
    const cle = t.toLocaleLowerCase("fr");
    if (t && !vus.has(cle)) vus.set(cle, t);
  }
  return [...vus.values()].sort((a, b) => a.localeCompare(b, "fr", { sensitivity: "base" }));
}

/** Nombres sans doublon, triés par ordre croissant. */
export function normaliserNombres(valeurs: number[]): number[] {
  return [...new Set(valeurs)].sort((a, b) => a - b);
}
