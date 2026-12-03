// Scénario 4 — Négociation (nouvelle version de devis) puis avenant après confirmation.
// Devis v1 ajusté, validé, envoyé → négociation → v2 brouillon → revalidation → acceptation →
// prix non modifiable directement → avenant abandonné (v3) → avenant validé (v4) → facture au nouveau montant
// (annulée puis réémise) → clôture.

import { beforeAll, describe, expect, it } from "vitest";
import {
  agir,
  avancer,
  code,
  codeCommande,
  commandeAuJalon,
  creerClient,
  creerCommande,
  deposerFichier,
  etat,
  financesClient,
  lireCommande,
  lireDevis,
  lireDocuments,
  lireFinance,
  modifierCommande,
  nomDe,
  ok,
  refus,
  reinitialiserBase,
  saisieCommande,
  saisirDevis,
  verser,
} from "./outils";

const ligne = (prixUnitaire: number) => [
  { designation: "Forme de découpe", typeCalcul: "surface", quantite: 1, prixUnitaire },
];

type Version = { numeroDevis: string; statut: string; avenant: boolean; montant: number };
const resume = (versions: Version[]) => versions.map((v) => [v.numeroDevis, v.statut, v.montant]);

describe("Scénario 4 — négociation puis avenant", () => {
  let clientId: number;
  let id: number;
  const CODE = codeCommande(1);
  const V1 = 59500; // 50 000 HT
  const V2 = 53550; // 45 000 HT
  const V4 = 71400; // 60 000 HT

  beforeAll(async () => {
    await reinitialiserBase();
    clientId = await creerClient("Cartonnages Mitidja");
    id = ok(await creerCommande("administration", saisieCommande(clientId)), 201).id;
    ok(await agir(id, "administration", "accuser_reception", { canal: "Email" }));
  });

  it("devis v1 : ajustement demandé par le gérant, puis validation et envoi", async () => {
    ok(await saisirDevis(id, "administration", { lignes: ligne(50000) }));
    ok(await agir(id, "administration", "soumettre_devis"));

    refus(await agir(id, "administration", "ajuster_devis", { motif: "Délai ?" }), 403, "réservée à : gerant");
    refus(await agir(id, "gerant", "ajuster_devis"), 400, "Champ obligatoire : Motif");
    ok(await agir(id, "gerant", "ajuster_devis", { motif: "Préciser le délai de production" }));
    let devis = (await lireDevis(id)).courant;
    expect(devis).toMatchObject({ version: 1, statut: "Brouillon", motifAjustement: "Préciser le délai de production", modifiable: true });
    refus(await agir(id, "gerant", "valider_devis"), 400, "non applicable"); // il n'est plus soumis
    expect((await etat(id)).etape).toBe(2);

    ok(await saisirDevis(id, "administration", { lignes: ligne(50000), delaiProductionJ: 5 }));
    ok(await agir(id, "administration", "soumettre_devis"));
    ok(await agir(id, "gerant", "valider_devis"));
    ok(await agir(id, "administration", "envoyer_devis", { canal: "Email" }));

    devis = (await lireDevis(id)).courant;
    expect(devis).toMatchObject({ numeroDevis: `D${CODE.slice(1)}`, version: 1, statut: "Envoyé", montant: V1 });
    const c = await lireCommande(id);
    expect(c.statut).toBe("Devis envoyé");
    expect(c.prix_chip7).toBe(V1);
    expect(c.delai_production_j).toBe(5);
  });

  it("négociation : retour à l'étape 2 avec une version 2 en brouillon", async () => {
    refus(await agir(id, "gerant", "negocier", { motif: "Remise" }), 403, "réservée à : administration");
    refus(await agir(id, "administration", "negocier"), 400, "Champ obligatoire : Motif");
    const nego = ok(await agir(id, "administration", "negocier", { motif: "Le client demande une remise de 10 %" }));
    expect(nego.nouveauStatut).toBe("Reçue");

    const e = await etat(id);
    expect(e.statut).toBe("Reçue");
    expect(e.etape).toBe(2);
    const devis = await lireDevis(id);
    expect(resume(devis.versions)).toEqual([
      [`D${CODE.slice(1)} v2`, "Brouillon", V1], // copie de la v1
      [`D${CODE.slice(1)}`, "Remplacé", V1],
    ]);
    expect(devis.versions[1].motifAjustement).toBe("Le client demande une remise de 10 %");
    expect(devis.courant).toMatchObject({ version: 2, statut: "Brouillon", modifiable: true, delaiProductionJ: 5 });
    expect(devis.courant.lignes).toHaveLength(1);

    const c = await lireCommande(id);
    expect(c.devis_valide_le).toBeNull();
    expect(c.date_devis_envoye).toBeNull();
    // La nouvelle version doit être revalidée par le gérant avant de repartir
    refus(await agir(id, "administration", "envoyer_devis", { canal: "Email" }), 400, "Devis validé par le gérant");
    refus(await agir(id, "administration", "confirmer", { preuve: "ok" }), 400, "impossible depuis le statut");
  });

  it("devis v2 : revalidation par le gérant, envoi, acceptation", async () => {
    const saisi = ok(await saisirDevis(id, "administration", { lignes: ligne(45000) }));
    expect(saisi.courant).toMatchObject({ version: 2, montantHt: 45000, montantTva: 8550, montantTtc: V2, montant: V2 });
    ok(await agir(id, "administration", "soumettre_devis"));
    ok(await agir(id, "gerant", "valider_devis"));
    expect((await lireCommande(id)).prix_chip7).toBe(V2);
    ok(await agir(id, "administration", "envoyer_devis", { canal: "Email" }));
    ok(await agir(id, "administration", "confirmer", { preuve: "Accord écrit sur la version 2" }));

    const e = await etat(id);
    expect(e.statut).toBe("Confirmée");
    expect(e.etape).toBe(5);
    const devis = await lireDevis(id);
    expect(resume(devis.versions)).toEqual([
      [`D${CODE.slice(1)} v2`, "Accepté", V2],
      [`D${CODE.slice(1)}`, "Remplacé", V1],
    ]);
    const f = await lireFinance(id);
    expect(f.prix).toBe(V2);
    expect(f.statutFinancier).toBe("En attente de règlement");
    expect(f.rapprochement.controles.find((k: { cle: string }) => k.cle === "devis")).toMatchObject({ ok: true });
  });

  it("après confirmation : le prix ne se modifie plus directement (avenant requis)", async () => {
    refus(await modifierCommande(id, "gerant", { prixChip7: 40000 }), 409, "Le montant vient du devis : établissez un avenant");
    refus(await modifierCommande(id, "finance", { prixChip7: 40000 }), 409, "établissez un avenant");
    refus(await modifierCommande(id, "gerant", { statut: "Livrée" }), 400, "Le statut se change depuis la fiche commande");
    // Les autres champs restent modifiables ; le prix est inchangé
    ok(await modifierCommande(id, "administration", { observation: "Client fidèle", prixChip7: V2 }));
    const c = await lireCommande(id);
    expect(c.observation).toBe("Client fidèle");
    expect(c.prix_chip7).toBe(V2);
    // Le devis accepté ne se modifie pas non plus
    refus(await saisirDevis(id, "administration", { lignes: ligne(40000) }), 409, "Devis non modifiable");
  });

  it("avenant abandonné : la version acceptée reste en vigueur", async () => {
    refus(await agir(id, "finance", "etablir_avenant", { motif: "Mousse" }), 403, "réservée à : gerant");
    refus(await agir(id, "gerant", "etablir_avenant"), 400, "Champ obligatoire : Motif");
    ok(await agir(id, "gerant", "etablir_avenant", { motif: "Ajout d'une mousse d'éjection" }));

    let devis = await lireDevis(id);
    expect(devis.courant).toMatchObject({
      numeroDevis: `D${CODE.slice(1)} v3`,
      version: 3,
      statut: "Brouillon",
      avenant: true,
      motifAvenant: "Ajout d'une mousse d'éjection",
      montant: V2, // copie de la version acceptée
    });
    expect(devis.versions[1]).toMatchObject({ version: 2, statut: "Accepté" }); // toujours en vigueur
    expect((await lireCommande(id)).prix_chip7).toBe(V2);
    let e = await etat(id);
    expect(e.statut).toBe("Confirmée");
    expect(e.ids).toEqual(expect.arrayContaining(["valider_avenant", "abandonner_avenant"]));
    refus(await agir(id, "gerant", "etablir_avenant", { motif: "Encore" }), 400, "non applicable"); // un seul avenant en cours

    refus(await agir(id, "administration", "abandonner_avenant", { motif: "Renonce" }), 403, "réservée à : gerant");
    ok(await agir(id, "gerant", "abandonner_avenant", { motif: "Le client renonce à la mousse" }));
    devis = await lireDevis(id);
    expect(devis.courant).toMatchObject({ version: 2, statut: "Accepté", montant: V2 });
    expect(devis.versions[0]).toMatchObject({ version: 3, statut: "Refusé", avenant: true });
    expect((await lireCommande(id)).prix_chip7).toBe(V2);
    e = await etat(id);
    expect(e.ids).toContain("etablir_avenant");
    expect(e.ids).not.toContain("valider_avenant");
  });

  it("avenant validé : le montant dû devient celui de l'avenant", async () => {
    ok(await agir(id, "gerant", "etablir_avenant", { motif: "Dimensions modifiées par le client" }));
    expect((await lireDevis(id)).courant).toMatchObject({ numeroDevis: `D${CODE.slice(1)} v4`, avenant: true, statut: "Brouillon" });

    // Le brouillon d'avenant se modifie alors que la commande est confirmée (administration / gérant seulement)
    refus(await saisirDevis(id, "technique", { lignes: ligne(60000) }), 403);
    const saisi = ok(await saisirDevis(id, "administration", { lignes: ligne(60000) }));
    expect(saisi.courant).toMatchObject({ version: 4, montantHt: 60000, montantTva: 11400, montantTtc: V4, montant: V4 });
    expect((await lireCommande(id)).prix_chip7).toBe(V2); // inchangé tant que l'avenant n'est pas validé

    refus(await agir(id, "administration", "valider_avenant", { communique: true }), 403, "réservée à : gerant");
    refus(await agir(id, "gerant", "valider_avenant"), 400, "À confirmer : Avenant communiqué au client");
    ok(await agir(id, "gerant", "valider_avenant", { communique: true }));

    const devis = await lireDevis(id);
    expect(resume(devis.versions)).toEqual([
      [`D${CODE.slice(1)} v4`, "Accepté", V4],
      [`D${CODE.slice(1)} v3`, "Refusé", V2],
      [`D${CODE.slice(1)} v2`, "Remplacé", V2],
      [`D${CODE.slice(1)}`, "Remplacé", V1],
    ]);
    expect(devis.courant.validePar).toBe(nomDe("gerant"));
    const c = await lireCommande(id);
    expect(c.statut).toBe("Confirmée");
    expect(c.prix_chip7).toBe(V4);
    expect(c.reste_a_payer).toBe(V4);
    expect(c.historique[0].commentaire).toContain(`${V2} DA → ${V4} DA`);
    expect((await lireFinance(id)).rapprochement.controles.find((k: { cle: string }) => k.cle === "devis")).toMatchObject({ ok: true });
  });

  it("règlement du nouveau montant ; facture, annulation et réémission ; clôture", async () => {
    await avancer(id, "bl_emis", { depuis: "confirmee" });
    let e = await etat(id);
    expect(e.statut).toBe("Bon de livraison émis");
    expect((await lireDocuments(id)).actif("BL")?.donnees.numeroDevis).toBe(`D${CODE.slice(1)} v4`);

    // La facture s'émet une fois la commande soldée : règlement du montant de l'avenant d'abord
    refus(await agir(id, "finance", "emettre_facture"), 400, "Commande soldée (reste à payer = 0)");
    refus(await verser(clientId, "finance", { montant: V4 + 1, mode: "Chèque", affectations: [{ commandeId: id, montant: V4 + 1 }] }), 400, "dépasse son reste à payer");
    const v = ok(await verser(clientId, "finance", { montant: V4, mode: "Chèque", affectations: [{ commandeId: id, montant: V4 }] }), 201);
    expect(v.numeroRecu).toBe(`REC ${code(1)}`);

    // La facture reprend la version acceptée en vigueur (l'avenant)
    const emission = ok(await agir(id, "finance", "emettre_facture"));
    expect(emission.documents).toEqual([`FAC ${code(1)}`]);
    let f = await lireFinance(id);
    expect(f.facture).toMatchObject({ numero: `FAC ${code(1)}`, montantHt: 60000, montantTva: 11400, montantTtc: V4 });
    expect(f.facture.donnees.numeroDevis).toBe(`D${CODE.slice(1)} v4`);
    expect(f.rapprochement.controles.find((k: { cle: string }) => k.cle === "facture")).toMatchObject({ ok: true });

    // Facture active : ni avenant ni annulation de la commande
    e = await etat(id);
    expect(e.ids).not.toContain("etablir_avenant");
    refus(await agir(id, "gerant", "etablir_avenant", { motif: "Nouveau prix" }), 400, "non applicable");
    refus(await agir(id, "gerant", "annuler", { motif: "Abandon" }), 400, "Facture annulée au préalable");

    // Annulation de la facture (gérant, motif) : elle reste consultable, une nouvelle est émise (suite FAC sans trou)
    refus(await agir(id, "finance", "annuler_facture", { motif: "Erreur d'adresse" }), 403, "réservée à : gerant");
    refus(await agir(id, "gerant", "annuler_facture"), 400, "Champ obligatoire : Motif");
    ok(await agir(id, "gerant", "annuler_facture", { motif: "Erreur sur l'adresse du client" }));
    f = await lireFinance(id);
    expect(f.facture).toBeNull();
    expect(f.factures).toHaveLength(1);
    expect(f.factures[0]).toMatchObject({ actif: false, motifAnnulation: "Erreur sur l'adresse du client", annuleePar: nomDe("gerant") });
    expect(f.statutFinancier).toBe("Soldée"); // déjà réglée : l'annulation de la facture ne change pas le solde

    const reemission = ok(await agir(id, "gerant", "emettre_facture"));
    expect(reemission.documents).toEqual([`FAC ${code(2)}`]);
    const docs = await lireDocuments(id);
    expect(docs.numeros("FAC")).toEqual([`FAC ${code(1)}`, `FAC ${code(2)}`]);
    expect(docs.actif("FAC")?.numero).toBe(`FAC ${code(2)}`);

    // Remise, clôture
    await deposerFichier(id, "BL_SIGNE");
    ok(await agir(id, "administration", "remettre_client", { recuPar: "M. Mitidja", identiteVerifiee: true }));
    f = await lireFinance(id);
    expect(f.statutFinancier).toBe("Soldée");
    expect(f.rapprochement).toMatchObject({ ok: true, ecarts: [] });

    e = await etat(id);
    expect(e.manquantes("cloturer")).toEqual([]);
    ok(await agir(id, "gerant", "cloturer"));
    expect((await etat(id)).statut).toBe("Clôturée — soldée");
    // Clôturée : plus d'avenant
    refus(await agir(id, "gerant", "etablir_avenant", { motif: "Trop tard" }), 400, "impossible depuis le statut");
  });

  // DÉFAUT NON CORRIGÉ (rapport de recette, lot 8-B) — avenant à la baisse sur une commande déjà réglée.
  // Constaté : le trop-perçu reste affecté à la commande (versé 59 500 pour 47 600 dus, reste à payer −11 900,
  // rapprochement « Encaissé ≠ montant dû »), il n'apparaît pas comme crédit disponible du client (nonAffecte = 0)
  // et la condition de clôture « Rapprochement devis / facture / encaissé sans écart » ne peut plus être levée.
  // Attendu : l'excédent est détaché et redevient un crédit du client — `libererTropPercu` (lib/finances, motif par
  // défaut « Prix de la commande revu à la baisse ») existe pour cela mais n'est pas appelé à la validation d'un avenant.
  // `it.fails` : le test passe tant que le défaut existe ; une fois corrigé, remplacer `it.fails` par `it`.
  describe("avenant à la baisse sur une commande déjà réglée", () => {
    let autre: number;
    const BAISSE = 47600; // 40 000 HT

    it("préparation : commande réglée (59 500), avenant validé à 47 600", async () => {
      autre = (await commandeAuJalon(clientId, "confirmee")).id;
      ok(await verser(clientId, "finance", { montant: V1, mode: "Virement", affectations: [{ commandeId: autre, montant: V1 }] }), 201);
      ok(await agir(autre, "gerant", "etablir_avenant", { motif: "Forme plus petite que prévu" }));
      ok(await saisirDevis(autre, "administration", { lignes: ligne(40000) }));
      ok(await agir(autre, "gerant", "valider_avenant", { communique: true }));
      expect((await lireFinance(autre)).prix).toBe(BAISSE);
    });

    it.fails("le trop-perçu redevient un crédit du client, le rapprochement reste sans écart", async () => {
      const f = await lireFinance(autre);
      expect(f.verse).toBe(BAISSE);
      expect(f.reste).toBe(0);
      expect(f.rapprochement.controles.find((k: { cle: string }) => k.cle === "encaisse")).toMatchObject({ ok: true });
      expect((await financesClient(clientId)).solde.nonAffecte).toBe(V1 - BAISSE);
    });
  });
});
