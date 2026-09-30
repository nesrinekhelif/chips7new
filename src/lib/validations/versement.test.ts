import { describe, expect, it, vi } from "vitest";

// formatErreurZod (lib/api) : forme de la réponse 400 ; ni base ni session dans ces tests.
vi.mock("../db", () => ({ db: {} }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

import { formatErreurZod } from "../api";
import { versementSchema } from "./versement";

const erreur = (corps: unknown) => {
  const r = versementSchema.safeParse(corps);
  expect(r.success).toBe(false);
  return formatErreurZod(r.success ? (null as never) : r.error);
};

describe("versementSchema (POST /api/clients/[id]/versements)", () => {
  it("enregistrement minimal : versement, affectation automatique", () => {
    expect(versementSchema.parse({ montant: 5000 })).toEqual({
      action: "enregistrer",
      montant: 5000,
      type: "versement",
      dateVersement: undefined,
      mode: undefined,
      reference: undefined,
      note: undefined,
      affectations: undefined,
      autoriserTropPercu: undefined,
    });
  });

  it("enregistrement complet : nombres saisis en texte convertis, champs vides écartés", () => {
    expect(
      versementSchema.parse({
        montant: "1500,50",
        type: "avoir",
        dateVersement: "2026-09-30",
        mode: "",
        reference: null,
        note: "Geste commercial",
        affectations: [{ commandeId: "12", montant: "500" }, { commandeId: 13, montant: 1000.5 }],
        autoriserTropPercu: true,
      })
    ).toEqual({
      action: "enregistrer",
      montant: 1500.5,
      type: "avoir",
      dateVersement: "2026-09-30",
      mode: undefined,
      reference: undefined,
      note: "Geste commercial",
      affectations: [{ commandeId: 12, montant: 500 }, { commandeId: 13, montant: 1000.5 }],
      autoriserTropPercu: true,
    });
  });

  it("une valeur d'action autre que « annuler » reste un enregistrement", () => {
    expect(versementSchema.parse({ action: "creer", montant: 10 })).toMatchObject({ action: "enregistrer", montant: 10 });
    expect(versementSchema.parse({ montant: 10, type: "", affectations: null })).toMatchObject({
      type: "versement",
      affectations: undefined,
    });
  });

  it("annulation : identifiant du versement obligatoire, motif laissé au contrôle financier", () => {
    expect(versementSchema.parse({ action: "annuler", versementId: "7", motif: "Erreur de saisie" })).toEqual({
      action: "annuler",
      versementId: 7,
      motif: "Erreur de saisie",
    });
    expect(versementSchema.parse({ action: "annuler", versementId: 7 })).toMatchObject({ motif: "" });
    expect(erreur({ action: "annuler" }).error).toBe("Versement : valeur obligatoire");
    expect(erreur({ action: "annuler", versementId: "abc" }).error).toBe("Versement : nombre attendu");
    expect(erreur({ action: "annuler", versementId: 0 }).error).toBe("Versement invalide");
  });

  it("montant : mêmes messages que lib/finances", () => {
    expect(erreur({}).error).toBe("Montant invalide");
    expect(erreur({ montant: "abc" }).error).toBe("Montant invalide");
    expect(erreur({ montant: 0 }).error).toBe("Le montant doit être supérieur à 0");
    expect(erreur({ montant: -5 }).error).toBe("Le montant doit être supérieur à 0");
  });

  it("type, date, affectations illisibles : un message par champ", () => {
    expect(
      erreur({
        montant: 100,
        type: "cadeau",
        dateVersement: "30 du mois",
        mode: 3,
        affectations: [{ commandeId: "x", montant: 10 }, { commandeId: 4 }],
        autoriserTropPercu: "oui",
      }).fieldErrors
    ).toEqual({
      type: "Type inconnu",
      dateVersement: "Date invalide (format AAAA-MM-JJ)",
      mode: "Mode de paiement : texte attendu",
      "affectations.0.commandeId": "Commande : nombre attendu",
      "affectations.1.montant": "Montant affecté invalide",
      autoriserTropPercu: "Autoriser le trop-perçu : oui / non attendu",
    });
    expect(erreur({ montant: 100, affectations: "toutes" }).error).toBe("Affectations invalides : liste attendue");
  });

  it("refuse un corps qui n'est pas un objet", () => {
    for (const corps of [null, [], "texte", 3]) {
      expect(erreur(corps).error).toBe("Corps de requête invalide : objet attendu");
    }
  });
});
