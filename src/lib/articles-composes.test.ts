import { describe, it, expect } from "vitest";
import { erreursComposition, prixCompose } from "./articles-composes";

const articles = [
  { id: 1, designation: "Bois 18 mm", compose: false },
  { id: 2, designation: "Lame coupante", compose: false },
  { id: 3, designation: "Forme complète", compose: true },
];

describe("prixCompose", () => {
  it("additionne composants × quantités, au centime", () => {
    expect(prixCompose([{ quantite: 2, prixUnitaire: 1500 }, { quantite: 0.5, prixUnitaire: 33.335 }])).toBe(3016.67);
  });
  it("vaut 0 sans composant", () => {
    expect(prixCompose([])).toBe(0);
  });
});

describe("erreursComposition", () => {
  it("accepte des articles simples avec quantités positives", () => {
    expect(erreursComposition(10, [{ composantId: 1, quantite: 1 }, { composantId: 2, quantite: 2.5 }], articles)).toEqual([]);
  });
  it("exige au moins un composant", () => {
    expect(erreursComposition(10, [], articles)).toHaveLength(1);
  });
  it("accepte une quantité proposée à 0 (à saisir dans le devis)", () => {
    expect(erreursComposition(10, [{ composantId: 1, quantite: 0 }], articles)).toEqual([]);
  });
  it("refuse l'article lui-même, un article composé, un doublon et une quantité négative", () => {
    expect(erreursComposition(1, [{ composantId: 1, quantite: 1 }], articles)[0]).toMatch(/propre composant/);
    expect(erreursComposition(10, [{ composantId: 3, quantite: 1 }], articles)[0]).toMatch(/lui-même composé/);
    expect(
      erreursComposition(10, [{ composantId: 1, quantite: 1 }, { composantId: 1, quantite: 2 }], articles)[0]
    ).toMatch(/deux fois/);
    expect(erreursComposition(10, [{ composantId: 2, quantite: -1 }], articles)[0]).toMatch(/0 ou plus/);
  });
  it("signale un composant inconnu", () => {
    expect(erreursComposition(10, [{ composantId: 99, quantite: 1 }], articles)[0]).toMatch(/introuvable/);
  });
});
