// CHIP7 — Champs obligatoires à la création d'une commande (étape 1, réception).
// Pur : partagé par le formulaire « Nouvelle commande » (alerte) et l'API POST /api/commandes (400).

export const CHAMPS_OBLIGATOIRES = [
  { cle: "nomFichier", label: "Nom du fichier" },
  { cle: "dateCommande", label: "Date" },
  { cle: "canalReception", label: "Canal de réception" },
  { cle: "typeCarton", label: "Type carton" },
  { cle: "typeMachine", label: "Type machine" },
  { cle: "largeurContourMm", label: "Marge contour" },
  { cle: "effetMiroir", label: "Effet miroir" },
] as const;

export type CleObligatoire = (typeof CHAMPS_OBLIGATOIRES)[number]["cle"];

const texte = (v: unknown) => String(v ?? "").trim() !== "";

const REGLES: Record<CleObligatoire, (v: unknown) => boolean> = {
  nomFichier: texte,
  dateCommande: (v) => texte(v) && !isNaN(new Date(String(v)).getTime()),
  canalReception: texte,
  typeCarton: texte,
  typeMachine: texte,
  // 0 mm est une marge valable : seule l'absence de choix manque
  largeurContourMm: (v) => texte(v) && Number.isInteger(Number(v)) && Number(v) >= 0,
  // Oui ou Non doit être choisi explicitement
  effetMiroir: (v) => typeof v === "boolean",
};

/** Champs obligatoires absents ou invalides, dans l'ordre du formulaire. */
export function champsManquants(donnees: Record<string, unknown>): CleObligatoire[] {
  return CHAMPS_OBLIGATOIRES.filter(({ cle }) => !REGLES[cle](donnees[cle])).map(({ cle }) => cle);
}

export function labelChamp(cle: CleObligatoire): string {
  return CHAMPS_OBLIGATOIRES.find((c) => c.cle === cle)!.label;
}

/** Message d'erreur lisible : « Champ obligatoire : Date » ou « Champs obligatoires : Date, Type machine ». */
export function messageManquants(cles: CleObligatoire[]): string {
  const labels = cles.map(labelChamp).join(", ");
  return cles.length > 1 ? `Champs obligatoires : ${labels}` : `Champ obligatoire : ${labels}`;
}
