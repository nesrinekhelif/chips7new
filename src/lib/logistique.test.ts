import { describe, expect, it } from "vitest";
import { actionDuDeplacement, colonneDe } from "./logistique";
import { STATUTS } from "./workflow";

describe("logistique", () => {
  it("range chaque statut de livraison dans sa colonne, et rien d'autre", () => {
    expect(colonneDe(STATUTS.PRETE_LIVRAISON)).toBe("prete");
    expect(colonneDe(STATUTS.BL_EMIS)).toBe("bl");
    expect(colonneDe(STATUTS.EXPEDIEE)).toBe("expediee");
    expect(colonneDe(STATUTS.LIVREE)).toBe("livree");
    expect(colonneDe(STATUTS.EN_PRODUCTION)).toBeNull();
  });

  it("le mode de réception décide entre livreur et remise au client", () => {
    expect(actionDuDeplacement("bl", "expediee", "LIVRAISON")).toBe("expedier");
    expect(actionDuDeplacement("bl", "expediee", "RETRAIT")).toBeNull();
    expect(actionDuDeplacement("bl", "livree", "RETRAIT")).toBe("remettre_client");
    expect(actionDuDeplacement("bl", "livree", "LIVRAISON")).toBeNull();
  });

  it("échec de livraison : retour au BL ; pas de saut ni de retour arrière ailleurs", () => {
    expect(actionDuDeplacement("expediee", "bl", "LIVRAISON")).toBe("echec_livraison");
    expect(actionDuDeplacement("prete", "livree", "RETRAIT")).toBeNull();
    expect(actionDuDeplacement("livree", "expediee", "LIVRAISON")).toBeNull();
  });
});
