// Scénario 8 — Bon de livraison groupé : deux commandes d'un client sur un seul bon (BL 00001/26),
// refus (autre client, commande déjà sur un bon, rôle), facture qui cite le bon, livreur puis livraison,
// annulation d'un bon et réémission.

import { beforeAll, describe, expect, it } from "vitest";
import * as routeBons from "@/app/api/bons-livraison/route";
import * as routeLivrables from "@/app/api/bons-livraison/livrables/route";
import * as routeActionsBon from "@/app/api/bons-livraison/[id]/actions/route";
import { db } from "@/lib/db";
import { STATUTS } from "@/lib/workflow";
import {
  agir,
  appeler,
  commandeAuJalon,
  creerClient,
  etat,
  lireCommande,
  lireDocuments,
  ok,
  refus,
  reinitialiserBase,
  verser,
} from "./outils";

const annee = String(new Date().getFullYear() % 100);
const BL1 = `BL 00001/${annee}`;
const BL2 = `BL 00002/${annee}`;

const creerBon = (corps: Record<string, unknown>, acteur: "administration" | "atelier" = "administration") =>
  appeler(routeBons.POST, acteur, { corps });
const agirBon = (id: number, corps: Record<string, unknown>) =>
  appeler(routeActionsBon.POST, "administration", { params: { id }, corps });

describe("Scénario 8 — bon de livraison groupé", () => {
  let a: { id: number; numero: string };
  let b: { id: number; numero: string };
  let autre: { id: number; numero: string };
  let bonId: number;
  let client: number;

  beforeAll(async () => {
    await reinitialiserBase();
    client = await creerClient("Cartonnerie Atlas");
    const client2 = await creerClient("Imprimerie Tassili");
    a = await commandeAuJalon(client, "prete");
    b = await commandeAuJalon(client, "en_production");
    autre = await commandeAuJalon(client2, "prete");
  }, 60_000);

  it("commandes livrables : confirmées, pas encore parties, sans BL actif", async () => {
    const livrables = ok(await appeler(routeLivrables.GET, "administration"));
    expect(livrables.map((c: { id: number }) => c.id).sort()).toEqual([a.id, b.id, autre.id].sort());
  });

  it("refus : commandes de deux clients, mode livraison sans adresse, rôle sans droit", async () => {
    refus(await creerBon({ commandeIds: [a.id, autre.id], modeReception: "RETRAIT" }), 400, "un seul client");
    refus(await creerBon({ commandeIds: [a.id], modeReception: "LIVRAISON" }), 400, "adresse de livraison");
    refus(await creerBon({ commandeIds: [a.id], modeReception: "RETRAIT" }, "atelier"), 403);
  });

  it("deux commandes du client sur un bon : BL 00001/26, BL émis, un document BL par commande", async () => {
    const cree = ok(
      await creerBon({ commandeIds: [a.id, b.id], modeReception: "LIVRAISON", adresseLivraison: "Zone d'activité, Oran" }),
      201
    );
    expect(cree.numero).toBe(BL1);
    bonId = cree.id;

    for (const c of [a, b]) {
      const lue = await lireCommande(c.id);
      expect(lue.statut).toBe(STATUTS.BL_EMIS);
      expect(lue.mode_reception).toBe("LIVRAISON");
      const docs = await lireDocuments(c.id);
      expect(docs.actif("BL")).toMatchObject({ numero: BL1, version: 1 });
      expect(docs.actif("BL")?.donnees).toMatchObject({ codeCommande: c.numero, adresseLivraison: "Zone d'activité, Oran" });
    }
    const historique = await db.historiqueStatut.findFirst({ where: { commandeId: a.id, action: "bon_livraison" } });
    expect(historique?.commentaire).toContain(`${BL1} émis`);
    expect(historique?.commentaire).toContain(b.numero);
  });

  it("une commande déjà sur un bon actif n'est plus proposée ni acceptée", async () => {
    const livrables = ok(await appeler(routeLivrables.GET, "administration"));
    expect(livrables.map((c: { id: number }) => c.id)).toEqual([autre.id]);
    refus(await creerBon({ commandeIds: [a.id], modeReception: "RETRAIT" }), 409, a.numero);
  });

  it("la facture voit le BL actif et cite le numéro du bon", async () => {
    expect((await etat(a.id)).manquantes("emettre_facture")).not.toContain("Bon de livraison émis (BL actif)");
    // La facture s'émet une fois la commande soldée
    const reste = Number((await lireCommande(a.id)).reste_a_payer);
    ok(await verser(client, "finance", { montant: reste, mode: "Virement", affectations: [{ commandeId: a.id, montant: reste }] }), 201);
    ok(await agir(a.id, "finance", "emettre_facture"));
    const facture = await db.facture.findFirst({ where: { commandeId: a.id, annuleeLe: null } });
    expect(facture?.blNumero).toBe(BL1);
  });

  it("remis au livreur puis livré : toutes les commandes du bon avancent", async () => {
    refus(await agirBon(bonId, { action: "expedier" }), 400, "livreur");
    const expedie = ok(await agirBon(bonId, { action: "expedier", livreur: "Express Livraison", creneau: "Mardi matin" }));
    expect(expedie.etat).toBe("Chez le livreur");
    for (const c of [a, b]) {
      expect((await lireCommande(c.id)).statut).toBe(STATUTS.EXPEDIEE);
      expect((await lireDocuments(c.id)).tentatives[0]).toMatchObject({ livreurNom: "Express Livraison", resultat: null });
    }

    const livre = ok(await agirBon(bonId, { action: "livrer", recuPar: "M. Benali" }));
    expect(livre.etat).toBe("Livré");
    for (const c of [a, b]) {
      const lue = await lireCommande(c.id);
      expect(lue.statut).toBe(STATUTS.LIVREE);
      expect(lue.recu_par_nom).toBe("M. Benali");
      expect(lue.bl_signe_le).not.toBeNull();
      expect((await lireDocuments(c.id)).tentatives[0]).toMatchObject({ resultat: "LIVREE" });
    }
    refus(await agirBon(bonId, { action: "annuler", motif: "trop tard" }), 409, "impossible");
  });

  it("annulation d'un bon : BL annulés, commande à nouveau prête et livrable, réémission en version 2", async () => {
    const second = ok(await creerBon({ commandeIds: [autre.id], modeReception: "RETRAIT" }), 201);
    expect(second.numero).toBe(BL2);
    refus(await agirBon(second.id, { action: "annuler" }), 400, "motif");
    const annule = ok(await agirBon(second.id, { action: "annuler", motif: "Client injoignable" }));
    expect(annule.etat).toBe("Annulé");

    expect((await lireCommande(autre.id)).statut).toBe(STATUTS.PRETE_LIVRAISON);
    expect((await lireDocuments(autre.id)).actif("BL")).toBeNull();

    const troisieme = ok(await creerBon({ commandeIds: [autre.id], modeReception: "RETRAIT" }), 201);
    expect((await lireDocuments(autre.id)).actif("BL")).toMatchObject({ numero: troisieme.numero, version: 2 });
    ok(await agirBon(troisieme.id, { action: "livrer", recuPar: "Mme Saidi" }));
    expect((await lireCommande(autre.id)).statut).toBe(STATUTS.LIVREE);
  });

  it("liste des bons : récents d'abord, avec leurs commandes", async () => {
    const bons = ok(await appeler(routeBons.GET, "technique"));
    expect(bons.map((x: { numero: string }) => x.numero)).toEqual([`BL 00003/${annee}`, BL2, BL1]);
    expect(bons[2].lignes.map((l: { numeroCommande: string }) => l.numeroCommande)).toEqual([a.numero, b.numero]);
  });
});
