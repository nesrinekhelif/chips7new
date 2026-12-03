import { describe, expect, it } from "vitest";
import { analyser, essai, prevoir, quantiteACommander } from "./prevision";

const P = { alpha: 0.4, beta: 0.2 };
const plat = new Array(12).fill(100);

describe("prevoir", () => {
  it("moyenne mobile : moyenne des 3 derniers mois", () => {
    expect(prevoir("ma", [10, 20, 30, 40, 50, 60], 2, P)).toEqual([50, 50]);
  });

  it("même mois l'an dernier : inapplicable sous 12 mois", () => {
    expect(prevoir("snaive", [1, 2, 3], 3, P)).toBeNull();
    expect(prevoir("snaive", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 2, P)).toEqual([1, 2]);
  });

  it("Holt : une demande constante reste constante", () => {
    for (const v of prevoir("holt", plat, 3, P)!) expect(v).toBeCloseTo(100, 6);
  });

  it("Croston : demande par à-coups", () => {
    const f = prevoir("croston", [0, 0, 60, 0, 0, 60, 0, 0, 60], 1, P)!;
    expect(f[0]).toBeCloseTo(20, 6);
  });
});

describe("essai", () => {
  it("erreur nulle sur une demande constante", () => {
    const e = essai("ma", plat, P)!;
    expect(e.mae).toBe(0);
    expect(e.rmse).toBe(0);
  });
});

describe("analyser", () => {
  const base = {
    historique: plat,
    methode: "ma" as const,
    params: P,
    service: "95",
    delaiJours: 60,
    couvertureMois: 3,
    stock: 1000,
    transit: 0,
    besoinCarnet: 0,
  };

  it("demande constante : point de commande = consommation pendant le délai", () => {
    const r = analyser(base);
    expect(r.stockSecurite).toBe(0);
    expect(r.consoDelai).toBeCloseTo(200, 6);
    expect(r.pointCommande).toBeCloseTo(200, 6);
    expect(r.niveauCible).toBeCloseTo(500, 6);
  });

  it("date de commande : stock 1000, 100/mois, point de commande 200 → vers le jour 240", () => {
    const r = analyser(base);
    expect(r.jourPointCommande).toBeGreaterThanOrEqual(239);
    expect(r.jourPointCommande).toBeLessThanOrEqual(241);
    expect(r.jourRupture).toBe(300);
  });

  it("position sous le point de commande : commander tout de suite", () => {
    const r = analyser({ ...base, stock: 150 });
    expect(r.jourPointCommande).toBe(0);
    expect(quantiteACommander(r, 0)).toBe(350);
  });

  it("le carnet peut imposer une quantité plus forte", () => {
    const r = analyser({ ...base, stock: 150 });
    expect(quantiteACommander(r, 900)).toBe(750);
  });

  it("le stock en transit compte dans la position", () => {
    expect(analyser({ ...base, stock: 100, transit: 400 }).position).toBe(500);
  });
});
