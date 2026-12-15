import { describe, expect, it } from "vitest";
import { LIBELLE_ARRONDI, factureVersDocument, instantaneFacture, lignesFacture, type SourceFacture } from "./factures";

const ligne = (prixUnitaire: number, quantite = 1) => ({ designation: "Forme", typeCalcul: "forfait", quantite, prixUnitaire });

describe("lignesFacture", () => {
  it("intègre le coefficient au prix unitaire, sans ajustement quand le total tombe juste", () => {
    expect(lignesFacture([ligne(100, 2)], 1.5, 300)).toEqual([expect.objectContaining({ prixUnitaire: 150, totalLigne: 300 })]);
  });

  it("coefficient invalide : 1 ; écart d'arrondi rattrapé par une ligne d'ajustement", () => {
    const l = lignesFacture([ligne(10)], 0, 10.01);
    expect(l.map((x) => [x.designation, x.totalLigne])).toEqual([
      ["Forme", 10],
      [LIBELLE_ARRONDI, 0.01],
    ]);
    expect(lignesFacture([], Number.NaN, 50)).toEqual([]);
  });
});

describe("instantané et document", () => {
  const src: SourceFacture = {
    numeroCommande: "C1/2026",
    nomFichier: "boite.dxf",
    numeroBL: null,
    entreprise: { raisonSociale: "CHIP7", adresse: null, telephone: null, email: null, identifiantFiscal: null },
    devise: "DA",
    client: null,
    devis: {
      numeroDevis: "D1",
      coefficient: 1,
      montantHt: 100,
      tauxTva: 19,
      montantTva: 19,
      montantTtc: 119,
      conditionsPaiement: null,
      lignes: [ligne(100)],
    },
  };

  it("client absent : champs vides ; facture annulée puis active en document", () => {
    const d = instantaneFacture(src, { numero: "FAC 1", le: new Date("2026-12-01"), par: null });
    expect(d.client).toEqual({ nom: null, adresse: null, telephone: null, email: null });
    expect(instantaneFacture({ ...src, client: { nom: "A", adresse: "B", telephone: null, email: null } }, { numero: "FAC 1", le: new Date(), par: "x" }).client.nom).toBe("A");

    const base = {
      id: 1, numero: "FAC 1", dateEmission: new Date("2026-12-01"), emisPar: null, devisId: 1, blNumero: null,
      montantHt: "100.00", tauxTva: 19, montantTva: "19", montantTtc: "119", donnees: d,
      annuleeLe: null, annuleePar: null, motifAnnulation: null,
    };
    const actif = factureVersDocument(base, 1);
    expect(actif).toMatchObject({ type: "FAC", actif: true, annuleLe: null, donnees: { montantTtc: 119, montantHt: 100 } });
    const annulee = factureVersDocument({ ...base, annuleeLe: new Date("2026-12-02"), motifAnnulation: "erreur" }, 2);
    expect(annulee).toMatchObject({ actif: false, version: 2, annuleLe: "2026-12-02T00:00:00.000Z" });
  });
});
