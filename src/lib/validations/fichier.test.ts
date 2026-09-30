import { describe, expect, it } from "vitest";
import { estClasseurExcel, refusFichierDepose, refusFichierImport, TAILLE_MAX_IMPORT } from "./fichier";

describe("refusFichierImport (POST /api/import)", () => {
  it("accepte un classeur .xlsx non vide (extension sans casse)", () => {
    expect(refusFichierImport({ name: "Situation 2026.xlsx", size: 250_000 })).toBeNull();
    expect(refusFichierImport({ name: "SITUATION.XLSX", size: 1 })).toBeNull();
    expect(refusFichierImport({ name: "a.xlsx", size: TAILLE_MAX_IMPORT })).toBeNull();
  });

  it("refuse une autre extension (message d'origine), avant tout autre contrôle", () => {
    for (const name of ["situation.xls", "situation.csv", "situation", "xlsx"]) {
      expect(refusFichierImport({ name, size: 0 })).toBe("Format non supporté : seul .xlsx est accepté");
    }
  });

  it("refuse un fichier vide ou trop volumineux", () => {
    expect(refusFichierImport({ name: "a.xlsx", size: 0 })).toBe("Le fichier est vide");
    expect(refusFichierImport({ name: "a.xlsx", size: TAILLE_MAX_IMPORT + 1 })).toBe(
      "Fichier trop volumineux : 20 Mo maximum"
    );
  });
});

describe("estClasseurExcel", () => {
  const octets = (...v: number[]) => new Uint8Array(v);

  it("reconnaît un classeur .xlsx (ZIP) ou un ancien .xls renommé (OLE)", () => {
    expect(estClasseurExcel(octets(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00))).toBe(true);
    expect(estClasseurExcel(octets(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1))).toBe(true);
  });

  it("refuse un texte, un PDF, un contenu trop court", () => {
    expect(estClasseurExcel(new TextEncoder().encode("date;client;fichier"))).toBe(false);
    expect(estClasseurExcel(new TextEncoder().encode("%PDF-1.7"))).toBe(false);
    expect(estClasseurExcel(octets(0x50, 0x4b))).toBe(false);
    expect(estClasseurExcel(octets())).toBe(false);
  });
});

describe("refusFichierDepose (POST /api/commandes/[id]/fichiers)", () => {
  it("refuse seulement un fichier vide", () => {
    expect(refusFichierDepose({ name: "trace.dxf", size: 1 })).toBeNull();
    expect(refusFichierDepose({ name: "trace.dxf", size: 0 })).toBe("Le fichier est vide");
  });
});
