import { describe, expect, it } from "vitest";
import { champsManquants, messageManquants } from "./commande-obligatoires";

const complet = {
  nomFichier: "FORME-123",
  dateCommande: "2026-09-29",
  canalReception: "WhatsApp",
  typeCarton: "micro",
  typeMachine: "onyx",
  largeurContourMm: 3,
  effetMiroir: false,
};

describe("champsManquants", () => {
  it("accepte une commande complète", () => {
    expect(champsManquants(complet)).toEqual([]);
  });

  it("liste tous les champs vides, dans l'ordre du formulaire", () => {
    expect(champsManquants({})).toEqual([
      "nomFichier",
      "dateCommande",
      "canalReception",
      "typeCarton",
      "typeMachine",
      "largeurContourMm",
      "effetMiroir",
    ]);
  });

  it("refuse les textes faits d'espaces et une date invalide", () => {
    expect(champsManquants({ ...complet, typeCarton: "  ", dateCommande: "pas une date" })).toEqual([
      "dateCommande",
      "typeCarton",
    ]);
  });

  it("accepte une marge de 0 mm mais pas une marge absente, négative ou décimale", () => {
    expect(champsManquants({ ...complet, largeurContourMm: 0 })).toEqual([]);
    expect(champsManquants({ ...complet, largeurContourMm: "0" })).toEqual([]);
    for (const v of ["", null, undefined, -1, 2.5]) {
      expect(champsManquants({ ...complet, largeurContourMm: v })).toEqual(["largeurContourMm"]);
    }
  });

  it("exige un choix Oui / Non explicite pour l'effet miroir", () => {
    expect(champsManquants({ ...complet, effetMiroir: true })).toEqual([]);
    for (const v of [null, undefined, "", "non"]) {
      expect(champsManquants({ ...complet, effetMiroir: v })).toEqual(["effetMiroir"]);
    }
  });
});

describe("messageManquants", () => {
  it("accorde le message au nombre de champs", () => {
    expect(messageManquants(["dateCommande"])).toBe("Champ obligatoire : Date");
    expect(messageManquants(["typeMachine", "effetMiroir"])).toBe("Champs obligatoires : Type machine, Effet miroir");
  });
});
