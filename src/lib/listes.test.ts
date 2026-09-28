import { describe, expect, it } from "vitest";
import { estListe, libelleValeur, normaliserNombres, normaliserTypes } from "./listes";

describe("normaliserTypes", () => {
  it("retire les doublons sans tenir compte de la casse ni des espaces, en gardant la première écriture", () => {
    expect(normaliserTypes(["Bobst SP 102", "bobst  sp 102 ", "Heidelberg"])).toEqual(["Bobst SP 102", "Heidelberg"]);
  });

  it("trie par ordre alphabétique français et ignore les entrées vides", () => {
    expect(normaliserTypes(["Zund", "  ", "écrasement", "Autoplatine"])).toEqual(["Autoplatine", "écrasement", "Zund"]);
  });
});

describe("normaliserNombres", () => {
  it("retire les doublons et trie par ordre croissant", () => {
    expect(normaliserNombres([10, 3, 5, 3, 0])).toEqual([0, 3, 5, 10]);
  });
});

describe("listes", () => {
  it("reconnaît les listes connues seulement", () => {
    expect(estListe("marges-contour")).toBe(true);
    expect(estListe("toString")).toBe(false);
    expect(estListe("inconnue")).toBe(false);
  });

  it("ajoute l'unité aux marges contour", () => {
    expect(libelleValeur("marges-contour", 3)).toBe("3 mm");
    expect(libelleValeur("types-carton", "Kraft")).toBe("Kraft");
  });
});
