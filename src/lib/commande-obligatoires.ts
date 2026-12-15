// CHIP7 — Champs obligatoires à la création d'une commande (étape 1, réception).
// Le nom du fichier n'en fait pas partie : un devis peut naître d'un appel, avant tout fichier ;
// le tracé déposé est exigé plus loin par la procédure (workflow : « valider_trace »).
// Pur : partagé par le formulaire « Nouvelle commande » (alerte) et l'API POST /api/commandes (400).

export const CHAMPS_OBLIGATOIRES = [
  { cle: "clientId", label: "Client" },
  { cle: "dateCommande", label: "Date" },
  { cle: "canalReception", label: "Canal de réception" },
  { cle: "typeCarton", label: "Type carton" },
  { cle: "typeMachine", label: "Type machine" },
  { cle: "largeurContourMm", label: "Marge contour" },
  { cle: "effetMiroir", label: "Effet miroir" },
  { cle: "versement", label: "Versement" },
  { cle: "verse", label: "Montant versé" },
] as const;

export type CleObligatoire = (typeof CHAMPS_OBLIGATOIRES)[number]["cle"];

type Donnees = Record<string, unknown>;

const texte = (v: unknown) => String(v ?? "").trim() !== "";
const avecVersement = (d: Donnees) => d.versement === true;

/** Règle de chaque champ : `true` si la valeur est acceptable (reçoit aussi le reste de la saisie). */
const REGLES: Record<CleObligatoire, (v: unknown, d: Donnees) => boolean> = {
  // Toute commande appartient à un client (plafond de créance, balance, versements)
  clientId: (v) => v !== null && v !== undefined && v !== "" && Number.isInteger(Number(v)) && Number(v) > 0,
  dateCommande: (v) => texte(v) && !isNaN(new Date(String(v)).getTime()),
  canalReception: texte,
  typeCarton: texte,
  typeMachine: texte,
  // 0 mm est une marge valable : seule l'absence de choix manque
  largeurContourMm: (v) => texte(v) && Number.isInteger(Number(v)) && Number(v) >= 0,
  // Oui ou Non doit être choisi explicitement
  effetMiroir: (v) => typeof v === "boolean",
  versement: (v) => typeof v === "boolean",
  // Montant exigé seulement si le client a versé
  verse: (v, d) => !avecVersement(d) || (texte(v) && Number.isFinite(Number(v)) && Number(v) > 0),
};

/** Champs obligatoires absents ou invalides, dans l'ordre du formulaire. */
export function champsManquants(donnees: Donnees): CleObligatoire[] {
  return CHAMPS_OBLIGATOIRES.filter(({ cle }) => !REGLES[cle](donnees[cle], donnees)).map(({ cle }) => cle);
}

export function labelChamp(cle: CleObligatoire): string {
  return CHAMPS_OBLIGATOIRES.find((c) => c.cle === cle)!.label;
}

/** Message d'erreur lisible : « Champ obligatoire : Date » ou « Champs obligatoires : Date, Type machine ». */
export function messageManquants(cles: CleObligatoire[]): string {
  const labels = cles.map(labelChamp).join(", ");
  return cles.length > 1 ? `Champs obligatoires : ${labels}` : `Champ obligatoire : ${labels}`;
}
