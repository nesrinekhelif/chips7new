import { describe, expect, it } from "vitest";
import { ROLES } from "./workflow";
import {
  DROITS_PAR_DEFAUT,
  ROLES_RBAC,
  canAccess,
  compacter,
  cumuler,
  nettoyerDroits,
  profilsDe,
} from "./rbac";

const defauts = (roles: string[]) => ({ estAdmin: false, roles, droits: null });

describe("rbac", () => {
  it("les rôles RBAC sont exactement les rôles métier de la procédure", () => {
    expect([...ROLES_RBAC]).toEqual([...ROLES]);
  });

  it("un compte sans rôle métier a le profil « aucun »", () => {
    expect(profilsDe([])).toEqual(["aucun"]);
    expect(profilsDe(undefined)).toEqual(["aucun"]);
    expect(profilsDe(["atelier", "inconnu"])).toEqual(["atelier"]);
  });

  it("l'administrateur a accès à tout", () => {
    const admin = { estAdmin: true, roles: [], droits: {} };
    expect(canAccess(admin, "/app/roles")).toBe(true);
    expect(canAccess(admin, "/api/utilisateurs/3", "DELETE")).toBe(true);
  });

  it("le module Utilisateurs est réservé à l'administrateur, même pour le gérant", () => {
    expect(canAccess(defauts(["gerant"]), "/app/utilisateurs")).toBe(false);
    expect(canAccess(defauts(["gerant"]), "/app/roles")).toBe(false);
    expect(canAccess(defauts(["gerant"]), "/api/roles", "PUT")).toBe(false);
  });

  it("le gérant a accès à tous les autres modules", () => {
    for (const p of ["/app", "/app/finances", "/app/analyse", "/app/import", "/app/parametres"]) {
      expect(canAccess(defauts(["gerant"]), p)).toBe(true);
    }
    expect(canAccess(defauts(["gerant"]), "/api/commandes/4", "DELETE")).toBe(true);
  });

  it("l'atelier voit les commandes mais pas les finances ni l'analyse", () => {
    const atelier = defauts(["atelier"]);
    expect(canAccess(atelier, "/app/commandes/12")).toBe(true);
    expect(canAccess(atelier, "/app/finances")).toBe(false);
    expect(canAccess(atelier, "/app/analyse")).toBe(false);
    expect(canAccess(atelier, "/api/finances/creances")).toBe(false);
    // Modifier une commande : non ; faire avancer la procédure : oui
    expect(canAccess(atelier, "/api/commandes/12", "PUT")).toBe(false);
    expect(canAccess(atelier, "/api/commandes/12/actions", "POST")).toBe(true);
    expect(canAccess(atelier, "/api/commandes/12/fichiers", "POST")).toBe(true);
  });

  it("les lectures API partagées restent ouvertes (listes déroulantes, fiches liées)", () => {
    const atelier = defauts(["atelier"]);
    expect(canAccess(atelier, "/api/clients")).toBe(true);
    expect(canAccess(atelier, "/api/parametres")).toBe(true);
    expect(canAccess(atelier, "/api/clients", "POST")).toBe(false);
    expect(canAccess(atelier, "/api/parametres", "PUT")).toBe(false);
  });

  it("plusieurs rôles métier cumulent leurs droits", () => {
    const atelierFinance = defauts(["atelier", "finance"]);
    expect(canAccess(atelierFinance, "/app/finances")).toBe(true);
    expect(canAccess(atelierFinance, "/app/traces")).toBe(true);
  });

  it("sans rôle métier : tableau de bord et processus seulement", () => {
    const aucun = defauts([]);
    expect(canAccess(aucun, "/app")).toBe(true);
    expect(canAccess(aucun, "/app/processus")).toBe(true);
    expect(canAccess(aucun, "/app/commandes")).toBe(false);
  });

  it("les droits de la session (matrice modifiée) priment sur les valeurs par défaut", () => {
    const matrice = JSON.parse(JSON.stringify(DROITS_PAR_DEFAUT));
    matrice.atelier.finances = { lecture: true, ecriture: false, suppression: false };
    const droits = cumuler(matrice, ["atelier"]);
    expect(canAccess({ estAdmin: false, roles: ["atelier"], droits }, "/app/finances")).toBe(true);
  });

  it("modifier ou supprimer implique voir ; actions hors module ignorées", () => {
    expect(nettoyerDroits("commandes", { suppression: true })).toEqual({ lecture: true, ecriture: false, suppression: true });
    expect(nettoyerDroits("finances", { ecriture: true })).toEqual({ lecture: false, ecriture: false, suppression: false });
    expect(compacter(DROITS_PAR_DEFAUT.aucun)).toEqual({ dashboard: "r", processus: "r" });
  });

  it("une page non rattachée (accès refusé) reste lisible", () => {
    expect(canAccess(defauts([]), "/app/acces-refuse")).toBe(true);
  });
});
