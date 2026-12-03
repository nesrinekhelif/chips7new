import { describe, expect, it } from "vitest";
import { evaluerCredit, jaugeCredit, peutDeroger, type PositionCredit } from "./credit";

const libre: PositionCredit = { plafond: null, encoursHt: 0, delaiJours: null, plusAncienneJours: null };

describe("evaluerCredit — plafond de créance", () => {
  it("sans plafond ni délai, rien n'est bloqué, quel que soit l'encours", () => {
    expect(evaluerCredit({ ...libre, encoursHt: 9_000_000, plusAncienneJours: 400 }, 500_000)).toEqual({
      bloque: false,
      raisons: [],
    });
  });

  it("accepte une commande qui reste sous le plafond ou l'atteint exactement", () => {
    const p = { ...libre, plafond: 100_000, encoursHt: 60_000 };
    expect(evaluerCredit(p, 30_000).bloque).toBe(false);
    expect(evaluerCredit(p, 40_000).bloque).toBe(false);
  });

  it("bloque quand l'encours + la commande dépasse le plafond, en expliquant le calcul", () => {
    const r = evaluerCredit({ ...libre, plafond: 100_000, encoursHt: 60_000 }, 40_000.5);
    expect(r.bloque).toBe(true);
    expect(r.raisons).toHaveLength(1);
    expect(r.raisons[0]).toContain("Plafond de créance dépassé");
    expect(r.raisons[0]).toContain("ce devis");
    expect(r.raisons[0]).toMatch(/100[\s  ]000,00 DA HT/);
  });

  it("un plafond à 0 impose le paiement d'avance : bloque tout encours, laisse passer une commande déjà payée", () => {
    const p = { ...libre, plafond: 0 };
    expect(evaluerCredit({ ...p, encoursHt: 0 }, 1_000).bloque).toBe(true);
    // Acompte couvrant la commande : l'encours est négatif (crédit du client)
    expect(evaluerCredit({ ...p, encoursHt: -1_000 }, 1_000).bloque).toBe(false);
  });

  it("le crédit du client (encours négatif) élargit la marge", () => {
    expect(evaluerCredit({ ...libre, plafond: 50_000, encoursHt: -20_000 }, 70_000).bloque).toBe(false);
    expect(evaluerCredit({ ...libre, plafond: 50_000, encoursHt: -20_000 }, 70_001).bloque).toBe(true);
  });

  it("nomme l'avenant dans le message", () => {
    const r = evaluerCredit({ ...libre, plafond: 10, encoursHt: 10 }, 5, "cet avenant");
    expect(r.raisons[0]).toContain("cet avenant");
  });

  it("un avenant sans hausse (ajout 0) n'est jamais bloqué, même pour un client déjà au-dessus du plafond ou en retard", () => {
    expect(evaluerCredit({ ...libre, plafond: 100, encoursHt: 120, delaiJours: 30, plusAncienneJours: 90 }, 0).bloque).toBe(false);
  });
});

describe("evaluerCredit — délai de paiement", () => {
  const p: PositionCredit = { ...libre, delaiJours: 30 };
  const AJOUT = 1_000; // une confirmation ajoute toujours un montant

  it("tolère une commande impayée dans le délai, jour limite compris", () => {
    expect(evaluerCredit({ ...p, plusAncienneJours: 12 }, AJOUT).bloque).toBe(false);
    expect(evaluerCredit({ ...p, plusAncienneJours: 30 }, AJOUT).bloque).toBe(false);
  });

  it("bloque au-delà du délai du client", () => {
    const r = evaluerCredit({ ...p, plusAncienneJours: 31 }, AJOUT);
    expect(r.bloque).toBe(true);
    expect(r.raisons[0]).toContain("Délai de paiement dépassé");
    expect(r.raisons[0]).toContain("31 j");
    expect(r.raisons[0]).toContain("30 j");
  });

  it("ne bloque pas un client sans commande impayée, ni un client sans délai (90 j pour l'un, 30 j pour l'autre)", () => {
    expect(evaluerCredit({ ...p, plusAncienneJours: null }, AJOUT).bloque).toBe(false);
    expect(evaluerCredit({ ...libre, plusAncienneJours: 200 }, AJOUT).bloque).toBe(false);
    expect(evaluerCredit({ ...libre, delaiJours: 90, plusAncienneJours: 60 }, AJOUT).bloque).toBe(false);
    expect(evaluerCredit({ ...libre, delaiJours: 30, plusAncienneJours: 60 }, AJOUT).bloque).toBe(true);
  });

  it("cumule les deux raisons", () => {
    const r = evaluerCredit({ plafond: 100, encoursHt: 100, delaiJours: 30, plusAncienneJours: 45 }, 10);
    expect(r.raisons).toHaveLength(2);
  });
});

describe("peutDeroger", () => {
  it("réservé au gérant et à l'administrateur", () => {
    expect(peutDeroger(["gerant"], false)).toBe(true);
    expect(peutDeroger([], true)).toBe(true);
    for (const roles of [["administration"], ["finance"], ["technique", "atelier"], []]) {
      expect(peutDeroger(roles, false)).toBe(false);
    }
  });
});

describe("jaugeCredit", () => {
  it("sans plafond : libre, ou dépassé si le délai de paiement l'est", () => {
    expect(jaugeCredit(libre)).toEqual({ niveau: "libre", pourcent: null });
    expect(jaugeCredit({ ...libre, delaiJours: 30, plusAncienneJours: 50 }).niveau).toBe("depasse");
  });

  it("ok, alerte à 80 %, dépassé au-delà du plafond", () => {
    const base = { ...libre, plafond: 100_000 };
    expect(jaugeCredit({ ...base, encoursHt: 50_000 })).toEqual({ niveau: "ok", pourcent: 50 });
    expect(jaugeCredit({ ...base, encoursHt: 80_000 }).niveau).toBe("alerte");
    expect(jaugeCredit({ ...base, encoursHt: 100_000 }).niveau).toBe("alerte");
    expect(jaugeCredit({ ...base, encoursHt: 100_001 }).niveau).toBe("depasse");
  });

  it("un client créditeur est à 0 %", () => {
    expect(jaugeCredit({ ...libre, plafond: 100, encoursHt: -30 })).toEqual({ niveau: "ok", pourcent: 0 });
  });

  it("plafond à 0 : pas de pourcentage, dépassé dès qu'il y a un encours", () => {
    expect(jaugeCredit({ ...libre, plafond: 0, encoursHt: 0 })).toEqual({ niveau: "ok", pourcent: null });
    expect(jaugeCredit({ ...libre, plafond: 0, encoursHt: 500 })).toEqual({ niveau: "depasse", pourcent: null });
  });
});
