import { describe, expect, it } from "vitest";
import { ETATS_BON, STATUT_APRES, actionsBon, commandeLivrable, etatBon } from "./bons-livraison";
import { STATUTS } from "./workflow";

const T = "2026-10-04T10:00:00Z";

describe("commandeLivrable", () => {
  const c = (p: Partial<Parameters<typeof commandeLivrable>[0]> = {}) =>
    commandeLivrable({ statut: STATUTS.PRETE_LIVRAISON, dateConfirmation: T, origine: "APP", blActif: false, ...p });

  it("commande confirmée, pas encore partie, sans BL actif : livrable dès la confirmation", () => {
    expect(c()).toBe(true);
    expect(c({ statut: STATUTS.CONFIRMEE })).toBe(true);
    expect(c({ statut: STATUTS.EN_PRODUCTION })).toBe(true);
  });
  it("déjà sur un bon actif, partie, livrée, clôturée ou annulée : non", () => {
    expect(c({ blActif: true })).toBe(false);
    expect(c({ statut: STATUTS.EXPEDIEE })).toBe(false);
    expect(c({ statut: STATUTS.LIVREE })).toBe(false);
    expect(c({ statut: STATUTS.CLOTUREE })).toBe(false);
    expect(c({ statut: STATUTS.ANNULEE })).toBe(false);
  });
  it("un devis (reçu, envoyé) n'est pas livrable", () => {
    expect(c({ statut: STATUTS.RECUE, dateConfirmation: null })).toBe(false);
    expect(c({ statut: STATUTS.DEVIS_ENVOYE, dateConfirmation: null })).toBe(false);
  });
  it("BL émis dont le bon a été annulé : à nouveau livrable", () => {
    expect(c({ statut: STATUTS.BL_EMIS, blActif: false })).toBe(true);
  });
});

describe("état et actions d'un bon", () => {
  it("état : annulé > livré > chez le livreur > émis", () => {
    expect(etatBon({})).toBe(ETATS_BON.EMIS);
    expect(etatBon({ expedieLe: T })).toBe(ETATS_BON.CHEZ_LIVREUR);
    expect(etatBon({ expedieLe: T, livreLe: T })).toBe(ETATS_BON.LIVRE);
    expect(etatBon({ livreLe: T, annuleLe: T })).toBe(ETATS_BON.ANNULE);
  });
  it("retrait : livrer ou annuler ; livraison : d'abord le livreur", () => {
    expect(actionsBon({ etat: ETATS_BON.EMIS, modeReception: "RETRAIT" })).toEqual(["livrer", "annuler"]);
    expect(actionsBon({ etat: ETATS_BON.EMIS, modeReception: "LIVRAISON" })).toEqual(["expedier", "livrer", "annuler"]);
    expect(actionsBon({ etat: ETATS_BON.CHEZ_LIVREUR, modeReception: "LIVRAISON" })).toEqual(["livrer", "annuler"]);
  });
  it("livré ou annulé : plus aucune action", () => {
    expect(actionsBon({ etat: ETATS_BON.LIVRE, modeReception: "RETRAIT" })).toEqual([]);
    expect(actionsBon({ etat: ETATS_BON.ANNULE, modeReception: "LIVRAISON" })).toEqual([]);
  });
  it("statut des commandes : BL émis → expédiée → livrée ; annulation → prête pour livraison", () => {
    expect(STATUT_APRES).toEqual({
      creer: STATUTS.BL_EMIS,
      expedier: STATUTS.EXPEDIEE,
      livrer: STATUTS.LIVREE,
      annuler: STATUTS.PRETE_LIVRAISON,
    });
  });
});
