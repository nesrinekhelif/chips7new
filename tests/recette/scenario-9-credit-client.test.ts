// Scénario 9 — Crédit client : plafond de créance (HT), délai de paiement par client, dérogation du gérant,
// avenant, client obligatoire. Les barrières jouent à la confirmation du devis (action `confirmer`) et à la
// validation d'un avenant qui augmente le montant (`valider_avenant`).

import { beforeAll, describe, expect, it } from "vitest";
import {
  agir,
  commandeAuJalon,
  creditClient,
  creerClient,
  creerCommande,
  etat,
  lireCommande,
  modifierClient,
  modifierCommande,
  ok,
  posterClient,
  refus,
  reinitialiserBase,
  saisieCommande,
  saisirDevis,
  verser,
} from "./outils";

const ilYa = (jours: number) => new Date(Date.now() - jours * 86_400_000).toISOString().slice(0, 10);
const MONTANT = 50000; // LIGNES_TYPE, sans TVA
const TTC = 59500; // avec facture (TVA 19 %)

/** Devis envoyé au client (sans facture par défaut), prêt à être confirmé. */
const devisEnvoye = (clientId: number, saisie: Record<string, unknown> = {}) =>
  commandeAuJalon(clientId, "devis_envoye", { avecFacture: false, ...saisie });

const confirmer = (id: number, acteur: "administration" | "gerant" = "administration", saisie = {}) =>
  agir(id, acteur, "confirmer", saisie);

describe("Scénario 9 — crédit client", () => {
  beforeAll(async () => {
    await reinitialiserBase();
  });

  describe("réglage du plafond et du délai", () => {
    it("réservé au gérant ou à l'administrateur ; vide = pas de limite", async () => {
      refus(await posterClient("administration", "Client A", { plafondCreance: 1000 }), 403, "réservés au gérant");
      refus(await posterClient("finance", "Client B", { delaiPaiementJours: 30 }), 403, "réservés au gérant");

      const libre = await creerClient("Sans limite");
      expect(await creditClient(libre)).toEqual({ plafond: null, encoursHt: 0, delaiJours: null, plusAncienneJours: null });

      // Valeur inchangée tolérée (le formulaire renvoie tous les champs), modification refusée
      ok(await modifierClient(libre, "administration", { nom: "Sans limite SARL", plafondCreance: "", delaiPaiementJours: null }));
      refus(await modifierClient(libre, "administration", { plafondCreance: 500 }), 403, "réservés au gérant");
      refus(await modifierClient(libre, "finance", { delaiPaiementJours: 15 }), 403, "réservés au gérant");
      ok(await modifierClient(libre, "gerant", { plafondCreance: "250000", delaiPaiementJours: "45" }));
      expect(await creditClient(libre)).toMatchObject({ plafond: 250000, delaiJours: 45 });

      refus(await modifierClient(libre, "gerant", { plafondCreance: -1 }), 400, "montant négatif refusé");
      refus(await modifierClient(libre, "gerant", { delaiPaiementJours: 1.5 }), 400, "nombre entier attendu");
      refus(await modifierClient(libre, "gerant", { delaiPaiementJours: 5000 }), 400, "3650 jours maximum");
      // Vider le champ retire la limite
      ok(await modifierClient(libre, "gerant", { plafondCreance: "", delaiPaiementJours: "" }));
      expect(await creditClient(libre)).toMatchObject({ plafond: null, delaiJours: null });
    });
  });

  describe("plafond de créance (100 000 DA HT)", () => {
    let clientId: number;
    const o: Record<string, { id: number }> = {};

    beforeAll(async () => {
      clientId = await creerClient("Cartonnerie Plafonnée", { plafondCreance: 100000 }, "gerant");
    });

    it("les confirmations passent jusqu'au plafond, atteint exactement", async () => {
      o.un = await devisEnvoye(clientId);
      expect((await etat(o.un.id)).credit("confirmer")).toMatchObject({ bloque: false, encoursHt: 0, ajoutHt: MONTANT });
      ok(await confirmer(o.un.id));

      o.deux = await devisEnvoye(clientId);
      expect((await etat(o.deux.id)).credit("confirmer")).toMatchObject({ bloque: false, encoursHt: MONTANT });
      ok(await confirmer(o.deux.id));
      expect((await creditClient(clientId)).encoursHt).toBe(2 * MONTANT);
    });

    it("plafond dépassé : confirmation refusée, la commande reste au stade du devis", async () => {
      o.trois = await devisEnvoye(clientId);
      const credit = (await etat(o.trois.id, "administration")).credit("confirmer");
      expect(credit).toMatchObject({ bloque: true, peutDeroger: false, encoursHt: 2 * MONTANT, ajoutHt: MONTANT });
      expect(credit?.raisons[0]).toContain("Plafond de créance dépassé");

      const r = refus(await confirmer(o.trois.id), 409, "Plafond de créance dépassé");
      expect(r).toMatchObject({ creditBloque: true, peutDeroger: false });
      expect(r.error).toContain("Dérogation réservée au gérant ou à l'administrateur");
      // Cocher la dérogation ne suffit pas à l'administration
      refus(await confirmer(o.trois.id, "administration", { derogation: true, motifDerogation: "Urgent" }), 409, "Dérogation réservée");
      expect((await lireCommande(o.trois.id)).statut).toBe("Devis envoyé");
    });

    it("dérogation du gérant : motif obligatoire, tracée dans l'historique", async () => {
      refus(await confirmer(o.trois.id, "gerant"), 409, "Cochez la dérogation");
      refus(await confirmer(o.trois.id, "gerant", { derogation: true }), 409, "indiquez un motif");
      refus(await confirmer(o.trois.id, "gerant", { derogation: true, motifDerogation: "   " }), 409, "indiquez un motif");
      expect((await etat(o.trois.id, "gerant")).credit("confirmer")).toMatchObject({ bloque: true, peutDeroger: true });

      ok(await confirmer(o.trois.id, "gerant", { derogation: true, motifDerogation: "Client historique, règlement promis vendredi" }));
      const c = await lireCommande(o.trois.id);
      expect(c.statut).toBe("Confirmée");
      expect(c.historique[0].action).toBe("confirmer");
      expect(c.historique[0].commentaire).toContain("Dérogation crédit client par Gérant Recette");
      expect(c.historique[0].commentaire).toContain("Client historique, règlement promis vendredi");
      expect(c.historique[0].commentaire).toContain("Plafond de créance dépassé");
      expect((await creditClient(clientId)).encoursHt).toBe(3 * MONTANT);
    });

    it("sans dépassement, la dérogation cochée n'est pas tracée", async () => {
      const libre = await creerClient("Autre client", { plafondCreance: 500000 }, "gerant");
      const { id } = await devisEnvoye(libre);
      ok(await confirmer(id, "gerant", { derogation: true, motifDerogation: "Inutile" }));
      expect((await lireCommande(id)).historique[0].commentaire).not.toContain("Dérogation");
    });

    it("les versements libèrent le plafond", async () => {
      o.quatre = await devisEnvoye(clientId);
      refus(await confirmer(o.quatre.id), 409, "Plafond de créance dépassé");

      ok(await verser(clientId, "finance", { montant: MONTANT, mode: "Espèces", affectations: [{ commandeId: o.un.id, montant: MONTANT }] }), 201);
      expect((await creditClient(clientId)).encoursHt).toBe(2 * MONTANT);
      ok(await verser(clientId, "finance", { montant: MONTANT, mode: "Espèces", affectations: [{ commandeId: o.deux.id, montant: MONTANT }] }), 201);
      expect((await creditClient(clientId)).encoursHt).toBe(MONTANT);

      ok(await confirmer(o.quatre.id));
      expect((await creditClient(clientId)).encoursHt).toBe(2 * MONTANT);
    });

    it("une commande annulée ne compte plus", async () => {
      ok(await agir(o.quatre.id, "gerant", "annuler", { motif: "Le client renonce" }));
      expect((await creditClient(clientId)).encoursHt).toBe(MONTANT);
    });
  });

  describe("le plafond se compte en HT", () => {
    it("une commande avec facture pèse son montant HT, pas son TTC", async () => {
      const clientId = await creerClient("Imprimerie Hors Taxe", { plafondCreance: 100000 }, "gerant");
      const b1 = await devisEnvoye(clientId, { avecFacture: true });
      const b2 = await devisEnvoye(clientId, { avecFacture: true });
      const b3 = await devisEnvoye(clientId, { avecFacture: true });

      ok(await confirmer(b1.id));
      expect((await lireCommande(b1.id)).prix_chip7).toBe(TTC);
      expect((await creditClient(clientId)).encoursHt).toBe(MONTANT);

      // 2 × 59 500 TTC = 119 000 > 100 000, mais 2 × 50 000 HT = 100 000 : passe
      ok(await confirmer(b2.id));
      expect((await creditClient(clientId)).encoursHt).toBe(2 * MONTANT);
      refus(await confirmer(b3.id), 409, "Plafond de créance dépassé");

      // Versement partiel (la moitié du TTC) : le reste est converti en HT
      ok(await verser(clientId, "finance", { montant: TTC / 2, mode: "Chèque", affectations: [{ commandeId: b1.id, montant: TTC / 2 }] }), 201);
      expect((await creditClient(clientId)).encoursHt).toBe(MONTANT / 2 + MONTANT);
    });
  });

  describe("délai de paiement propre à chaque client", () => {
    it("30 jours bloque une commande impayée de 40 jours ; 90 jours la tolère", async () => {
      const c30 = await creerClient("Client 30 jours", { delaiPaiementJours: 30 }, "gerant");
      const c90 = await creerClient("Client 90 jours", { delaiPaiementJours: 90 }, "gerant");

      const anciennes: Record<string, { id: number }> = {};
      for (const [nom, id] of [["c30", c30], ["c90", c90]] as const) {
        anciennes[nom] = await devisEnvoye(id, { dateCommande: ilYa(40) });
        // Rien d'impayé avant elle : elle passe
        ok(await confirmer(anciennes[nom].id));
      }
      expect(await creditClient(c30)).toMatchObject({ delaiJours: 30, plusAncienneJours: 40 });
      expect(await creditClient(c90)).toMatchObject({ delaiJours: 90, plusAncienneJours: 40 });

      const n30 = await devisEnvoye(c30);
      const n90 = await devisEnvoye(c90);
      const credit = (await etat(n30.id, "administration")).credit("confirmer");
      expect(credit?.bloque).toBe(true);
      expect(credit?.raisons[0]).toContain("Délai de paiement dépassé");
      const r = refus(await confirmer(n30.id), 409, "Délai de paiement dépassé");
      expect(r.error).toContain("40 j");
      expect(r.error).toContain("30 j");
      ok(await confirmer(n90.id));

      // Le règlement de la commande en retard débloque le client
      ok(await verser(c30, "finance", { montant: MONTANT, mode: "Espèces", affectations: [{ commandeId: anciennes.c30.id, montant: MONTANT }] }), 201);
      expect((await creditClient(c30)).plusAncienneJours).toBeNull();
      ok(await confirmer(n30.id));
    });

    it("le délai se cumule avec le plafond et la dérogation lève les deux", async () => {
      const clientId = await creerClient("Client double barrière", { plafondCreance: 60000, delaiPaiementJours: 15 }, "gerant");
      const ancienne = await devisEnvoye(clientId, { dateCommande: ilYa(20) });
      ok(await confirmer(ancienne.id));

      const suivante = await devisEnvoye(clientId);
      const r = refus(await confirmer(suivante.id), 409);
      expect(r.raisons).toHaveLength(2);
      ok(await confirmer(suivante.id, "gerant", { derogation: true, motifDerogation: "Accord de la direction" }));
      const commentaire = (await lireCommande(suivante.id)).historique[0].commentaire as string;
      expect(commentaire).toContain("Plafond de créance dépassé");
      expect(commentaire).toContain("Délai de paiement dépassé");
    });
  });

  describe("plafond à 0 : paiement d'avance", () => {
    it("bloque tout encours ; un versement qui couvre la commande la laisse passer", async () => {
      const clientId = await creerClient("Client comptant", { plafondCreance: 0 }, "gerant");
      const d1 = await devisEnvoye(clientId);
      refus(await confirmer(d1.id), 409, "Plafond de créance dépassé");

      ok(await verser(clientId, "finance", { montant: MONTANT, mode: "Espèces" }), 201);
      expect((await creditClient(clientId)).encoursHt).toBe(-MONTANT);
      ok(await confirmer(d1.id));
      expect((await creditClient(clientId)).encoursHt).toBe(0);

      const d2 = await devisEnvoye(clientId);
      refus(await confirmer(d2.id), 409, "Plafond de créance dépassé");
    });

    it("un acompte saisi à la création de la commande compte comme crédit", async () => {
      const clientId = await creerClient("Client acompte", { plafondCreance: 0 }, "gerant");
      const { id } = await devisEnvoye(clientId, { versement: true, verse: MONTANT, modeVersement: "Espèces" });
      ok(await confirmer(id));
    });
  });

  describe("avenant", () => {
    it("seul l'écart en plus s'ajoute à l'encours ; la dérogation du gérant le valide", async () => {
      const clientId = await creerClient("Client avenant", { plafondCreance: 60000 }, "gerant");
      const { id } = await commandeAuJalon(clientId, "confirmee", { avecFacture: false });
      expect((await creditClient(clientId)).encoursHt).toBe(MONTANT);

      ok(await agir(id, "gerant", "etablir_avenant", { motif: "Dimensions modifiées" }));
      ok(await saisirDevis(id, "administration", { lignes: [{ designation: "Forme de découpe", typeCalcul: "surface", quantite: 1, prixUnitaire: 70000 }] }));

      const credit = (await etat(id)).credit("valider_avenant");
      expect(credit).toMatchObject({ bloque: true, peutDeroger: true, ajoutHt: 20000, encoursHt: MONTANT });
      const r = refus(await agir(id, "gerant", "valider_avenant", { communique: true }), 409, "Plafond de créance dépassé");
      expect(r.error).toContain("cet avenant");
      expect((await lireCommande(id)).prix_chip7).toBe(MONTANT);

      ok(await agir(id, "gerant", "valider_avenant", { communique: true, derogation: true, motifDerogation: "Extension acceptée par la direction" }));
      const c = await lireCommande(id);
      expect(c.prix_chip7).toBe(70000);
      expect(c.historique[0].commentaire).toContain("Extension acceptée par la direction");
    });

    it("un avenant à la baisse n'est jamais bloqué", async () => {
      const clientId = await creerClient("Client avenant baisse");
      const { id } = await commandeAuJalon(clientId, "confirmee", { avecFacture: false });
      // Plafond abaissé après coup : la commande le dépasse déjà, la baisse reste possible
      ok(await modifierClient(clientId, "gerant", { plafondCreance: 40000 }));
      ok(await agir(id, "gerant", "etablir_avenant", { motif: "Remise commerciale" }));
      ok(await saisirDevis(id, "administration", { lignes: [{ designation: "Forme de découpe", typeCalcul: "surface", quantite: 1, prixUnitaire: 45000 }] }));
      expect((await etat(id)).credit("valider_avenant")).toMatchObject({ ajoutHt: 0 });
      ok(await agir(id, "gerant", "valider_avenant", { communique: true }));
    });
  });

  describe("toute commande a un client", () => {
    let source: number;
    let cible: number;
    let engage: { id: number };

    beforeAll(async () => {
      source = await creerClient("Client source");
      cible = await creerClient("Client saturé", { plafondCreance: 40000 }, "gerant");
      engage = await commandeAuJalon(source, "confirmee", { avecFacture: false });
    });

    it("création sans client, ou avec un client inconnu : refusée", async () => {
      refus(await creerCommande("administration", { ...saisieCommande(source), clientId: null }), 400, "Champ obligatoire : Client");
      refus(await creerCommande("administration", { ...saisieCommande(source), clientId: undefined }), 400, "Champ obligatoire : Client");
      refus(await creerCommande("administration", saisieCommande(987654)), 400, "Client introuvable");
    });

    it("modification : le client ne peut pas être retiré", async () => {
      refus(await modifierCommande(engage.id, "administration", { clientId: null }), 400, "Client obligatoire");
      refus(await modifierCommande(engage.id, "administration", { clientId: "" }), 400, "Client obligatoire");
      refus(await modifierCommande(engage.id, "administration", { clientId: 987654 }), 400, "Client introuvable");
      expect((await lireCommande(engage.id)).client_id).toBe(source);
    });

    it("changer une commande due vers un client saturé : réservé au gérant ou à l'administrateur", async () => {
      refus(await modifierCommande(engage.id, "administration", { clientId: cible }), 409, "Crédit du nouveau client");
      expect((await lireCommande(engage.id)).client_id).toBe(source);
      ok(await modifierCommande(engage.id, "gerant", { clientId: cible }));
      expect((await lireCommande(engage.id)).client_id).toBe(cible);
    });
  });
});
