import { describe, expect, it } from "vitest";
import { actionsEtape, champsRequis, conditionsDecrites, responsabilites } from "./processus";
import { ACTIONS, ETAPES, ROLES, getAction } from "./workflow";

const action = (id: string) => {
  const a = getAction(id);
  if (!a) throw new Error(`action inconnue : ${id}`);
  return a;
};

describe("processus (page générée depuis lib/workflow)", () => {
  it("couvre toutes les actions : étapes 1 à 11 + actions transverses (0)", () => {
    const vues = [0, ...ETAPES.map((e) => e.num)].flatMap((n) => actionsEtape(n).map((a) => a.id));
    expect(vues.sort()).toEqual(ACTIONS.map((a) => a.id).sort());
  });

  it("décrit les conditions des deux branches (cas A et cas B)", () => {
    const c = conditionsDecrites(action("valider_trace"));
    expect(c).toContain("Tracé converti déposé (fichier « Tracé converti »)");
    expect(c).toContain("Tracé client déposé (fichier « Tracé fourni par le client »)");
    expect(conditionsDecrites(action("lancer_production"))).toContain("Tracé converti validé par le client (cas B)");
  });

  it("règle d'or de clôture : sans doublon, la facture n'est plus exigée", () => {
    const c = conditionsDecrites(action("cloturer"));
    expect(c).toEqual(
      expect.arrayContaining([
        "Bon de livraison signé",
        "Tracé archivé (tracé client ou converti déposé)",
        "Solde financier encaissé (reste à payer = 0)",
        "Rapprochement devis / facture / encaissé sans écart",
      ])
    );
    expect(c).not.toContain("Facture émise");
    expect(new Set(c).size).toBe(c.length);
  });

  it("condition présente seulement avec une facture active (annulation)", () => {
    expect(conditionsDecrites(action("annuler"))).toEqual(["Facture annulée au préalable"]);
    expect(conditionsDecrites(action("accuser_reception"))).toEqual([]);
  });

  it("champs obligatoires de la saisie", () => {
    expect(champsRequis(action("lancer_production"))).toEqual(["Type de lame", "Matière support"]);
    expect(champsRequis(action("cloturer"))).toEqual([]);
  });

  it("responsabilités de chaque rôle", () => {
    const r = responsabilites();
    expect(r.map((x) => x.role)).toEqual([...ROLES]);
    const atelier = r.find((x) => x.role === "atelier")!;
    expect(atelier.etapes).toEqual([6, 7]);
    expect(atelier.actions).toContain("Fin de production");
  });
});
