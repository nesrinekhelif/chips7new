// Scénario 6 — Anomalies en production (reprise, puis refabrication → OP v2) et annulation par le gérant
// avec un acompte déjà versé : l'acompte devient un crédit du client, la commande n'est plus due.

import { beforeAll, describe, expect, it } from "vitest";
import {
  agir,
  avancer,
  code,
  codeCommande,
  commandeAuJalon,
  creances,
  creerClient,
  encours,
  etat,
  financesClient,
  lireCommande,
  lireDocuments,
  lireFinance,
  ok,
  payer,
  refus,
  reinitialiserBase,
  tableauFinance,
  verser,
} from "./outils";

describe("Scénario 6 — annulation en production avec acompte", () => {
  let clientId: number;
  let id: number;
  const CODE = codeCommande(1);
  const MONTANT = 50000; // sans facture : HT
  const ACOMPTE = 20000;

  beforeAll(async () => {
    await reinitialiserBase();
    clientId = await creerClient("Conserverie du Cheliff");
    id = (await commandeAuJalon(clientId, "confirmee", { avecFacture: false })).id;
  });

  it("acompte versé après confirmation, lancement de la production (OP)", async () => {
    const v = ok(
      await verser(clientId, "administration", { montant: ACOMPTE, mode: "Espèces", affectations: [{ commandeId: id, montant: ACOMPTE }] }),
      201
    );
    expect(v.numeroRecu).toBe(`REC ${code(1)}`);
    const f = await lireFinance(id);
    expect(f.statutFinancier).toBe("Acompte encaissé");
    expect(f.reste).toBe(MONTANT - ACOMPTE);
    expect((await financesClient(clientId)).solde).toMatchObject({ totalFacture: MONTANT, totalVerse: ACOMPTE, balance: MONTANT - ACOMPTE });

    await avancer(id, "en_production", { depuis: "confirmee" });
    const e = await etat(id);
    expect(e.statut).toBe("En production");
    expect(e.etape).toBe(6);
    expect((await lireDocuments(id)).numeros("OP")).toEqual([`OP ${CODE}`]);
  });

  it("anomalie avec reprise : la fin de production déclarée est annulée, pas de nouvel OP", async () => {
    ok(await agir(id, "atelier", "fin_production", { controle: true, identification: true }));
    expect((await etat(id)).etape).toBe(7);

    const reprise = { description: "Lame mal sertie sur un angle", traitement: "Reprise" };
    refus(await agir(id, "administration", "signaler_anomalie", reprise), 403, "réservée à : atelier, technique");
    refus(await agir(id, "atelier", "signaler_anomalie", { traitement: "Reprise" }), 400, "Champ obligatoire : Description de l'anomalie");
    refus(await agir(id, "atelier", "signaler_anomalie", { ...reprise, traitement: "Rebut" }), 400, "Champ obligatoire : Traitement");
    refus(await agir(id, "atelier", "signaler_anomalie", { ...reprise, nouveauDelaiJ: -2 }), 400, "nombre de jours entier positif");
    const r = ok(await agir(id, "atelier", "signaler_anomalie", reprise));
    expect(r.documents).toEqual([]);
    expect(r.nouveauStatut).toBe("En production");

    const e = await etat(id);
    expect(e.etape).toBe(6); // retour en fabrication
    const c = await lireCommande(id);
    expect(c.nb_reprises).toBe(1);
    expect(c.date_fin_production).toBeNull();
    expect(c.controle_qualite_le).toBeNull();
    expect(c.delai_production_j).toBe(4); // délai inchangé
    expect((await lireDocuments(id)).numeros("OP")).toEqual([`OP ${CODE}`]);
    // La forme ne peut pas être réceptionnée tant que la fin de production n'est pas redéclarée
    refus(await agir(id, "administration", "receptionner", { verification: true, emplacement: "A1" }), 400, "Fin de production déclarée");
  });

  it("anomalie avec refabrication : l'ordre de production est réémis en version 2", async () => {
    const refab = ok(
      await agir(id, "technique", "signaler_anomalie", {
        description: "Bois fendu : forme à refaire",
        traitement: "Refabrication",
        nouveauDelaiJ: 7,
        clientInforme: true,
      })
    );
    expect(refab.documents).toEqual([`OP ${CODE} v2`]);

    const docs = await lireDocuments(id);
    expect(docs.numeros("OP")).toEqual([`OP ${CODE}`, `OP ${CODE} v2`]);
    const v1 = docs.documents.find((d) => d.type === "OP" && d.version === 1);
    expect(v1).toMatchObject({ actif: false, motifAnnulation: "Bois fendu : forme à refaire" });
    expect(docs.actif("OP")).toMatchObject({ numero: `OP ${CODE} v2`, version: 2 });
    expect(docs.actif("OP")?.donnees.delaiProductionJ).toBe(7);

    const c = await lireCommande(id);
    expect(c.nb_reprises).toBe(2);
    expect(c.delai_production_j).toBe(7);
    expect(c.client_informe_anomalie_le).toBeTruthy();
    expect(c.statut).toBe("En production");
    expect(c.historique[0].commentaire).toContain("Refabrication");
  });

  it("annulation par le gérant : la commande n'est plus due, l'acompte devient un crédit du client", async () => {
    refus(await agir(id, "atelier", "annuler", { motif: "Abandon" }), 403, "réservée à : gerant");
    refus(await agir(id, "administration", "annuler", { motif: "Abandon" }), 403);
    refus(await agir(id, "gerant", "annuler"), 400, "Champ obligatoire : Motif");
    const annulation = ok(await agir(id, "gerant", "annuler", { motif: "Client en cessation d'activité" }));
    expect(annulation.ancienStatut).toBe("En production");
    expect(annulation.nouveauStatut).toBe("Annulée");

    const e = await etat(id);
    expect(e.statut).toBe("Annulée");
    expect(e.etape).toBe(0);
    const c = await lireCommande(id);
    expect(c.motif_annulation).toBe("Client en cessation d'activité");
    expect(c.date_annulation).toBeTruthy();
    // L'acompte est détaché de la commande annulée (affectation retirée) ; le versement et son reçu sont conservés
    const f = await lireFinance(id);
    expect(f.statutFinancier).toBe("Annulée");
    expect(f.verse).toBe(0);
    expect(f.versements).toEqual([]);
    // Les OP émis restent consultables
    expect((await lireDocuments(id)).numeros("OP")).toEqual([`OP ${CODE}`, `OP ${CODE} v2`]);

    // Plus rien n'est dû ; le versement reste compté : le client est créditeur de l'acompte
    const client = await financesClient(clientId);
    expect(client.solde).toMatchObject({ totalFacture: 0, totalVerse: ACOMPTE, balance: -ACOMPTE, nonAffecte: ACOMPTE });
    expect(client.commandesOuvertes).toEqual([]);
    expect(client.versements).toHaveLength(1);
    expect(client.versements[0]).toMatchObject({ numeroRecu: `REC ${code(1)}`, montant: ACOMPTE, annule: false, affecte: 0 });
    const lignes = await creances();
    expect(lignes).toHaveLength(1);
    expect(lignes[0]).toMatchObject({ id: clientId, facture: 0, verse: ACOMPTE, balance: -ACOMPTE, nbOuvertes: 0 });
    expect(await encours()).toMatchObject({ creances: 0, credits: -ACOMPTE, tropPercu: 0 });
    expect((await tableauFinance()).lignes).toEqual([]);

    // Annulée : ni reprise de la production, ni clôture
    refus(await agir(id, "atelier", "fin_production", { controle: true, identification: true }), 400, "impossible depuis le statut");
    refus(await agir(id, "finance", "cloturer"), 400, "impossible depuis le statut");
  });

  it("le crédit du client est utilisé pour régler sa commande suivante", async () => {
    const suivante = await commandeAuJalon(clientId, "confirmee", { avecFacture: false });
    expect(suivante.numero).toBe(codeCommande(2));
    expect((await financesClient(clientId)).solde).toMatchObject({ totalFacture: MONTANT, balance: MONTANT - ACOMPTE, nonAffecte: ACOMPTE });

    // « Payée » : le crédit est utilisé en priorité, seul le complément est encaissé
    const solde = ok(await payer(suivante.id, "finance", { action: "solder", mode: "Espèces" }));
    expect(solde.creditUtilise).toBe(ACOMPTE);
    expect(solde.verseAjoute).toBe(MONTANT - ACOMPTE);

    const f = await lireFinance(suivante.id);
    expect(f.statutFinancier).toBe("Soldée");
    expect(f.verse).toBe(MONTANT);
    // Deux reçus sur la commande : l'acompte repris (crédit) et le complément encaissé
    expect(f.versements.map((v: { numeroRecu: string; montantAffecte: number }) => [v.numeroRecu, v.montantAffecte]).sort()).toEqual([
      [`REC ${code(1)}`, ACOMPTE],
      [`REC ${code(2)}`, MONTANT - ACOMPTE],
    ]);
    const client = await financesClient(clientId);
    expect(client.solde).toMatchObject({ totalFacture: MONTANT, totalVerse: MONTANT, balance: 0, nonAffecte: 0 });
  });
});
