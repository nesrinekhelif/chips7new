// Scénario 5 — Refus du client : commande annulée « non confirmée », devis refusé, rien de dû.

import { beforeAll, describe, expect, it } from "vitest";
import { STATUTS_DUS } from "@/lib/workflow";
import {
  agir,
  avancer,
  code,
  codeCommande,
  commandeAuJalon,
  creances,
  creerClient,
  creerCommande,
  encours,
  etat,
  financesClient,
  lireCommande,
  lireDevis,
  lireDocuments,
  lireFinance,
  listeCommandes,
  ok,
  payer,
  refus,
  reinitialiserBase,
  saisieCommande,
  saisirDevis,
  tableauFinance,
  LIGNES_TYPE,
} from "./outils";

describe("Scénario 5 — refus du client", () => {
  let clientId: number;
  let id: number;
  const CODE = codeCommande(1);
  const MONTANT = 50000; // sans facture : HT

  beforeAll(async () => {
    await reinitialiserBase();
    clientId = await creerClient("Boulangerie Essalam");
    id = (await commandeAuJalon(clientId, "devis_envoye", { avecFacture: false })).id;
  });

  it("devis envoyé : en attente de la réponse du client, rien n'est dû", async () => {
    const e = await etat(id);
    expect(e.statut).toBe("Devis envoyé");
    expect(e.etape).toBe(4);
    expect(e.ids).toEqual(expect.arrayContaining(["confirmer", "negocier", "refuser"]));
    expect((await lireDevis(id)).courant).toMatchObject({ numeroDevis: `D${CODE.slice(1)}`, statut: "Envoyé", montant: MONTANT, tauxTva: 0 });
    expect((await lireFinance(id)).statutFinancier).toBe("En attente de confirmation");
    expect((await financesClient(clientId)).solde.totalFacture).toBe(0);
  });

  it("refus : commande annulée « non confirmée », devis refusé", async () => {
    // Refus de rôle (la réponse du client est saisie par l'administration) et de saisie (motif)
    refus(await agir(id, "gerant", "refuser", { motif: "Trop cher" }), 403, "réservée à : administration");
    refus(await agir(id, "technique", "refuser", { motif: "Trop cher" }), 403);
    refus(await agir(id, "administration", "refuser"), 400, "Champ obligatoire : Motif");

    const r = ok(await agir(id, "administration", "refuser", { motif: "Prix trop élevé pour le client" }));
    expect(r.ancienStatut).toBe("Devis envoyé");
    expect(r.nouveauStatut).toBe("Annulée");

    const e = await etat(id);
    expect(e.statut).toBe("Annulée");
    expect(e.etape).toBe(0);
    const c = await lireCommande(id);
    expect(c.motif_annulation).toBe("Non confirmée — Prix trop élevé pour le client");
    expect(c.date_annulation).toBeTruthy();
    expect(c.date_confirmation).toBeNull();
    expect(c.historique[0]).toMatchObject({ action: "refuser", nouveau_statut: "Annulée" });
    expect(c.historique[0].commentaire).toContain("Annulée — non confirmée");

    const devis = await lireDevis(id);
    expect(devis.courant).toMatchObject({ statut: "Refusé", modifiable: false });
    expect(devis.courant.dateRefus).toBeTruthy();
    expect(devis.echeances).toMatchObject({ envoiEnRetard: false, expire: false });
  });

  it("rien de dû : ni créance, ni solde client, ni tableau de bord financier", async () => {
    expect(STATUTS_DUS).not.toContain("Annulée");
    expect((await lireFinance(id)).statutFinancier).toBe("Annulée");

    const client = await financesClient(clientId);
    expect(client.solde).toMatchObject({ totalFacture: 0, totalVerse: 0, balance: 0, nonAffecte: 0 });
    expect(client.commandesOuvertes).toEqual([]);
    expect(await creances()).toEqual([]);
    expect(await encours()).toMatchObject({ creances: 0, credits: 0, tropPercu: 0 });
    expect((await tableauFinance()).lignes).toEqual([]); // commandes non annulées seulement

    const liste = ok(await listeCommandes());
    expect(liste).toHaveLength(1);
    expect(liste[0]).toMatchObject({ numero_commande: CODE, statut: "Annulée", statut_financier: "Annulée" });
    // Aucun document émis
    const docs = await lireDocuments(id);
    expect(docs.documents).toEqual([]);
    expect(docs.tentatives).toEqual([]);
  });

  it("commande annulée : la procédure ne reprend pas", async () => {
    const e = await etat(id);
    expect(e.ids).toEqual(["forcer"]); // seule la correction exceptionnelle du gérant reste proposée
    refus(await agir(id, "administration", "confirmer", { preuve: "Finalement d'accord" }), 400, "impossible depuis le statut");
    refus(await agir(id, "administration", "negocier", { motif: "Remise" }), 400, "impossible depuis le statut");
    refus(await agir(id, "gerant", "annuler", { motif: "Déjà annulée" }), 400, "impossible depuis le statut");
    refus(await agir(id, "finance", "cloturer"), 400, "impossible depuis le statut");
    refus(await saisirDevis(id, "administration", { lignes: LIGNES_TYPE }), 409, "Devis non modifiable");
    // La correction exceptionnelle est réservée au gérant
    refus(await agir(id, "administration", "forcer", { statut: "Reçue", motif: "Erreur" }), 403, "réservée à : gerant");
  });

  it("contraste : une commande confirmée du même client est due", async () => {
    const confirmee = await commandeAuJalon(clientId, "confirmee", { avecFacture: false });
    expect(confirmee.numero).toBe(codeCommande(2));
    expect((await lireFinance(confirmee.id)).statutFinancier).toBe("En attente de règlement");

    const lignes = await creances();
    expect(lignes).toHaveLength(1);
    expect(lignes[0]).toMatchObject({ id: clientId, facture: MONTANT, balance: MONTANT, nbOuvertes: 1 });
    const client = await financesClient(clientId);
    expect(client.solde.balance).toBe(MONTANT);
    expect(client.commandesOuvertes.map((o: { numeroCommande: string }) => o.numeroCommande)).toEqual([codeCommande(2)]);
    const tableau = await tableauFinance();
    expect(tableau.lignes.map((l: { numeroCommande: string }) => l.numeroCommande)).toEqual([codeCommande(2)]);
  });

  it("refus d'une commande qui avait reçu un versement : il redevient un crédit utilisable", async () => {
    // Versement de 5 000 DA à la réception, puis refus du devis
    const creation = ok(
      await creerCommande(
        "administration",
        saisieCommande(clientId, { avecFacture: false, versement: true, verse: 5000, modeVersement: "Espèces" })
      ),
      201
    );
    expect(creation.numeroRecu).toBe(`REC ${code(1)}`);
    await avancer(creation.id, "devis_envoye");
    expect((await lireFinance(creation.id)).statutFinancier).toBe("Acompte encaissé");
    ok(await agir(creation.id, "administration", "refuser", { motif: "Projet abandonné" }));

    const f = await lireFinance(creation.id);
    expect(f.statutFinancier).toBe("Annulée");
    expect(f.verse).toBe(0); // détaché de la commande annulée
    let client = await financesClient(clientId);
    expect(client.solde).toMatchObject({ totalFacture: MONTANT, totalVerse: 5000, balance: MONTANT - 5000, nonAffecte: 5000 });

    // Le crédit règle en priorité la commande confirmée du client (la deuxième)
    const due = client.commandesOuvertes[0].id as number;
    const solde = ok(await payer(due, "finance", { action: "solder", mode: "Espèces" }));
    expect(solde).toMatchObject({ creditUtilise: 5000, verseAjoute: MONTANT - 5000 });
    client = await financesClient(clientId);
    expect(client.solde).toMatchObject({ totalFacture: MONTANT, totalVerse: MONTANT, balance: 0, nonAffecte: 0 });
  });
});
