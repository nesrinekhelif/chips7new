// Scénario 10 — Onglets Commercial et Finance du Pipeline : chaque glisser déclenche l'action réelle de la
// procédure (actionDuDeplacement) et la commande apparaît dans la bonne colonne de l'API de l'onglet.

import { beforeAll, describe, expect, it } from "vitest";
import * as routeCommercial from "@/app/api/pipeline/commercial/route";
import * as routeFinancePipeline from "@/app/api/pipeline/finance/route";
import * as commercial from "@/lib/commercial";
import * as encaissement from "@/lib/encaissement";
import {
  type Acteur,
  agir,
  appeler,
  avancer,
  commandeAuJalon,
  creerClient,
  creerCommande,
  deposerFichier,
  lireFinance,
  ok,
  refus,
  reinitialiserBase,
  saisieCommande,
  saisirDevis,
  verser,
  LIGNES_TYPE,
} from "./outils";

interface Carte {
  id: number;
  colonne: string;
  montant?: number | null;
  prix?: number | null;
  reste?: number | null;
  facture?: string | null;
}

const lire = async (route: typeof routeCommercial, acteur: Acteur): Promise<Carte[]> => ok(await appeler(route.GET, acteur));
const colonneCommercial = async (id: number, acteur: Acteur = "administration") =>
  (await lire(routeCommercial, acteur)).find((c) => c.id === id)?.colonne ?? null;
const colonneFinance = async (id: number) =>
  (await lire(routeFinancePipeline, "finance")).find((c) => c.id === id)?.colonne ?? null;

/** Glisser de `de` vers `vers` dans l'onglet Commercial : l'action renvoyée par le tableau, jouée par `acteur`. */
async function glisserCommercial(id: number, de: commercial.Colonne, vers: commercial.Colonne, acteur: Acteur, saisie = {}) {
  const action = commercial.actionDuDeplacement(de, vers);
  expect(action, `${de} → ${vers}`).not.toBeNull();
  ok(await agir(id, acteur, action!, saisie));
  expect(await colonneCommercial(id)).toBe(vers);
}

describe("Scénario 10 — onglets Commercial et Finance", () => {
  let clientId: number;

  beforeAll(async () => {
    await reinitialiserBase();
    clientId = await creerClient("Cartonnerie du Pipeline");
  });

  it("Commercial : de la demande reçue à la confirmation, en passant par une négociation", async () => {
    const id = ok(await creerCommande("administration", saisieCommande(clientId)), 201).id;
    expect(await colonneCommercial(id)).toBe("chiffrer");

    // Bouton « Accusé envoyé », puis « Préparer le devis » (fiche commande) : la carte reste à chiffrer
    ok(await agir(id, "administration", "accuser_reception", { canal: "Email" }));
    ok(await saisirDevis(id, "administration", { lignes: LIGNES_TYPE, delaiProductionJ: 4 }));
    expect(await colonneCommercial(id)).toBe("chiffrer");

    await glisserCommercial(id, "chiffrer", "validation", "administration");
    // Ajustement demandé par le gérant : retour à chiffrer, puis nouvelle soumission
    await glisserCommercial(id, "validation", "chiffrer", "gerant", { motif: "Revoir la mousse" });
    await glisserCommercial(id, "chiffrer", "validation", "administration");
    await glisserCommercial(id, "validation", "envoi", "gerant");
    await glisserCommercial(id, "envoi", "envoye", "administration", { canal: "Email" });
    // Le client négocie : retour à chiffrer avec un nouveau brouillon, puis tout le circuit à nouveau
    await glisserCommercial(id, "envoye", "chiffrer", "administration", { motif: "Remise demandée" });
    ok(await saisirDevis(id, "administration", { lignes: LIGNES_TYPE, delaiProductionJ: 4 }));
    await glisserCommercial(id, "chiffrer", "validation", "administration");
    await glisserCommercial(id, "validation", "envoi", "gerant");
    await glisserCommercial(id, "envoi", "envoye", "administration", { canal: "Email" });
    await glisserCommercial(id, "envoye", "confirmee", "administration", { preuve: "Bon pour accord par email" });

    // Montant du devis : visible avec le droit devis, masqué sinon
    const carte = (await lire(routeCommercial, "administration")).find((c) => c.id === id)!;
    expect(carte.montant).toBeGreaterThan(0);
    expect((await lire(routeCommercial, "atelier")).find((c) => c.id === id)!.montant).toBeNull();

    // Une fois en production, la commande quitte l'onglet
    await avancer(id, "en_production", { depuis: "confirmee" });
    expect(await colonneCommercial(id)).toBeNull();
  });

  it("Commercial : glisser hors procédure refusé ; refus du client = la carte disparaît", async () => {
    expect(commercial.actionDuDeplacement("chiffrer", "confirmee")).toBeNull();
    const { id } = await commandeAuJalon(clientId, "devis_envoye");
    expect(await colonneCommercial(id)).toBe("envoye");
    ok(await agir(id, "administration", "refuser", { motif: "Trop cher" }));
    expect(await colonneCommercial(id)).toBeNull();
  });

  it("Finance : à encaisser dès le BL, puis facture, clôture et clôturées", async () => {
    const { id } = await commandeAuJalon(clientId, "bl_emis");
    expect(await colonneFinance(id)).toBe("encaisser");

    await avancer(id, "livree", { depuis: "bl_emis" });
    expect(await colonneFinance(id)).toBe("encaisser");
    // Le versement ne se fait pas par glisser (bouton « Encaisser » → fiche commande)
    expect(encaissement.actionDuDeplacement("encaisser", "facturer")).toBeNull();

    const { reste } = await lireFinance(id);
    let carte = (await lire(routeFinancePipeline, "finance")).find((c) => c.id === id)!;
    expect(carte.reste).toBe(reste);
    ok(await verser(clientId, "finance", { montant: reste, mode: "Chèque", reference: "CHQ 1", affectations: [{ commandeId: id, montant: reste }] }), 201);
    expect(await colonneFinance(id)).toBe("facturer");

    for (const [de, vers] of [["facturer", "cloturer"], ["cloturer", "cloturees"]] as const) {
      const action = encaissement.actionDuDeplacement(de, vers);
      ok(await agir(id, "finance", action!));
      expect(await colonneFinance(id)).toBe(vers);
    }
    carte = (await lire(routeFinancePipeline, "finance")).find((c) => c.id === id)!;
    expect(carte.facture).toMatch(/^FAC /);
    expect(carte.reste).toBe(0);
  });

  it("Finance : sans facture, soldée et livrée → directement à clôturer ; montants masqués sans droit", async () => {
    const { id } = await commandeAuJalon(clientId, "bl_emis", { avecFacture: false });
    const { reste } = await lireFinance(id);
    ok(await verser(clientId, "finance", { montant: reste, mode: "Espèces", affectations: [{ commandeId: id, montant: reste }] }), 201);
    // Soldée mais pas encore remise : rien à faire côté finance
    expect(await colonneFinance(id)).toBeNull();
    await deposerFichier(id, "BL_SIGNE");
    ok(await agir(id, "administration", "remettre_client", { recuPar: "M. Client", identiteVerifiee: true }));
    expect(await colonneFinance(id)).toBe("cloturer");
    expect((await lire(routeFinancePipeline, "atelier")).find((c) => c.id === id)).toMatchObject({ prix: null, reste: null });
    refus(await agir(id, "administration", encaissement.actionDuDeplacement("cloturer", "cloturees")!), 403);
  });
});
