import { describe, expect, it } from "vitest";
import { cleConnexion, creerLimiteur } from "./rate-limit";

function limiteur(max = 3, fenetreMs = 1000) {
  const horloge = { t: 1_000_000 };
  return { horloge, l: creerLimiteur({ max, fenetreMs, maintenant: () => horloge.t }) };
}

describe("creerLimiteur", () => {
  it("tolère max échecs puis bloque", () => {
    const { l } = limiteur();
    for (let i = 0; i < 2; i++) l.echec("a");
    expect(l.bloque("a")).toBe(false);
    l.echec("a");
    expect(l.bloque("a")).toBe(true);
  });

  it("isole les clés", () => {
    const { l } = limiteur();
    for (let i = 0; i < 3; i++) l.echec("a");
    expect(l.bloque("b")).toBe(false);
  });

  it("débloque quand les échecs sortent de la fenêtre glissante", () => {
    const { l, horloge } = limiteur();
    l.echec("a");
    horloge.t += 400;
    l.echec("a");
    l.echec("a");
    expect(l.bloque("a")).toBe(true);
    horloge.t += 700; // le 1er échec (t0) est sorti, pas les deux autres
    expect(l.bloque("a")).toBe(false);
    horloge.t += 400;
    expect(l.bloque("a")).toBe(false);
  });

  it("indique l'attente restante", () => {
    const { l, horloge } = limiteur(2, 10_000);
    expect(l.attenteSecondes("a")).toBe(0);
    l.echec("a");
    horloge.t += 2000;
    l.echec("a");
    expect(l.attenteSecondes("a")).toBe(8);
  });

  it("une connexion réussie remet le compteur à zéro", () => {
    const { l } = limiteur();
    l.echec("a");
    l.echec("a");
    l.reussite("a");
    l.echec("a");
    expect(l.bloque("a")).toBe(false);
  });

  it("ne cumule pas indéfiniment les horodatages", () => {
    const { l } = limiteur();
    for (let i = 0; i < 50; i++) l.echec("a");
    expect(l.bloque("a")).toBe(true);
  });
});

describe("cleConnexion", () => {
  it("ignore la casse et les espaces", () => {
    expect(cleConnexion("  Admin ")).toBe("admin");
  });
});
