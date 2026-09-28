import { describe, expect, it } from "vitest";
import { SUITES, formaterCode, formaterNumero, lireCode, numeroDocument } from "./numerotation";

describe("formaterCode", () => {
  it("5 chiffres / année sur 2 chiffres", () => {
    expect(formaterCode(1545, 2026)).toBe("01545/26");
    expect(formaterCode(1, 2027)).toBe("00001/27");
    expect(formaterCode(99999, 2026)).toBe("99999/26");
  });

  it("s'allonge au-delà de 99999", () => {
    expect(formaterCode(100000, 2026)).toBe("100000/26");
  });
});

describe("lireCode", () => {
  it("relit un code valide", () => {
    expect(lireCode("01545/26")).toEqual({ n: 1545, annee: 2026 });
    expect(lireCode(" 100000/27 ")).toEqual({ n: 100000, annee: 2027 });
  });

  it("refuse les autres formats", () => {
    for (const v of ["1545/26", "01545/2026", "CMD-2026-001", "CMD-202609-0001", "", null, undefined]) {
      expect(lireCode(v)).toBeNull();
    }
  });

  it("est l'inverse de formaterCode", () => {
    const { n, annee } = lireCode(formaterCode(42, 2026))!;
    expect(formaterCode(n, annee)).toBe("00042/26");
  });
});

describe("formaterNumero / numeroDocument", () => {
  it("le code commande n'a pas de préfixe, les autres suites si", () => {
    expect(SUITES.map((s) => formaterNumero(s, 2026, 12))).toEqual([
      "00012/26",
      "DEV 00012/26",
      "FAC 00012/26",
      "REC 00012/26",
    ]);
  });

  it("devis, OP et BL reprennent le code de leur commande", () => {
    expect(numeroDocument("DEV", "01545/26")).toBe("DEV 01545/26");
    expect(numeroDocument("OP", "01545/26")).toBe("OP 01545/26");
    expect(numeroDocument("BL", "01545/26")).toBe("BL 01545/26");
  });
});
