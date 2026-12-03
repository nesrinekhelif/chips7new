import { describe, expect, it } from "vitest";
import { formaterModele, modeleValide, SUITES, formaterCode, formaterNumero, lireCode, numeroDocument } from "./numerotation";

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

  it("relit le nouveau format C12/2026 / D12/2026", () => {
    expect(lireCode("C12/2026")).toEqual({ n: 12, annee: 2026 });
    expect(lireCode("D1545/2027")).toEqual({ n: 1545, annee: 2027 });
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
      "C12/2026",
      "D12/2026",
      "FAC 00012/26",
      "REC 00012/26",
      "BL 00012/26",
    ]);
  });

  it("devis, OP et BL reprennent le code de leur commande", () => {
    expect(numeroDocument("DEV", "C12/2026")).toBe("D12/2026");
    expect(numeroDocument("DEV", "01545/26")).toBe("D01545/26");
    expect(numeroDocument("OP", "C12/2026")).toBe("OP C12/2026");
    expect(numeroDocument("BL", "C12/2026")).toBe("BL C12/2026");
  });
});

describe("modèle de numéro de facture", () => {
  it("applique le modèle : numéro sur N chiffres, année sur 2 ou 4 chiffres", () => {
    expect(formaterModele("FAC {NNNNN}/{AA}", 2026, 12)).toBe("FAC 00012/26");
    expect(formaterModele("F-{AAAA}-{NNN}", 2026, 7)).toBe("F-2026-007");
    expect(formaterModele("{N}/{AA}", 2026, 1234)).toBe("1234/26");
  });

  it("exige un jeton numéro et l'année", () => {
    expect(modeleValide("FAC {NNNNN}/{AA}")).toBe(true);
    expect(modeleValide("FAC {NNNNN}")).toBe(false);
    expect(modeleValide("FAC /{AA}")).toBe(false);
  });
});
