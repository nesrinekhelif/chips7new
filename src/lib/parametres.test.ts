import { describe, expect, it } from "vitest";
import { normaliserTypes } from "./parametres";

describe("normaliserTypes", () => {
  it("retire les doublons sans tenir compte de la casse ni des espaces, en gardant la première écriture", () => {
    expect(normaliserTypes(["Bobst SP 102", "bobst  sp 102 ", "Heidelberg"])).toEqual(["Bobst SP 102", "Heidelberg"]);
  });

  it("trie par ordre alphabétique français et ignore les entrées vides", () => {
    expect(normaliserTypes(["Zund", "  ", "écrasement", "Autoplatine"])).toEqual(["Autoplatine", "écrasement", "Zund"]);
  });
});
