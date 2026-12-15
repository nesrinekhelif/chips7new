import { describe, expect, it } from "vitest";
import * as commercial from "./commercial";
import * as encaissement from "./encaissement";
import { DEVIS } from "./devis";
import { STATUTS } from "./workflow";

describe("commercial", () => {
  const c = (statut: string, devisStatut: string | null = null) => commercial.colonneDe({ statut, devisStatut });

  it("range la demande selon l'état de son devis", () => {
    expect(c(STATUTS.RECUE)).toBe("chiffrer");
    expect(c(STATUTS.RECUE, DEVIS.BROUILLON)).toBe("chiffrer");
    expect(c(STATUTS.RECUE, DEVIS.SOUMIS)).toBe("validation");
    expect(c(STATUTS.RECUE, DEVIS.VALIDE)).toBe("envoi");
    expect(c(STATUTS.DEVIS_ENVOYE, DEVIS.ENVOYE)).toBe("envoye");
    expect(c(STATUTS.CONFIRMEE, DEVIS.ACCEPTE)).toBe("confirmee");
    expect(c(STATUTS.EN_PRODUCTION)).toBeNull();
  });

  it("chaque glisser correspond à une action de la procédure, sans saut", () => {
    expect(commercial.actionDuDeplacement("envoye", "confirmee")).toBe("confirmer");
    expect(commercial.actionDuDeplacement("envoye", "chiffrer")).toBe("negocier");
    expect(commercial.actionDuDeplacement("chiffrer", "confirmee")).toBeNull();
  });
});

describe("finance", () => {
  const f = (statut: string, reste: number, avecFacture = false, factureNumero: string | null = null) =>
    encaissement.colonneDe({ statut, reste, avecFacture, factureNumero });

  it("à encaisser tant qu'il reste à payer, puis facture si demandée, puis clôture une fois livrée", () => {
    expect(f(STATUTS.BL_EMIS, 100)).toBe("encaisser");
    expect(f(STATUTS.LIVREE, 100, true)).toBe("encaisser");
    expect(f(STATUTS.EXPEDIEE, 0, true)).toBe("facturer");
    expect(f(STATUTS.LIVREE, 0, true, "FAC 1")).toBe("cloturer");
    expect(f(STATUTS.LIVREE, 0)).toBe("cloturer");
    expect(f(STATUTS.CLOTUREE, 0)).toBe("cloturees");
  });

  it("rien à faire : soldée mais pas encore livrée, ou pas encore au BL", () => {
    expect(f(STATUTS.EXPEDIEE, 0)).toBeNull();
    expect(f(STATUTS.EN_PRODUCTION, 100)).toBeNull();
  });

  it("l'encaissement ne se fait pas par glisser", () => {
    expect(encaissement.actionDuDeplacement("encaisser", "facturer")).toBeNull();
    expect(encaissement.actionDuDeplacement("cloturer", "cloturees")).toBe("cloturer");
  });
});
