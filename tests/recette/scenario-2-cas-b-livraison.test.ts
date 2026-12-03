// Scénario 2 — Cas B (modèle à convertir), avec facture, livraison par un livreur.
// Acompte versé à la réception → demande de conception du tracé (administration) → devis en estimation
// préliminaire → tracé converti validé par le technique puis par le client → OP → BL (livraison, adresse) →
// remise au livreur (tentative) → livraison confirmée (BL signé) → facture → solde → clôture.

import { beforeAll, describe, expect, it } from "vitest";
import {
  agir,
  code,
  codeCommande,
  creerClient,
  creerCommande,
  deposerFichier,
  etat,
  financesClient,
  lireArchive,
  lireCommande,
  lireDevis,
  lireDocuments,
  lireFinance,
  nomDe,
  ok,
  payer,
  refus,
  reinitialiserBase,
  saisieCommande,
  saisirDevis,
} from "./outils";

describe("Scénario 2 — cas B, livraison par livreur", () => {
  let clientId: number;
  let id: number;
  const CODE = codeCommande(1);

  // Coefficient 1 : 8 000 + 2 × 30 000 = 68 000 HT ; TVA 19 % = 12 920 ; TTC = 80 920
  const LIGNES = [
    { designation: "Conversion du modèle en tracé", typeCalcul: "forfait", quantite: 1, prixUnitaire: 8000 },
    { designation: "Forme de découpe", typeCalcul: "surface", quantite: 2, prixUnitaire: 30000 },
  ];
  const HT = 68000;
  const TVA = 12920;
  const TTC = 80920;
  const VERSE_RECEPTION = 10000;
  const ADRESSE = "Zone d'activité Oued Smar, lot 14, Alger";

  beforeAll(async () => {
    await reinitialiserBase();
    clientId = await creerClient("Emballages du Sahel");
  });

  it("étape 1 — réception d'un modèle avec versement : reçu émis, acompte encaissé", async () => {
    const saisie = saisieCommande(clientId, {
      typeEntree: "MODELE_A_CONVERTIR",
      nomFichier: "Boîte cadeau (échantillon)",
      canalReception: "Sur place",
      versement: true,
      verse: VERSE_RECEPTION,
      modeVersement: "Espèces",
    });
    // Refus : l'atelier n'encaisse pas ; un versement exige un client (aucun code consommé dans les deux cas)
    refus(await creerCommande("atelier", saisie), 403, "Versement : Réservé à");
    const sansClient = refus(await creerCommande("administration", { ...saisie, clientId: null }), 400);
    expect(sansClient.manquants).toEqual(["clientId"]);

    const creation = ok(await creerCommande("administration", saisie), 201);
    id = creation.id;
    expect(creation.numero).toBe(CODE);
    expect(creation.verse).toBe(VERSE_RECEPTION);
    expect(creation.numeroRecu).toBe(`REC ${code(1)}`);
    expect(creation.avertissement).toBeNull();

    const e = await etat(id);
    expect(e.statut).toBe("Reçue");
    expect(e.etape).toBe(1);
    // Rien n'est dû avant la confirmation : le versement est un crédit du client
    expect((await lireFinance(id)).statutFinancier).toBe("Acompte encaissé");
    expect((await financesClient(clientId)).solde).toMatchObject({
      totalFacture: 0,
      totalVerse: VERSE_RECEPTION,
      balance: -VERSE_RECEPTION,
    });

    ok(await agir(id, "administration", "accuser_reception", { canal: "Téléphone" }));
    expect((await etat(id)).etape).toBe(2);
  });

  it("cas B — demande de conception du tracé, devis en estimation préliminaire", async () => {
    await deposerFichier(id, "MODELE", "photo-boite.jpg");

    // Le technique ne convertit pas avant la demande de l'administration
    let e = await etat(id);
    expect(e.ids).toContain("demander_trace");
    expect(e.ids).not.toContain("valider_trace");
    refus(await agir(id, "technique", "valider_trace"), 400, "non applicable");
    refus(await agir(id, "technique", "demander_trace"), 403, "réservée à : administration");
    ok(await agir(id, "administration", "demander_trace", { note: "Boîte échantillon remise, 120 × 80 × 40 mm" }));

    let c = await lireCommande(id);
    expect(c.demande_trace_le).toBeTruthy();
    expect(c.demande_trace_par).toBe(nomDe("administration"));
    expect(c.demande_trace_note).toBe("Boîte échantillon remise, 120 × 80 × 40 mm");
    e = await etat(id);
    expect(e.ids).not.toContain("demander_trace"); // une seule demande
    expect(e.ids).toContain("valider_trace");
    refus(await agir(id, "administration", "demander_trace"), 400, "non applicable");

    // Devis saisi et soumis avant la conversion : estimation préliminaire
    const saisi = ok(await saisirDevis(id, "administration", { lignes: LIGNES, delaiProductionJ: 6 }));
    expect(saisi.courant).toMatchObject({ numeroDevis: `D${CODE.slice(1)}`, montantHt: HT, montantTva: TVA, montantTtc: TTC, montant: TTC });
    ok(await agir(id, "administration", "soumettre_devis"));
    const devis = (await lireDevis(id)).courant;
    expect(devis.statut).toBe("Soumis");
    expect(devis.estimationPreliminaire).toBe(true);
    c = await lireCommande(id);
    expect(c.historique[0].commentaire).toContain("estimation préliminaire");

    ok(await agir(id, "gerant", "valider_devis"));
    c = await lireCommande(id);
    expect(c.prix_chip7).toBe(TTC);
    expect(c.verse).toBe(VERSE_RECEPTION);
    expect(c.reste_a_payer).toBe(TTC - VERSE_RECEPTION); // le versement de la réception est déduit
    expect((await etat(id)).etape).toBe(3);
  });

  it("cas B — tracé converti validé par le technique, puis par le client après confirmation", async () => {
    // Conversion : le fichier « Tracé converti » est exigé (le modèle ne suffit pas)
    refus(await agir(id, "technique", "valider_trace"), 400, "Tracé converti déposé");
    await deposerFichier(id, "TRACE_CONVERTI", "boite-cadeau-trace.dxf");
    refus(await agir(id, "administration", "valider_trace"), 403, "réservée à : technique");
    ok(await agir(id, "technique", "valider_trace", { commentaire: "Converti depuis l'échantillon" }));
    let c = await lireCommande(id);
    expect(c.trace_valide_le).toBeTruthy();
    expect(c.trace_valide_par).toBe(nomDe("technique"));
    expect(c.statut).toBe("Reçue");
    refus(await agir(id, "technique", "valider_trace"), 400, "non applicable"); // déjà validé

    // La validation par le client n'existe qu'après la confirmation
    refus(await agir(id, "administration", "valider_trace_client", { preuve: "ok" }), 400, "impossible depuis le statut");

    ok(await agir(id, "administration", "envoyer_devis", { canal: "Sur place" }));
    expect((await etat(id)).etape).toBe(4);
    ok(await agir(id, "administration", "confirmer", { preuve: "Devis signé sur place" }));
    let e = await etat(id);
    expect(e.statut).toBe("Confirmée");
    expect(e.etape).toBe(5);
    expect((await lireDevis(id)).courant.statut).toBe("Accepté");

    // Commande due : acompte partiel (30 % attendus = 24 276)
    const f = await lireFinance(id);
    expect(f.statutFinancier).toBe("Acompte encaissé");
    expect(f.acompte).toEqual({ attendu: 24276, encaisse: VERSE_RECEPTION, restant: 14276 });
    expect((await financesClient(clientId)).solde.balance).toBe(TTC - VERSE_RECEPTION);

    // Lancement bloqué tant que le client n'a pas validé le tracé converti
    await deposerFichier(id, "FICHIER_MACHINE", "boite-cadeau.cf2");
    const saisieOP = { typeLame: "Lame 23,80 mm", matiereSupport: "Bois 15 mm" };
    const bloque = refus(await agir(id, "technique", "lancer_production", saisieOP), 400);
    expect(bloque.erreurs).toEqual(["Condition non remplie : Tracé converti validé par le client (cas B)"]);

    refus(await agir(id, "atelier", "valider_trace_client", { preuve: "ok" }), 403);
    refus(await agir(id, "administration", "valider_trace_client"), 400, "Champ obligatoire : Preuve de validation client");
    ok(await agir(id, "administration", "valider_trace_client", { preuve: "Tracé validé par email du 12" }));
    c = await lireCommande(id);
    expect(c.trace_valide_client_le).toBeTruthy();
    expect(c.prix_chip7).toBe(TTC); // le prix reste celui du devis

    const lancement = ok(await agir(id, "technique", "lancer_production", saisieOP));
    expect(lancement.documents).toEqual([`OP ${CODE}`]);
    e = await etat(id);
    expect(e.statut).toBe("En production");
    expect(e.etape).toBe(6);
    const op = (await lireDocuments(id)).actif("OP");
    expect(op?.donnees).toMatchObject({ casB: true, matiereSupport: "Bois 15 mm", fichierMachine: "boite-cadeau.cf2", delaiProductionJ: 6 });
  });

  it("étapes 6 à 8 — production, réception, BL en mode livraison (adresse obligatoire)", async () => {
    ok(await agir(id, "atelier", "fin_production", { controle: true, identification: true }));
    expect((await etat(id)).etape).toBe(7);
    ok(await agir(id, "atelier", "receptionner", { verification: true, emplacement: "Zone expédition 2" }));
    expect((await etat(id)).etape).toBe(8);

    refus(await agir(id, "administration", "emettre_bl", { mode: "LIVRAISON" }), 400, "adresse de livraison (mode livraison)");
    refus(await agir(id, "administration", "emettre_bl", { mode: "COURSIER", adresse: ADRESSE }), 400, "Mode de réception");
    const bl = ok(await agir(id, "administration", "emettre_bl", { mode: "LIVRAISON", adresse: ADRESSE }));
    expect(bl.documents).toEqual([`BL ${CODE}`]);

    const e = await etat(id);
    expect(e.statut).toBe("Bon de livraison émis");
    expect(e.etape).toBe(9);
    expect(e.ids).toContain("expedier");
    expect(e.ids).not.toContain("remettre_client");
    expect(e.ids).not.toContain("planifier_retrait");
    expect((await lireDocuments(id)).actif("BL")?.donnees).toMatchObject({
      modeReception: "LIVRAISON",
      adresseLivraison: ADRESSE,
      numeroDevis: `D${CODE.slice(1)}`,
    });
  });

  it("étape 10 — remise au livreur (tentative), livraison confirmée contre BL signé", async () => {
    refus(await agir(id, "administration", "remettre_client", { recuPar: "X", identiteVerifiee: true }), 400, "non applicable");
    const remise = { livreur: "Yalidine Express", creneau: "Mardi matin", consignes: "Appeler avant de passer", priseEnCharge: true };
    refus(await agir(id, "technique", "expedier", remise), 403, "réservée à : administration");
    refus(await agir(id, "administration", "expedier", { ...remise, priseEnCharge: false }), 400, "À confirmer : Le livreur a confirmé la prise en charge");
    refus(await agir(id, "administration", "expedier", { ...remise, livreur: "" }), 400, "Champ obligatoire : Livreur");
    ok(await agir(id, "administration", "expedier", remise));

    let e = await etat(id);
    expect(e.statut).toBe("Expédiée");
    expect(e.etape).toBe(10);
    let docs = await lireDocuments(id);
    expect(docs.tentatives).toHaveLength(1);
    expect(docs.tentatives[0]).toMatchObject({
      livreurNom: "Yalidine Express",
      creneau: "Mardi matin",
      consignes: "Appeler avant de passer",
      resultat: null,
      saisiPar: nomDe("administration"),
    });
    let c = await lireCommande(id);
    expect(c.livreur_nom).toBe("Yalidine Express");
    expect(c.date_expedition).toBeTruthy();

    // Forme en route : plus d'annulation possible
    refus(await agir(id, "gerant", "annuler", { motif: "Trop tard" }), 400, "impossible depuis le statut");

    // Livraison confirmée : BL signé rapporté par le livreur
    const retour = { recuPar: "Magasinier Sahel", blSigne: true, preuve: "Photo de la forme livrée + accusé du livreur" };
    refus(await agir(id, "administration", "confirmer_livraison", retour), 400, "Bon de livraison signé déposé");
    await deposerFichier(id, "BL_SIGNE", "bl-signe-sahel.pdf");
    refus(await agir(id, "administration", "confirmer_livraison", { ...retour, blSigne: false }), 400, "À confirmer : Bon de livraison signé retourné");
    refus(await agir(id, "finance", "confirmer_livraison", retour), 403);
    ok(await agir(id, "administration", "confirmer_livraison", retour));

    e = await etat(id);
    expect(e.statut).toBe("Livrée");
    expect(e.etape).toBe(11);
    docs = await lireDocuments(id);
    expect(docs.tentatives).toHaveLength(1);
    expect(docs.tentatives[0]).toMatchObject({ resultat: "LIVREE", recuParNom: "Magasinier Sahel", motif: null });
    expect(docs.tentatives[0].resultatLe).toBeTruthy();
    c = await lireCommande(id);
    expect(c.bl_signe_le).toBeTruthy();
    expect(c.recu_par_nom).toBe("Magasinier Sahel");
    expect(c.preuve_livraison).toContain("accusé du livreur");
  });

  it("étape 11 — solde de la commande, facture, clôture", async () => {
    // La facture n'est plus une condition de clôture ; elle s'émet une fois la commande soldée
    let e = await etat(id);
    expect(e.manquantes("cloturer")).toEqual([
      "Solde financier encaissé (reste à payer = 0)",
      "Rapprochement devis / facture / encaissé sans écart",
    ]);
    refus(await agir(id, "gerant", "cloturer"), 400, "Solde financier encaissé");
    refus(await agir(id, "gerant", "emettre_facture"), 400, "Commande soldée (reste à payer = 0)");

    // Bouton « Payée » : le reste dû est encaissé (reçu suivant)
    refus(await payer(id, "atelier", { action: "solder" }), 403, "Réservé à");
    refus(await payer(id, "finance", { action: "solder", mode: "Troc" }), 400, "Mode de paiement inconnu");
    const solde = ok(await payer(id, "finance", { action: "solder", mode: "Chèque", reference: "CHQ 120045" }));
    expect(solde.verseAjoute).toBe(TTC - VERSE_RECEPTION);
    expect(solde.creditUtilise).toBe(0);

    let f = await lireFinance(id);
    expect(f.statutFinancier).toBe("Soldée");
    expect(f.reste).toBe(0);
    expect(f.rapprochement.ok).toBe(true);
    expect(f.versements.map((v: { numeroRecu: string }) => v.numeroRecu).sort()).toEqual([`REC ${code(1)}`, `REC ${code(2)}`]);

    // Soldée : le gérant émet la facture
    const emission = ok(await agir(id, "gerant", "emettre_facture"));
    expect(emission.documents).toEqual([`FAC ${code(1)}`]);
    f = await lireFinance(id);
    expect(f.statutFinancier).toBe("Soldée");
    expect(f.rapprochement.ok).toBe(true);
    expect(f.facture).toMatchObject({ montantHt: HT, montantTva: TVA, montantTtc: TTC, blNumero: `BL ${CODE}`, emisPar: nomDe("gerant") });

    e = await etat(id);
    expect(e.manquantes("cloturer")).toEqual([]);
    refus(await agir(id, "technique", "cloturer"), 403);
    ok(await agir(id, "gerant", "cloturer"));
    e = await etat(id);
    expect(e.statut).toBe("Clôturée — soldée");
    expect(e.etape).toBe(12);
    expect((await lireFinance(id)).statutFinancier).toBe("Clôturée — soldée");

    // Dossier d'archive complet : 8 pièces (preuve de livraison exigée en mode livraison)
    const archive = await lireArchive(id);
    expect(archive.requises).toBe(8);
    expect(archive.completes).toBe(8);
    const docs = await lireDocuments(id);
    expect(docs.numeros("OP")).toEqual([`OP ${CODE}`]);
    expect(docs.numeros("BL")).toEqual([`BL ${CODE}`]);
    expect(docs.numeros("FAC")).toEqual([`FAC ${code(1)}`]);
    expect((await financesClient(clientId)).solde).toMatchObject({ totalFacture: TTC, totalVerse: TTC, balance: 0 });
  });
});
