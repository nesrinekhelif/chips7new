import { describe, expect, it, vi } from "vitest";

// formatErreurZod (lib/api) : forme de la réponse 400 ; ni base ni session dans ces tests.
vi.mock("../db", () => ({ db: {} }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

import { formatErreurZod } from "../api";
import { actionSchema, commandeUpdateSchema, paiementSchema } from "./commande";

const erreur = (schema: { safeParse: (v: unknown) => any }, corps: unknown) => {
  const r = schema.safeParse(corps);
  expect(r.success).toBe(false);
  return formatErreurZod(r.error);
};

describe("commandeUpdateSchema (PUT /api/commandes/[id])", () => {
  it("corps vide : rien à modifier", () => {
    expect(commandeUpdateSchema.parse({})).toEqual({});
  });

  it("formulaire de la liste des commandes : mêmes valeurs qu'avant la validation", () => {
    const r = commandeUpdateSchema.parse({
      clientId: 12,
      nomFichier: "  FORME-123 ",
      dateCommande: "2026-09-30",
      typeEntree: "MODELE_A_CONVERTIR",
      avecFacture: true,
      typeCarton: "",
      typeMachine: "Bobst",
      longueurMm: "250",
      largeurMm: "",
      prixChip7: 4500.5,
      verse: 1000, // ignoré : le versé découle des versements
      delaiEnlevementJ: 3,
      observation: "",
      fichierRecu: false,
    });
    expect(r).toEqual({
      clientId: 12,
      nomFichier: "FORME-123",
      dateCommande: new Date("2026-09-30"),
      typeEntree: "MODELE_A_CONVERTIR",
      avecFacture: true,
      typeCarton: null,
      typeMachine: "Bobst",
      longueurMm: 250,
      largeurMm: null,
      prixChip7: 4500.5,
      delaiEnlevementJ: 3,
      observation: null,
      fichierRecu: false,
    });
  });

  it("valeurs vides : prix et délai à 0, quantité au moins 1, date et type inchangés", () => {
    expect(
      commandeUpdateSchema.parse({
        prixChip7: "",
        delaiEnlevementJ: null,
        quantite: 0,
        dateCommande: "",
        typeEntree: "",
        canalReception: null,
        avecFacture: null,
      })
    ).toEqual({ prixChip7: 0, delaiEnlevementJ: 0, quantite: 1, canalReception: null, avecFacture: false });
    expect(commandeUpdateSchema.parse({ quantite: "3", prixChip7: "1200,50" })).toEqual({
      quantite: 3,
      prixChip7: 1200.5,
    });
  });

  it("une commande ne peut pas être sans client : client vide ou nul refusé, absent inchangé", () => {
    for (const clientId of [null, "", 0, -2, 1.5]) {
      expect(Object.keys(erreur(commandeUpdateSchema, { clientId }).fieldErrors)).toEqual(["clientId"]);
    }
    expect(erreur(commandeUpdateSchema, { clientId: null }).error).toBe(
      "Client obligatoire : toute commande est rattachée à un client"
    );
    expect(commandeUpdateSchema.parse({ clientId: "7" })).toEqual({ clientId: 7 });
  });

  it("le statut est transmis tel quel (la route refuse un changement hors procédure)", () => {
    expect(commandeUpdateSchema.parse({ statut: "Reçue" })).toEqual({ statut: "Reçue" });
  });

  it("nom du fichier vide ou absent de type texte : message d'origine", () => {
    for (const nomFichier of ["", "   ", null, 12]) {
      expect(erreur(commandeUpdateSchema, { nomFichier })).toEqual({
        error: "Le nom du fichier est obligatoire",
        fieldErrors: { nomFichier: "Le nom du fichier est obligatoire" },
      });
    }
  });

  it("refuse les valeurs illisibles avec un message par champ", () => {
    expect(
      erreur(commandeUpdateSchema, {
        prixChip7: "abc",
        longueurMm: [250],
        delaiEnlevementJ: 1.5,
        quantite: 2.5,
        dateCommande: "pas une date",
        typeEntree: "AUTRE",
        clientId: "x",
        avecFacture: "oui",
        observation: 12,
      }).fieldErrors
    ).toEqual({
      prixChip7: "Prix : nombre attendu",
      longueurMm: "Longueur : nombre attendu",
      delaiEnlevementJ: "Délai d'enlèvement : nombre entier attendu",
      quantite: "Quantité : nombre entier attendu",
      dateCommande: "Date de commande invalide",
      typeEntree: "Type d'entrée invalide (attendu : TRACE_FOURNI, MODELE_A_CONVERTIR)",
      clientId: "Client obligatoire : toute commande est rattachée à un client",
      avecFacture: "Avec facture : oui / non attendu",
      observation: "Observation : texte attendu",
    });
  });

  it("refuse un prix négatif", () => {
    expect(erreur(commandeUpdateSchema, { prixChip7: -100 }).error).toBe("Prix : montant négatif refusé");
  });

  it("refuse un corps qui n'est pas un objet", () => {
    for (const corps of [null, [], "texte", 3]) {
      expect(erreur(commandeUpdateSchema, corps).error).toBe("Corps de requête invalide : objet attendu");
    }
  });
});

describe("actionSchema (POST /api/commandes/[id]/actions)", () => {
  it("action seule : saisie vide", () => {
    expect(actionSchema.parse({ action: "valider_devis" })).toEqual({ action: "valider_devis", saisie: {} });
    expect(actionSchema.parse({ action: "x", saisie: null })).toEqual({ action: "x", saisie: {} });
  });

  it("garde les valeurs texte, nombre et oui / non ; une valeur null compte comme absente", () => {
    expect(
      actionSchema.parse({ action: "envoyer_devis", saisie: { canal: "Email", montant: 1200, ok: false, motif: null, vide: "" } })
    ).toEqual({ action: "envoyer_devis", saisie: { canal: "Email", montant: 1200, ok: false, vide: "" } });
  });

  it("action absente ou non textuelle : « Action inconnue » (comme une action qui n'existe pas)", () => {
    for (const corps of [{}, { action: null }, { action: 3 }, { saisie: {} }]) {
      expect(erreur(actionSchema, corps).error).toBe("Action inconnue");
    }
  });

  it("refuse une saisie qui n'est pas un objet de valeurs simples", () => {
    expect(erreur(actionSchema, { action: "x", saisie: "texte" }).error).toBe("Saisie invalide : objet attendu");
    expect(erreur(actionSchema, { action: "x", saisie: ["a"] }).error).toBe("Saisie invalide : objet attendu");
    expect(erreur(actionSchema, { action: "x", saisie: { motif: { a: 1 }, liste: [1] } }).fieldErrors).toEqual({
      "saisie.motif": "Valeur de saisie invalide (texte, nombre ou oui / non attendu)",
      "saisie.liste": "Valeur de saisie invalide (texte, nombre ou oui / non attendu)",
    });
  });
});

describe("paiementSchema (POST /api/commandes/[id]/paiement)", () => {
  it("solder : mode Espèces et crédit utilisé par défaut", () => {
    expect(paiementSchema.parse({ action: "solder" })).toEqual({
      action: "solder",
      mode: "Espèces",
      reference: undefined,
      utiliserCredit: true,
      motif: "Remise en non payée",
    });
    expect(
      paiementSchema.parse({ action: "solder", mode: "Chèque", reference: "CHQ 12", utiliserCredit: false })
    ).toMatchObject({ mode: "Chèque", reference: "CHQ 12", utiliserCredit: false });
    expect(paiementSchema.parse({ action: "solder", mode: "" }).mode).toBe("Espèces");
  });

  it("detacher : motif par défaut si vide", () => {
    expect(paiementSchema.parse({ action: "detacher", motif: "Chèque rejeté" }).motif).toBe("Chèque rejeté");
    expect(paiementSchema.parse({ action: "detacher", motif: "" }).motif).toBe("Remise en non payée");
  });

  it("action ou mode inconnus : 400 lisible", () => {
    expect(erreur(paiementSchema, { action: "rembourser" }).error).toBe("Action inconnue");
    expect(erreur(paiementSchema, {}).error).toBe("Action inconnue");
    expect(erreur(paiementSchema, { action: "solder", mode: "Troc" }).error).toBe("Mode de paiement inconnu : Troc");
    expect(erreur(paiementSchema, { action: "solder", reference: 12 }).error).toBe("Référence : texte attendu");
  });
});
