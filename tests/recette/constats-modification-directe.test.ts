// Constats hors scénarios — modification directe de la fiche (PUT /api/commandes/[id]) après confirmation.
//
// DÉFAUTS NON CORRIGÉS (rapport de recette, lot 8-B). Chaque test décrit le comportement attendu et est marqué
// `it.fails` : il passe tant que le défaut existe ; une fois le défaut corrigé, remplacer `it.fails` par `it`.
// (Même route : le type d'entrée cas A / cas B reste lui aussi modifiable après confirmation, par n'importe quel
// utilisateur connecté, ce qui change les conditions de la procédure — cf. le constat sur les rôles, scénario 1.)

import { beforeAll, describe, expect, it } from "vitest";
import {
  commandeAuJalon,
  creerClient,
  etat,
  financesClient,
  lireCommande,
  modifierCommande,
  ok,
  reinitialiserBase,
  verser,
} from "./outils";

describe("Constats — modification directe d'une commande confirmée", () => {
  let clientA: number;
  let clientB: number;

  beforeAll(async () => {
    await reinitialiserBase();
    clientA = await creerClient("Client A");
    clientB = await creerClient("Client B");
  });

  // Constaté : « avec facture » se décoche sur une commande dont le devis accepté porte la TVA (200). Le montant dû
  // reste le TTC, l'action « Émettre la facture » disparaît, « Facture émise » n'est plus une condition de clôture :
  // la commande se clôture TVA comprise sans aucune facture.
  // Attendu : comme pour le prix (409 « Le montant vient du devis »), le régime de facturation ne change plus
  // une fois le devis soumis / accepté (ou alors par un avenant qui recalcule les montants).
  describe("« avec facture » modifié après acceptation du devis", () => {
    let id: number;
    let statut: number;

    it("préparation : commande avec facture livrée (59 500 TTC), « avec facture » décoché", async () => {
      id = (await commandeAuJalon(clientA, "livree")).id;
      expect((await etat(id)).conditions("cloturer")).toContain("Facture émise");
      statut = (await modifierCommande(id, "administration", { avecFacture: false })).status;
      expect((await lireCommande(id)).prix_chip7).toBe(59500); // le montant dû reste TTC dans tous les cas
    });

    it.fails("la modification est refusée : la facture reste exigée à la clôture", async () => {
      expect(statut).toBe(409);
      expect((await lireCommande(id)).avec_facture).toBe(true);
      expect((await etat(id)).conditions("cloturer")).toContain("Facture émise");
    });
  });

  // Constaté : le client d'une commande se change alors qu'un versement de l'ancien client lui est affecté (200) :
  // le versement reste au nom de l'ancien client (créditeur de 20 000 DA, sans crédit disponible), le nouveau client
  // doit la totalité alors que la commande affiche 20 000 DA versés.
  // Attendu : les versements suivent la commande ou le changement est refusé — `changerClient` (lib/finances)
  // fait exactement cela mais n'est appelé par aucune route.
  describe("client modifié alors que la commande a un versement", () => {
    let id: number;
    let statut: number;

    it("préparation : commande du client A (50 000) avec 20 000 versés, client remplacé par B", async () => {
      id = (await commandeAuJalon(clientA, "confirmee", { avecFacture: false })).id;
      ok(await verser(clientA, "finance", { montant: 20000, mode: "Espèces", affectations: [{ commandeId: id, montant: 20000 }] }), 201);
      statut = (await modifierCommande(id, "administration", { clientId: clientB })).status;
      expect((await lireCommande(id)).verse).toBe(20000);
    });

    it.fails("les versements suivent la commande, ou le changement est refusé", async () => {
      if (statut === 200) {
        expect((await financesClient(clientB)).solde).toMatchObject({ totalVerse: 20000, balance: 30000 });
      } else {
        expect([400, 409]).toContain(statut);
        expect((await lireCommande(id)).client_id).toBe(clientA);
      }
    });
  });
});
