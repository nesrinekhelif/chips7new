import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { analyserFeuille, cleanText, excelDate, lireClasseur, toFloat, toInt, valeurCellule } from "./import-excel";
import { STATUTS } from "./workflow";

/** Ligne de données : 19 colonnes (A…S) de la feuille « Situation ». */
function ligne(o: Partial<Record<number, unknown>> = {}): unknown[] {
  const base: unknown[] = new Array(19).fill(null);
  base[0] = new Date(Date.UTC(2026, 2, 14));
  base[1] = "CLIENT A";
  base[2] = "plan.dxf";
  base[3] = "01545/26";
  base[13] = 1000;
  base[14] = 1200;
  base[15] = 400;
  base[16] = 600;
  base[17] = "reste 600";
  base[18] = 5;
  for (const [i, v] of Object.entries(o)) base[Number(i)] = v;
  return base;
}
const entetes = [["t"], ["t"], ["t"]];

describe("conversions", () => {
  it("toFloat / toInt tolèrent virgules, espaces et vides", () => {
    expect(toFloat("1 234,5")).toBe(1234.5);
    expect(toFloat("abc")).toBe(0);
    expect(toFloat(null)).toBe(0);
    expect(toInt("12 j")).toBe(12);
    expect(toInt(3.9)).toBe(3);
    expect(cleanText("  x ")).toBe("x");
  });

  it("excelDate lit date, numéro de série et texte", () => {
    expect(excelDate(new Date(Date.UTC(2026, 0, 5)))?.toISOString()).toContain("2026-01-05");
    expect(excelDate(46000)?.getUTCFullYear()).toBe(2025);
    expect(excelDate("2026-03-01")?.getUTCMonth()).toBe(2);
    expect(excelDate("pas une date")).toBeNull();
    expect(excelDate(null)).toBeNull();
  });

  it("valeurCellule résout formules, texte riche et liens", () => {
    expect(valeurCellule({ formula: "A1+1", result: 5 })).toBe(5);
    expect(valeurCellule({ richText: [{ text: "a" }, { text: "b" }] })).toBe("ab");
    expect(valeurCellule({ text: "lien", hyperlink: "http://x" })).toBe("lien");
    expect(valeurCellule({ error: "#N/A" })).toBeNull();
  });
});

describe("analyserFeuille", () => {
  it("ignore les 3 lignes d'en-tête et lit une ligne complète", () => {
    const l = analyserFeuille([...entetes, ligne()]);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({
      annee: 2026, date: "2026-03-14", nomClient: "CLIENT A", nomFichier: "plan.dxf",
      codeFichier: "01545/26", prixChip7: 1000, verse: 400, reste: 600, statut: STATUTS.LIVREE,
    });
  });

  it("ignore les lignes sans date, sans fichier ou trop courtes", () => {
    const rows = [...entetes, ligne({ 0: "n/a" }), ligne({ 2: "" }), ligne().slice(0, 10)];
    expect(analyserFeuille(rows)).toHaveLength(0);
  });

  it("client absent → INCONNU ; délai repris de l'observation numérique", () => {
    const [l] = analyserFeuille([...entetes, ligne({ 1: null, 17: "7", 18: 0 })]);
    expect(l.nomClient).toBe("INCONNU");
    expect(l.delaiEnlevementJ).toBe(7);
  });

  it("solde : « sold » ou reste nul avec versement → clôturée ; reste recalculé", () => {
    const [a] = analyserFeuille([...entetes, ligne({ 17: "SOLDE sold", 16: 0, 15: 1000 })]);
    expect(a.statut).toBe(STATUTS.CLOTUREE);
    const [b] = analyserFeuille([...entetes, ligne({ 17: "", 16: 0, 15: 300 })]);
    expect(b.reste).toBe(700);
    expect(b.statut).toBe(STATUTS.LIVREE);
    const [c] = analyserFeuille([...entetes, ligne({ 17: "", 16: 0, 13: 500, 15: 500 })]);
    expect(c.statut).toBe(STATUTS.CLOTUREE);
  });
});

describe("lireClasseur", () => {
  it("lit les feuilles mensuelles d'un vrai .xlsx et ignore les autres", async () => {
    const wb = new ExcelJS.Workbook();
    const mars = wb.addWorksheet("MARS");
    for (const e of entetes) mars.addRow(e);
    mars.addRow([]); // ligne vide : écartée comme blankrows:false
    mars.addRow(ligne());
    wb.addWorksheet("AUTRE").addRow(ligne());
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());

    const lignes = await lireClasseur(buffer);
    expect(lignes).toHaveLength(1);
    expect(lignes[0]).toMatchObject({ date: "2026-03-14", nomFichier: "plan.dxf", prixChip7: 1000 });
  });

  it("refuse un contenu qui n'est pas un classeur", async () => {
    await expect(lireClasseur(Buffer.from("pas un zip"))).rejects.toThrow();
  });
});
