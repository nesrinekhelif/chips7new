// Import du classeur « Situation » : lecture (exceljs) puis analyse des lignes (pure, testable).
// Une feuille par mois (JANVIER … DECEMBRE) ; les 3 premières lignes sont des en-têtes.

import ExcelJS from "exceljs";
import { STATUTS } from "./workflow";

export const MOIS_FR = [
  "JANVIER", "FEVRIER", "MARS", "AVRIL", "MAI", "JUIN",
  "JUILLET", "AOUT", "SEPTEMBRE", "OCTOBRE", "NOVEMBRE", "DECEMBRE",
];

/** Bornes de lecture : un classeur « Situation » compte quelques milliers de lignes. */
export const MAX_LIGNES_PAR_FEUILLE = 20_000;
export const MAX_COLONNES = 60;

export interface ImportLigne {
  annee: number;
  date: string;
  nomClient: string;
  nomFichier: string;
  codeFichier: string;
  longueurMm: number;
  largeurMm: number;
  surfaceM2: number;
  metrageCoupantMm: number;
  metrageRainantMm: number;
  metragePerforantMm: number;
  metrageMousseNoireMm: number;
  metrageMousseMm: number;
  prixChip7: number;
  prixPublic: number;
  verse: number;
  reste: number;
  observation: string;
  delaiEnlevementJ: number;
  statut: string;
}

export function toFloat(v: unknown): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number") return v;
  const s = String(v).trim().replace(/\s/g, "").replace(/ /g, "").replace(",", ".");
  if (!s) return 0;
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

export function toInt(v: unknown): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number") return Math.floor(v);
  const s = String(v).trim();
  if (!s) return 0;
  const n = parseInt(s, 10);
  return isNaN(n) ? Math.floor(parseFloat(s) || 0) : n;
}

export function cleanText(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

export function excelDate(v: unknown): Date | null {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  if (typeof v === "number") {
    // Numéro de série Excel (jours depuis le 1899-12-30)
    const base = new Date(Date.UTC(1899, 11, 30));
    return new Date(base.getTime() + v * 86400000);
  }
  if (typeof v === "string") {
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d;
  }
  return null;
}

/**
 * Analyse les lignes brutes d'une feuille (tableau de tableaux, lignes vides déjà écartées) :
 * les 3 premières lignes sont des en-têtes ; une ligne sans date, sans nom de fichier ou trop courte est ignorée.
 */
export function analyserFeuille(rows: unknown[][]): ImportLigne[] {
  const lignes: ImportLigne[] = [];

  for (let i = 0; i < rows.length; i++) {
    if (i < 3) continue;
    const row = rows[i];
    if (!row || row.length < 19) continue;

    const dt = excelDate(row[0]);
    if (!dt) continue;

    const nomFichier = cleanText(row[2]);
    if (!nomFichier) continue;

    const nomClient = cleanText(row[1]) || "INCONNU";
    const observation = cleanText(row[17]);
    let delai = toInt(row[18]);
    if (!delai && /^\d+$/.test(observation)) delai = parseInt(observation, 10);

    const prixChip7 = toFloat(row[13]);
    const prixPublic = toFloat(row[14]);
    const verse = toFloat(row[15]);
    let reste = toFloat(row[16]);
    if (reste <= 0 && prixChip7 > 0) reste = prixChip7 - verse;

    const obsLower = observation.toLowerCase();
    const statut =
      obsLower.includes("sold") || (!obsLower.includes("reste") && reste <= 0 && verse > 0)
        ? STATUTS.CLOTUREE
        : STATUTS.LIVREE;

    lignes.push({
      annee: dt.getUTCFullYear(),
      date: dt.toISOString().split("T")[0],
      nomClient,
      nomFichier,
      codeFichier: cleanText(row[3]),
      longueurMm: toFloat(row[4]),
      largeurMm: toFloat(row[5]),
      surfaceM2: toFloat(row[6]),
      metrageCoupantMm: toFloat(row[7]),
      metrageRainantMm: toFloat(row[8]),
      metragePerforantMm: toFloat(row[9]),
      metrageMousseNoireMm: toFloat(row[10]),
      metrageMousseMm: toFloat(row[11]),
      prixChip7,
      prixPublic,
      verse,
      reste,
      observation,
      delaiEnlevementJ: delai,
      statut,
    });
  }

  return lignes;
}

/** Valeur d'une cellule exceljs : formule → résultat, texte riche → texte, lien → libellé, erreur → vide. */
export function valeurCellule(v: ExcelJS.CellValue): unknown {
  if (v === null || v === undefined) return null;
  if (v instanceof Date || typeof v !== "object") return v;
  if ("result" in v) return valeurCellule(v.result as ExcelJS.CellValue);
  if ("richText" in v) return v.richText.map((t) => t.text).join("");
  if ("text" in v) return v.text;
  if ("error" in v) return null;
  return null;
}

/** Lignes non vides d'une feuille, colonnes à partir de A (équivalent de sheet_to_json header:1, blankrows:false). */
function lignesBrutes(feuille: ExcelJS.Worksheet): unknown[][] {
  if (feuille.rowCount > MAX_LIGNES_PAR_FEUILLE) {
    throw new Error(`Feuille « ${feuille.name} » trop volumineuse : ${MAX_LIGNES_PAR_FEUILLE} lignes maximum`);
  }
  const rows: unknown[][] = [];
  feuille.eachRow({ includeEmpty: false }, (row) => {
    const valeurs: unknown[] = [];
    // Largeur de la feuille entière : les lignes courtes sont complétées comme le faisait sheet_to_json
    const n = Math.min(Math.max(row.cellCount, feuille.columnCount), MAX_COLONNES);
    for (let c = 1; c <= n; c++) valeurs.push(valeurCellule(row.getCell(c).value));
    if (valeurs.some((v) => v !== null && v !== "")) rows.push(valeurs);
  });
  return rows;
}

/** Lit le classeur (mémoire) et renvoie les lignes de toutes les feuilles mensuelles. */
export async function lireClasseur(buffer: Buffer): Promise<ImportLigne[]> {
  const classeur = new ExcelJS.Workbook();
  await classeur.xlsx.load(buffer as unknown as ArrayBuffer);
  const lignes: ImportLigne[] = [];
  for (const nom of MOIS_FR) {
    const feuille = classeur.getWorksheet(nom);
    if (!feuille) continue;
    lignes.push(...analyserFeuille(lignesBrutes(feuille)));
  }
  return lignes;
}
