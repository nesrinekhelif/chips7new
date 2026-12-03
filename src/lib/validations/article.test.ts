import { describe, expect, it, vi } from "vitest";

// formatErreurZod (lib/api) : forme de la réponse 400 ; ni base ni session dans ces tests.
vi.mock("../db", () => ({ db: {} }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

import { formatErreurZod } from "../api";
import { articleCreationSchema, articleUpdateSchema } from "./article";

const erreur = (schema: { safeParse: (v: unknown) => any }, corps: unknown) => {
  const r = schema.safeParse(corps);
  expect(r.success).toBe(false);
  return formatErreurZod(r.error);
};

describe("articleCreationSchema (POST /api/articles)", () => {
  it("désignation seule : valeurs par défaut du formulaire", () => {
    expect(articleCreationSchema.parse({ designation: " Lame coupante 23,80 " })).toEqual({
      designation: "Lame coupante 23,80",
      typeCalcul: "surface",
      prixUnitaire: 0,
      actif: true,
      suiviStock: false,
      quantiteDisponible: 0,
      seuilAlerte: null,
      compose: false,
    });
  });

  it("formulaire complet : nombres saisis en texte convertis", () => {
    expect(
      articleCreationSchema.parse({
        designation: "Mousse noire",
        typeCalcul: "lineaire",
        prixUnitaire: "12,5",
        actif: false,
        suiviStock: true,
        quantiteDisponible: 40,
        seuilAlerte: "5",
      })
    ).toEqual({
      designation: "Mousse noire",
      typeCalcul: "lineaire",
      prixUnitaire: 12.5,
      actif: false,
      suiviStock: true,
      quantiteDisponible: 40,
      seuilAlerte: 5,
      compose: false,
    });
  });

  it("seuil vide ou nul : pas de seuil", () => {
    for (const seuilAlerte of ["", null, 0]) {
      expect(articleCreationSchema.parse({ designation: "A", seuilAlerte }).seuilAlerte).toBeNull();
    }
  });

  it("désignation absente ou vide, nombres illisibles : 400 lisible", () => {
    for (const corps of [{}, { designation: "" }, { designation: "   " }, { designation: null }]) {
      expect(erreur(articleCreationSchema, corps).error).toBe("La désignation est obligatoire");
    }
    expect(
      erreur(articleCreationSchema, { designation: "A", prixUnitaire: "abc", quantiteDisponible: {}, seuilAlerte: -1, actif: "non" })
        .fieldErrors
    ).toEqual({
      prixUnitaire: "Prix unitaire : nombre attendu",
      quantiteDisponible: "Quantité disponible : nombre attendu",
      seuilAlerte: "Seuil d'alerte : valeur négative refusée",
      actif: "Actif : oui / non attendu",
    });
  });
});

describe("articleUpdateSchema (PUT /api/articles/[id])", () => {
  it("corps vide : rien à modifier, pas d'ajustement de stock", () => {
    expect(articleUpdateSchema.parse({})).toEqual({});
  });

  it("formulaire de modification (prix renvoyé en texte par l'API, seuil vide)", () => {
    expect(
      articleUpdateSchema.parse({
        designation: "Lame",
        typeCalcul: "lineaire_mm",
        prixUnitaire: "12.50",
        actif: true,
        suiviStock: false,
        quantiteDisponible: 0,
        seuilAlerte: "",
      })
    ).toEqual({
      designation: "Lame",
      typeCalcul: "lineaire_mm",
      prixUnitaire: 12.5,
      actif: true,
      suiviStock: false,
      quantiteDisponible: 0,
      seuilAlerte: null,
    });
  });

  it("valeurs nulles : désignation et type inchangés, prix et stock à 0", () => {
    expect(
      articleUpdateSchema.parse({ designation: null, typeCalcul: "", prixUnitaire: null, quantiteDisponible: "", actif: null })
    ).toEqual({ prixUnitaire: 0, quantiteDisponible: 0, actif: false });
  });

  it("ajustement de stock avec motif", () => {
    expect(articleUpdateSchema.parse({ quantiteDisponible: "12,5", motifMouvement: "Inventaire" })).toEqual({
      quantiteDisponible: 12.5,
      motifMouvement: "Inventaire",
    });
  });

  it("désignation vide ou valeurs illisibles : 400 lisible", () => {
    expect(erreur(articleUpdateSchema, { designation: " " }).error).toBe("La désignation est obligatoire");
    expect(erreur(articleUpdateSchema, { prixUnitaire: -3 }).error).toBe("Prix unitaire : montant négatif refusé");
    expect(erreur(articleUpdateSchema, { quantiteDisponible: "beaucoup" }).error).toBe(
      "Quantité disponible : nombre attendu"
    );
    expect(erreur(articleUpdateSchema, []).error).toBe("Corps de requête invalide : objet attendu");
  });
});
