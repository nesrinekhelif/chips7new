import { describe, expect, it } from "vitest";
import { STATUTS_FINANCIERS as SF, acompte, rapprochement, statutFinancier } from "./finance-statut";
import { LIBELLE_ARRONDI, factureVersDocument, instantaneFacture, lignesFacture } from "./factures";
import { STATUTS } from "./workflow";

const base = { prix: 10000, verse: 0, reste: 10000, avecFacture: false, factureActive: false };

describe("statutFinancier", () => {
  it("avant confirmation : en attente, ou acompte si le client a versé", () => {
    expect(statutFinancier({ ...base, statut: STATUTS.RECUE, prix: 0, reste: 0 })).toBe(SF.EN_ATTENTE_CONFIRMATION);
    expect(statutFinancier({ ...base, statut: STATUTS.DEVIS_ENVOYE })).toBe(SF.EN_ATTENTE_CONFIRMATION);
    expect(statutFinancier({ ...base, statut: STATUTS.DEVIS_ENVOYE, verse: 3000, reste: 7000 })).toBe(SF.ACOMPTE);
  });

  it("commande due sans facture : en attente de règlement, acompte, soldée", () => {
    expect(statutFinancier({ ...base, statut: STATUTS.CONFIRMEE })).toBe(SF.EN_ATTENTE_REGLEMENT);
    expect(statutFinancier({ ...base, statut: STATUTS.EN_PRODUCTION, verse: 3000, reste: 7000 })).toBe(SF.ACOMPTE);
    expect(statutFinancier({ ...base, statut: STATUTS.LIVREE, verse: 10000, reste: 0 })).toBe(SF.SOLDEE);
    // Trop-perçu : soldée aussi
    expect(statutFinancier({ ...base, statut: STATUTS.LIVREE, verse: 10500, reste: -500 })).toBe(SF.SOLDEE);
  });

  it("avec facture active : facturée tant que le reste est positif", () => {
    const f = { ...base, avecFacture: true, factureActive: true };
    expect(statutFinancier({ ...f, statut: STATUTS.BL_EMIS })).toBe(SF.FACTUREE);
    expect(statutFinancier({ ...f, statut: STATUTS.LIVREE, verse: 4000, reste: 6000 })).toBe(SF.FACTUREE);
    expect(statutFinancier({ ...f, statut: STATUTS.LIVREE, verse: 10000, reste: 0 })).toBe(SF.SOLDEE);
    // Avant facturation : cas sans facture
    expect(statutFinancier({ ...f, factureActive: false, statut: STATUTS.BL_EMIS })).toBe(SF.EN_ATTENTE_REGLEMENT);
  });

  it("clôturée et annulée", () => {
    expect(statutFinancier({ ...base, statut: STATUTS.CLOTUREE, verse: 10000, reste: 0 })).toBe(SF.CLOTUREE);
    expect(statutFinancier({ ...base, statut: STATUTS.ANNULEE, verse: 2000 })).toBe(SF.ANNULEE);
  });
});

describe("rapprochement", () => {
  it("sans écart", () => {
    const r = rapprochement({ montantDevis: 11900, prix: 11900, montantFacture: 11900, encaisse: 11900 });
    expect(r).toMatchObject({ ok: true, ecarts: [] });
    expect(r.controles.map((c) => c.cle)).toEqual(["devis", "facture", "encaisse"]);
  });

  it("écart devis / commande : avenant requis", () => {
    const r = rapprochement({ montantDevis: 10000, prix: 12000, montantFacture: null, encaisse: null });
    expect(r.ok).toBe(false);
    expect(r.ecarts).toHaveLength(1);
    expect(r.ecarts[0]).toContain("avenant requis");
    expect(r.controles).toHaveLength(1);
  });

  it("écarts facture et encaissé ; tolérance d'arrondi", () => {
    const r = rapprochement({ montantDevis: null, prix: 1000, montantFacture: 999, encaisse: 800 });
    expect(r.ecarts).toHaveLength(2);
    expect(rapprochement({ montantDevis: 1000.001, prix: 1000, montantFacture: null, encaisse: 999.999 }).ok).toBe(true);
  });

  it("rien à contrôler : ok", () => {
    expect(rapprochement({ montantDevis: null, prix: 500, montantFacture: null, encaisse: null })).toEqual({
      ok: true,
      ecarts: [],
      controles: [],
    });
  });
});

describe("acompte", () => {
  it("attendu, encaissé plafonné, restant", () => {
    expect(acompte({ montant: 10000, acomptePct: 30, verse: 1000 })).toEqual({ attendu: 3000, encaisse: 1000, restant: 2000 });
    expect(acompte({ montant: 10000, acomptePct: 30, verse: 5000 })).toEqual({ attendu: 3000, encaisse: 3000, restant: 0 });
    expect(acompte({ montant: 10000, acomptePct: 0, verse: 5000 })).toEqual({ attendu: 0, encaisse: 0, restant: 0 });
    expect(acompte({ montant: 333.33, acomptePct: 50, verse: 0 }).attendu).toBe(166.67);
  });
});

describe("factures (instantané)", () => {
  const src = {
    numeroCommande: "01545/26",
    nomFichier: "Boîte pizza 30",
    numeroBL: "BL 01545/26",
    entreprise: { raisonSociale: "CHIP7", adresse: "Oran", telephone: null, email: null, identifiantFiscal: "NIF 1" },
    devise: "DA",
    client: { nom: "Client A", adresse: "Alger", telephone: "0550", email: null },
    devis: {
      numeroDevis: "DEV 01545/26",
      coefficient: 1,
      montantHt: 10000,
      tauxTva: 19,
      montantTva: 1900,
      montantTtc: 11900,
      conditionsPaiement: "30 % à la commande",
      lignes: [
        { designation: "Forme", typeCalcul: "surface", quantite: 2, prixUnitaire: 4000 },
        { designation: "Mousse", typeCalcul: "forfait", quantite: 1, prixUnitaire: 2000 },
      ],
    },
  };
  const T = new Date("2026-09-29T08:00:00Z");

  it("références, entreprise, client, montants", () => {
    const d = instantaneFacture(src, { numero: "FAC 00012/26", le: T, par: "finance" });
    expect(d).toMatchObject({
      numero: "FAC 00012/26",
      codeCommande: "01545/26",
      numeroDevis: "DEV 01545/26",
      numeroBL: "BL 01545/26",
      montantHt: 10000,
      montantTva: 1900,
      montantTtc: 11900,
      dateEmission: T.toISOString(),
    });
    expect(d.entreprise.identifiantFiscal).toBe("NIF 1");
    expect(d.lignes.map((l) => l.totalLigne)).toEqual([8000, 2000]);
  });

  it("coefficient intégré au prix unitaire, ligne d'arrondi si besoin", () => {
    const l = lignesFacture([{ designation: "A", typeCalcul: "u", quantite: 3, prixUnitaire: 33.33 }], 1.1, 110);
    expect(l[0].prixUnitaire).toBe(36.66);
    expect(l[l.length - 1].designation).toBe(LIBELLE_ARRONDI);
    expect(l.reduce((s, x) => s + x.totalLigne, 0)).toBeCloseTo(110, 2);
    expect(lignesFacture([{ designation: "A", typeCalcul: "u", quantite: 2, prixUnitaire: 50 }], 1, 100)).toHaveLength(1);
  });

  it("format DocumentDTO « FAC »", () => {
    const donnees = instantaneFacture(src, { numero: "FAC 00012/26", le: T, par: "finance" });
    const doc = factureVersDocument(
      {
        id: 4,
        numero: "FAC 00012/26",
        dateEmission: T,
        emisPar: "finance",
        devisId: 1,
        blNumero: "BL 01545/26",
        montantHt: "10000",
        tauxTva: 19,
        montantTva: "1900",
        montantTtc: "11900",
        donnees,
        annuleeLe: null,
        annuleePar: null,
        motifAnnulation: null,
      },
      1
    );
    expect(doc).toMatchObject({ type: "FAC", actif: true, version: 1, emisLe: T.toISOString(), annuleLe: null });
    expect(doc.donnees).toMatchObject({ montantTtc: 11900 });
  });
});
