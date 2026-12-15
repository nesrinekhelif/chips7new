import { describe, expect, it } from "vitest";
import {
  DEVIS,
  STATUTS_DEVIS,
  arrondi2,
  calculerDevis,
  decouperPage,
  devisModifiable,
  echeances,
  numeroDevis,
  totalLigne,
} from "./devis";

describe("calculerDevis", () => {
  const lignes = [
    { quantite: 2, prixUnitaire: 1000 },
    { quantite: 0.5, prixUnitaire: 300 },
  ];

  it("sans facture : pas de TVA, montant dû = HT", () => {
    const r = calculerDevis({ lignes, coefficient: 1, avecFacture: false, tauxTva: 19 });
    expect(r).toEqual({ totalLignes: 2150, ht: 2150, tauxTva: 0, tva: 0, ttc: 2150, du: 2150 });
  });

  it("avec facture : TVA appliquée, montant dû = TTC", () => {
    const r = calculerDevis({ lignes, coefficient: 1, avecFacture: true, tauxTva: 19 });
    expect(r.ht).toBe(2150);
    expect(r.tauxTva).toBe(19);
    expect(r.tva).toBe(408.5);
    expect(r.ttc).toBe(2558.5);
    expect(r.du).toBe(2558.5);
  });

  it("applique le coefficient au total des lignes", () => {
    const r = calculerDevis({ lignes, coefficient: 1.2, avecFacture: false, tauxTva: 19 });
    expect(r.totalLignes).toBe(2150);
    expect(r.ht).toBe(2580);
    expect(r.du).toBe(2580);
  });

  it("coefficient invalide : ramené à 1", () => {
    expect(calculerDevis({ lignes, coefficient: 0, avecFacture: false, tauxTva: 19 }).ht).toBe(2150);
    expect(calculerDevis({ lignes, coefficient: NaN, avecFacture: false, tauxTva: 19 }).ht).toBe(2150);
  });

  it("arrondit à 2 décimales", () => {
    expect(arrondi2(1.005)).toBe(1.01);
    expect(arrondi2(2.675)).toBe(2.68);
    expect(totalLigne(0.333, 10)).toBe(3.33);
    const r = calculerDevis({
      lignes: [{ quantite: 1.237, prixUnitaire: 999.99 }],
      coefficient: 1.15,
      avecFacture: true,
      tauxTva: 19,
    });
    expect(r.totalLignes).toBe(1236.99);
    expect(r.ht).toBe(1422.54);
    expect(r.tva).toBe(270.28);
    expect(r.ttc).toBe(1692.82);
  });

  it("aucune ligne : tout à 0", () => {
    const r = calculerDevis({ lignes: [], coefficient: 1.3, avecFacture: true, tauxTva: 19 });
    expect(r.du).toBe(0);
    expect(r.ttc).toBe(0);
  });
});

describe("numeroDevis", () => {
  it("reprend le code commande, suffixe la version à partir de 2", () => {
    expect(numeroDevis("C12/2026")).toBe("D12/2026");
    expect(numeroDevis("C12/2026", 1)).toBe("D12/2026");
    expect(numeroDevis("C12/2026", 2)).toBe("D12/2026 v2");
    expect(numeroDevis("01545/26")).toBe("D01545/26");
  });
});

describe("statuts", () => {
  it("liste les 7 statuts, seul le brouillon est modifiable", () => {
    expect(STATUTS_DEVIS).toEqual(["Brouillon", "Soumis", "Validé", "Envoyé", "Accepté", "Refusé", "Remplacé"]);
    expect(devisModifiable(DEVIS.BROUILLON)).toBe(true);
    for (const s of STATUTS_DEVIS.filter((s) => s !== DEVIS.BROUILLON)) expect(devisModifiable(s)).toBe(false);
    expect(devisModifiable(null)).toBe(false);
  });
});

describe("echeances", () => {
  const valide = new Date("2026-09-28T08:00:00Z");
  const base = { dateValidationGerant: valide, dateEnvoi: null, validiteJ: 30, delaiEnvoiDevisH: 24 };

  it("sans validation : aucune échéance", () => {
    const e = echeances({ ...base, dateValidationGerant: null }, new Date("2026-12-01"));
    expect(e).toEqual({ envoyerAvant: null, envoiEnRetard: false, valableJusquau: null, expire: false });
  });

  it("envoi à faire dans le délai après validation", () => {
    const e = echeances(base, new Date("2026-09-28T20:00:00Z"));
    expect(e.envoyerAvant?.toISOString()).toBe("2026-09-29T08:00:00.000Z");
    expect(e.envoiEnRetard).toBe(false);
  });

  it("envoi en retard une fois le délai dépassé", () => {
    expect(echeances(base, new Date("2026-09-29T09:00:00Z")).envoiEnRetard).toBe(true);
  });

  it("une fois envoyé : plus de retard, validité à compter de l'envoi", () => {
    const e = echeances({ ...base, dateEnvoi: "2026-09-30T08:00:00Z" }, new Date("2026-10-15T00:00:00Z"));
    expect(e.envoiEnRetard).toBe(false);
    expect(e.valableJusquau?.toISOString()).toBe("2026-10-30T08:00:00.000Z");
    expect(e.expire).toBe(false);
  });

  it("expiré après la validité", () => {
    const e = echeances({ ...base, dateEnvoi: "2026-09-30T08:00:00Z" }, new Date("2026-11-01T00:00:00Z"));
    expect(e.expire).toBe(true);
  });

  it("un devis accepté n'expire plus", () => {
    const e = echeances(
      { ...base, dateEnvoi: "2026-09-30T08:00:00Z", statut: DEVIS.ACCEPTE },
      new Date("2026-12-01T00:00:00Z")
    );
    expect(e.expire).toBe(false);
    expect(e.valableJusquau).not.toBeNull();
  });
});

describe("devis courant et avenant (lot 5)", () => {
  it("un avenant abandonné n'est pas le devis courant", async () => {
    const { estDevisCourant, estAvenantEnCours } = await import("./devis");
    expect(estDevisCourant({ statut: "Accepté" })).toBe(true);
    expect(estDevisCourant({ statut: "Remplacé" })).toBe(false);
    expect(estDevisCourant({ statut: "Refusé" })).toBe(true);
    expect(estDevisCourant({ statut: "Refusé", avenant: true })).toBe(false);
    expect(estAvenantEnCours({ statut: "Brouillon", avenant: true })).toBe(true);
    expect(estAvenantEnCours({ statut: "Brouillon" })).toBe(false);
    expect(estAvenantEnCours(null)).toBe(false);
  });
});

describe("decouperPage", () => {
  it("prend d'abord les dossiers à chiffrer, puis les devis", () => {
    expect(decouperPage(3, 1, 2)).toEqual({ aChiffrer: { debut: 0, fin: 2 }, devisSkip: 0, devisTake: 0 });
    expect(decouperPage(3, 2, 2)).toEqual({ aChiffrer: { debut: 2, fin: 3 }, devisSkip: 0, devisTake: 1 });
    expect(decouperPage(3, 3, 2)).toEqual({ aChiffrer: { debut: 0, fin: 0 }, devisSkip: 1, devisTake: 2 });
    expect(decouperPage(0, 2, 50)).toEqual({ aChiffrer: { debut: 0, fin: 0 }, devisSkip: 50, devisTake: 50 });
  });
});
