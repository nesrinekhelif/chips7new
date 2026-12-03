// Scénario 1 — Cas A (tracé fourni), avec facture, retrait par le client.
// Réception → accusé → devis (administration, validé par le gérant) → envoi → confirmation → tracé validé →
// fichier machine → lancement (OP) → fin de production → réception (emplacement) → BL → créneau de retrait →
// remise (BL signé) → facture (FAC) → versements (REC) → clôture (règle d'or).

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
  modifierCommande,
  nomDe,
  ok,
  refus,
  reinitialiserBase,
  saisieCommande,
  saisirDevis,
  verser,
} from "./outils";

const SOLDE = "Solde financier encaissé (reste à payer = 0)";
// Condition d'émission de la facture (elle n'est plus une condition de clôture)
const SOLDEE = "Commande soldée (reste à payer = 0)";
const RAPPROCHEMENT = "Rapprochement devis / facture / encaissé sans écart";

describe("Scénario 1 — cas A, avec facture, retrait client", () => {
  let clientId: number;
  let id: number;
  const CODE = codeCommande(1);

  // Coefficient client 1,2 : (1,5 × 40 000 + 5 000) × 1,2 = 78 000 HT ; TVA 19 % = 14 820 ; TTC = 92 820
  const LIGNES = [
    { designation: "Forme de découpe", typeCalcul: "surface", quantite: 1.5, prixUnitaire: 40000 },
    { designation: "Mousse d'éjection", typeCalcul: "forfait", quantite: 1, prixUnitaire: 5000 },
  ];
  const HT = 78000;
  const TVA = 14820;
  const TTC = 92820;
  const ACOMPTE = 27846; // 30 % du TTC

  beforeAll(async () => {
    await reinitialiserBase();
    clientId = await creerClient("Cartonnerie Atlas", { coefficientMarge: 1.2 });
  });

  it("étape 1 — réception : code commande attribué, accusé de réception", async () => {
    // Refus : non connecté ; saisie incomplète (aucun code consommé)
    refus(await creerCommande(null, saisieCommande(clientId)), 401);
    const incomplet = refus(
      await creerCommande("administration", saisieCommande(clientId, { canalReception: "", effetMiroir: undefined })),
      400,
      "Champs obligatoires"
    );
    expect(incomplet.manquants).toEqual(["canalReception", "effetMiroir"]);

    const creation = ok(await creerCommande("administration", saisieCommande(clientId, { quantite: 2 })), 201);
    id = creation.id;
    expect(creation.numero).toBe(CODE);

    let e = await etat(id);
    expect(e.statut).toBe("Reçue");
    expect(e.etape).toBe(1);
    expect(e.ids).toContain("accuser_reception");
    expect(e.ids).not.toContain("demander_trace"); // réservée au cas B
    // Les actions proposées indiquent si l'utilisateur connecté peut les faire
    const autorise = (actions: { id: string; autorise: boolean }[]) => actions.find((a) => a.id === "accuser_reception")?.autorise;
    expect(autorise((await etat(id, "administration")).actions)).toBe(true);
    expect(autorise((await etat(id, "technique")).actions)).toBe(false);
    expect((await lireFinance(id)).statutFinancier).toBe("En attente de confirmation");

    // Refus de rôle (technique, utilisateur sans rôle, non connecté) puis de saisie (canal manquant)
    refus(await agir(id, "technique", "accuser_reception", { canal: "Email" }), 403, "réservée à : administration");
    refus(await agir(id, "sans_role", "accuser_reception", { canal: "Email" }), 403);
    refus(await agir(id, null, "accuser_reception", { canal: "Email" }), 401);
    refus(await agir(id, "administration", "accuser_reception"), 400, "Champ obligatoire : Canal");
    refus(await agir(id, "administration", "action_inexistante"), 400, "Action inconnue");

    ok(await agir(id, "administration", "accuser_reception", { canal: "Email" }));
    e = await etat(id);
    expect(e.statut).toBe("Reçue");
    expect(e.etape).toBe(2);
    expect(e.ids).not.toContain("accuser_reception");

    const c = await lireCommande(id);
    expect(c.numero_commande).toBe(CODE);
    expect(c.accuse_envoye_le).toBeTruthy();
    expect(c.accuse_canal).toBe("Email");
    expect(c.recu_par).toBe(nomDe("administration"));
  });

  it("étape 2 — devis préparé et soumis par l'administration, validé par le gérant (HT / TVA / TTC)", async () => {
    // Sans devis : rien à soumettre ; le devis ne peut pas partir au client sans validation du gérant
    refus(await agir(id, "administration", "soumettre_devis"), 400, "non applicable");
    refus(await agir(id, "administration", "envoyer_devis", { canal: "Email" }), 400, "Devis validé par le gérant");

    // Refus de rôle : le service technique et l'atelier ne saisissent pas le devis
    refus(await saisirDevis(id, "technique", { lignes: LIGNES }), 403, "Réservé à : administration, gerant");
    refus(await saisirDevis(id, "atelier", { lignes: LIGNES }), 403);
    // Refus de saisie : désignation vide
    refus(
      await saisirDevis(id, "administration", { lignes: [{ designation: " ", typeCalcul: "forfait", quantite: 1, prixUnitaire: 10 }] }),
      400,
      "Désignation obligatoire"
    );

    // Brouillon sans ligne : la soumission est bloquée
    ok(await saisirDevis(id, "administration", { lignes: [] }));
    const vide = refus(await agir(id, "administration", "soumettre_devis"), 400, "Au moins une ligne de devis");
    expect(vide.erreurs).toContain("Condition non remplie : Montant du devis supérieur à 0");

    const saisi = ok(await saisirDevis(id, "administration", { lignes: LIGNES, delaiProductionJ: 4, conditionsPaiement: "30 % à la commande" }));
    expect(saisi.courant).toMatchObject({
      numeroDevis: `D${CODE.slice(1)}`,
      version: 1,
      statut: "Brouillon",
      coefficient: 1.2, // repris du client
      montantHt: HT,
      tauxTva: 19,
      montantTva: TVA,
      montantTtc: TTC,
      montant: TTC, // avec facture : le montant dû est le TTC
      acomptePct: 30, // paramètre par défaut
      validiteJ: 30,
      delaiProductionJ: 4,
      modifiable: true,
    });
    expect(saisi.courant.lignes).toHaveLength(2);
    expect(saisi.courant.lignes[0].totalLigne).toBe(60000);

    // Le gérant ne valide qu'un devis soumis ; la soumission est réservée à l'administration / au gérant
    refus(await agir(id, "gerant", "valider_devis"), 400, "non applicable");
    refus(await agir(id, "technique", "soumettre_devis"), 403, "réservée à : administration");
    ok(await agir(id, "administration", "soumettre_devis"));

    let devis = (await lireDevis(id)).courant;
    expect(devis.statut).toBe("Soumis");
    expect(devis.proposePar).toBe(nomDe("administration"));
    expect(devis.estimationPreliminaire).toBe(false);
    // Un devis soumis ne se modifie plus
    refus(await saisirDevis(id, "administration", { lignes: LIGNES }), 409, "Devis non modifiable");

    // Validation : réservée au gérant
    refus(await agir(id, "administration", "valider_devis"), 403, "réservée à : gerant");
    refus(await agir(id, "technique", "valider_devis"), 403);
    expect((await etat(id)).etape).toBe(2);
    ok(await agir(id, "gerant", "valider_devis"));

    devis = (await lireDevis(id)).courant;
    expect(devis.statut).toBe("Validé");
    expect(devis.validePar).toBe(nomDe("gerant"));
    expect(devis.dateValidationGerant).toBeTruthy();

    const c = await lireCommande(id);
    expect(c.prix_chip7).toBe(TTC);
    expect(c.reste_a_payer).toBe(TTC);
    expect(c.delai_production_j).toBe(4);
    expect(c.devis_valide_par).toBe(nomDe("gerant"));
    const e = await etat(id);
    expect(e.statut).toBe("Reçue");
    expect(e.etape).toBe(3);
  });

  it("étapes 3 et 4 — envoi du devis, confirmation du client", async () => {
    refus(await agir(id, "technique", "envoyer_devis", { canal: "Email" }), 403);
    refus(await agir(id, "administration", "confirmer", { preuve: "accord" }), 400, "impossible depuis le statut");
    ok(await agir(id, "administration", "envoyer_devis", { canal: "WhatsApp" }));

    let e = await etat(id);
    expect(e.statut).toBe("Devis envoyé");
    expect(e.etape).toBe(4);
    expect(e.ids).toEqual(expect.arrayContaining(["confirmer", "negocier", "refuser"]));
    let devis = (await lireDevis(id)).courant;
    expect(devis.statut).toBe("Envoyé");
    expect(devis.dateReceptionClient).toBeTruthy();
    // Rien n'est dû avant la confirmation
    expect((await lireFinance(id)).statutFinancier).toBe("En attente de confirmation");
    expect((await financesClient(clientId)).solde.totalFacture).toBe(0);

    // Confirmation : administration ; preuve facultative depuis le 2026-10-04 (enregistrée si fournie)
    refus(await agir(id, "atelier", "confirmer", { preuve: "accord" }), 403, "réservée à : administration");
    ok(await agir(id, "administration", "confirmer", { preuve: "Bon de commande signé reçu par email" }));

    e = await etat(id);
    expect(e.statut).toBe("Confirmée");
    expect(e.etape).toBe(5);
    devis = (await lireDevis(id)).courant;
    expect(devis.statut).toBe("Accepté");
    expect(devis.dateValidationClient).toBeTruthy();

    // La commande est maintenant due
    const f = await lireFinance(id);
    expect(f.statutFinancier).toBe("En attente de règlement");
    expect(f.acompte).toEqual({ attendu: ACOMPTE, encaisse: 0, restant: ACOMPTE });
    const solde = (await financesClient(clientId)).solde;
    expect(solde.totalFacture).toBe(TTC);
    expect(solde.balance).toBe(TTC);
  });

  it("étape 5 — tracé validé, fichier machine, lancement : OP émis", async () => {
    // Conditions : tracé client déposé, puis tracé validé et fichier machine avant le lancement
    refus(await agir(id, "technique", "valider_trace"), 400, "Tracé client déposé");
    await deposerFichier(id, "TRACE_CLIENT", "etui-atlas.pdf");
    refus(await agir(id, "administration", "valider_trace"), 403, "réservée à : technique");
    const saisieOP = { typeLame: "Lame 23,80 mm", matiereSupport: "Bois 18 mm" };
    refus(await agir(id, "technique", "lancer_production", saisieOP), 400, "Tracé validé par le service technique");
    ok(await agir(id, "technique", "valider_trace", { commentaire: "Tracé conforme" }));

    const sansMachine = refus(await agir(id, "technique", "lancer_production", saisieOP), 400);
    expect(sansMachine.erreurs).toEqual(["Condition non remplie : Fichier de production (format machine) déposé"]);
    await deposerFichier(id, "FICHIER_MACHINE", "etui-atlas.cf2");
    refus(await agir(id, "technique", "lancer_production", { matiereSupport: "Bois 18 mm" }), 400, "Champ obligatoire : Type de lame");
    refus(await agir(id, "technique", "lancer_production", { typeLame: "Lame", matiereSupport: "Carton" }), 400, "Matière support");
    refus(await agir(id, "atelier", "lancer_production", saisieOP), 403, "réservée à : technique");
    expect((await lireDocuments(id)).documents).toHaveLength(0);

    const lancement = ok(await agir(id, "technique", "lancer_production", saisieOP));
    expect(lancement.nouveauStatut).toBe("En production");
    expect(lancement.documents).toEqual([`OP ${CODE}`]);

    const e = await etat(id);
    expect(e.statut).toBe("En production");
    expect(e.etape).toBe(6);
    const op = (await lireDocuments(id)).actif("OP");
    expect(op).toMatchObject({ numero: `OP ${CODE}`, version: 1, actif: true, emisPar: nomDe("technique") });
    expect(op?.donnees).toMatchObject({
      codeCommande: CODE,
      typeLame: "Lame 23,80 mm",
      matiereSupport: "Bois 18 mm",
      fichierMachine: "etui-atlas.cf2",
      quantite: 2,
      delaiProductionJ: 4,
      casB: false,
      client: { nom: "Cartonnerie Atlas" },
    });
  });

  it("étapes 6 et 7 — fin de production (atelier), réception par l'administration (emplacement)", async () => {
    // La forme n'est pas réceptionnée avant la fin de production
    const tropTot = refus(await agir(id, "administration", "receptionner", { verification: true, emplacement: "B3" }), 400);
    expect(tropTot.erreurs).toEqual([
      "Condition non remplie : Fin de production déclarée",
      "Condition non remplie : Contrôle qualité validé",
    ]);

    refus(await agir(id, "technique", "fin_production", { controle: true, identification: true }), 403, "réservée à : atelier");
    refus(await agir(id, "atelier", "fin_production", { controle: true }), 400, "À confirmer : Numéro de commande gravé");
    ok(await agir(id, "atelier", "fin_production", { controle: true, identification: true }));
    let e = await etat(id);
    expect(e.statut).toBe("En production");
    expect(e.etape).toBe(7);
    expect((await lireCommande(id)).controle_qualite_par).toBe(nomDe("atelier"));

    refus(await agir(id, "finance", "receptionner", { verification: true, emplacement: "B3" }), 403);
    refus(await agir(id, "administration", "receptionner", { verification: true }), 400, "Champ obligatoire : Emplacement de stockage");
    ok(await agir(id, "administration", "receptionner", { verification: true, emplacement: "Étagère B3" }));
    e = await etat(id);
    expect(e.statut).toBe("Prête pour livraison");
    expect(e.etape).toBe(8);
    expect((await lireCommande(id)).emplacement_stockage).toBe("Étagère B3");
  });

  it("étapes 8 et 9 — bon de livraison, créneau de retrait, remise contre BL signé", async () => {
    refus(await agir(id, "atelier", "emettre_bl", { mode: "RETRAIT" }), 403, "réservée à : administration");
    refus(await agir(id, "administration", "emettre_bl"), 400, "Champ obligatoire : Mode de réception");
    const bl = ok(await agir(id, "administration", "emettre_bl", { mode: "RETRAIT" }));
    expect(bl.nouveauStatut).toBe("Bon de livraison émis");
    expect(bl.documents).toEqual([`BL ${CODE}`]);

    let e = await etat(id);
    expect(e.etape).toBe(9);
    expect(e.ids).toEqual(expect.arrayContaining(["planifier_retrait", "remettre_client", "changer_mode"]));
    expect(e.ids).not.toContain("expedier"); // réservé au mode livraison
    expect(e.ids).not.toContain("emettre_facture"); // la facture s'émet une fois la commande soldée
    const doc = (await lireDocuments(id)).actif("BL");
    expect(doc).toMatchObject({ numero: `BL ${CODE}`, version: 1, emisPar: nomDe("administration") });
    expect(doc?.donnees).toMatchObject({
      codeCommande: CODE,
      numeroDevis: `D${CODE.slice(1)}`,
      identification: CODE,
      quantite: 2,
      modeReception: "RETRAIT",
      client: { nom: "Cartonnerie Atlas", adresse: "12 rue des Cartonniers, Blida" },
    });

    // Règle d'or : pas de clôture sans BL signé (ni avant la livraison)
    const avantRemise = refus(await agir(id, "finance", "cloturer"), 400);
    expect(avantRemise.erreurs).toContain("Condition non remplie : Bon de livraison signé");
    expect(avantRemise.erreurs.join(" ")).toContain("impossible depuis le statut");

    refus(await agir(id, "administration", "planifier_retrait"), 400, "Champ obligatoire : Créneau de retrait");
    ok(await agir(id, "administration", "planifier_retrait", { creneau: "Jeudi 10 h – 12 h" }));
    expect((await lireCommande(id)).creneau_retrait).toBe("Jeudi 10 h – 12 h");
    expect((await etat(id)).statut).toBe("Bon de livraison émis");

    // Remise : BL signé déposé, identité vérifiée, procuration si tiers
    const remise = { recuPar: "Karim Atlas", identiteVerifiee: true };
    refus(await agir(id, "administration", "expedier", { livreur: "X", priseEnCharge: true }), 400, "non applicable");
    refus(await agir(id, "administration", "remettre_client", remise), 400, "Bon de livraison signé déposé");
    await deposerFichier(id, "BL_SIGNE", "bl-signe.pdf");
    refus(await agir(id, "technique", "remettre_client", remise), 403);
    refus(await agir(id, "administration", "remettre_client", { recuPar: "Karim Atlas" }), 400, "À confirmer : Identité");
    refus(await agir(id, "administration", "remettre_client", { ...remise, tiers: true }), 400, "procuration écrite obligatoire");
    ok(await agir(id, "administration", "remettre_client", remise));

    e = await etat(id);
    expect(e.statut).toBe("Livrée");
    expect(e.etape).toBe(11);
    const c = await lireCommande(id);
    expect(c.bl_signe_le).toBeTruthy();
    expect(c.recu_par_nom).toBe("Karim Atlas");
    expect(c.date_livraison).toBeTruthy();
  });

  it("étape 11 — versements avec reçus, règle d'or, facture une fois soldée, puis clôture", async () => {
    // Livrée mais non payée : clôture refusée (la facture n'est plus une condition de clôture)
    let e = await etat(id);
    expect(e.manquantes("cloturer")).toEqual([SOLDE, RAPPROCHEMENT]);
    const c1 = refus(await agir(id, "finance", "cloturer"), 400);
    expect(c1.erreurs).toEqual([SOLDE, RAPPROCHEMENT].map((l) => `Condition non remplie : ${l}`));

    // La facture s'émet une fois la commande soldée (reste à payer = 0)
    expect(e.ids).not.toContain("emettre_facture");
    refus(await agir(id, "finance", "emettre_facture"), 400, SOLDEE);

    // Versement d'acompte : finance, administration ou gérant
    const acompte = { montant: ACOMPTE, mode: "Virement", reference: "VIR-0457", affectations: [{ commandeId: id, montant: ACOMPTE }] };
    refus(await verser(clientId, "atelier", acompte), 403, "Réservé à");
    refus(await verser(clientId, "finance", { ...acompte, mode: "Troc" }), 400, "Mode de paiement inconnu");
    refus(await verser(clientId, "finance", { ...acompte, montant: 0 }), 400, "supérieur à 0");
    const v1 = ok(await verser(clientId, "finance", acompte), 201);
    expect(v1.numeroRecu).toBe(`REC ${code(1)}`);

    let f = await lireFinance(id);
    expect(f.verse).toBe(ACOMPTE);
    expect(f.reste).toBe(TTC - ACOMPTE);
    expect(f.acompte).toEqual({ attendu: ACOMPTE, encaisse: ACOMPTE, restant: 0 });
    expect(f.statutFinancier).toBe("Acompte encaissé");
    expect(f.rapprochement.ok).toBe(false);
    // Règle d'or : reste à payer > 0 → ni clôture ni facture
    refus(await agir(id, "finance", "cloturer"), 400, SOLDE);
    refus(await agir(id, "gerant", "cloturer"), 400, SOLDE);
    refus(await agir(id, "finance", "emettre_facture"), 400, SOLDEE);

    // Un versement ne dépasse pas le reste à payer de la commande (aucun reçu consommé)
    refus(
      await verser(clientId, "finance", { montant: TTC, mode: "Chèque", affectations: [{ commandeId: id, montant: TTC }] }),
      400,
      "dépasse son reste à payer"
    );

    // Solde : affectation automatique à la commande ouverte
    const v2 = ok(await verser(clientId, "finance", { montant: TTC - ACOMPTE, mode: "Chèque", reference: "CHQ 778812" }), 201);
    expect(v2.numeroRecu).toBe(`REC ${code(2)}`);

    f = await lireFinance(id);
    expect(f.reste).toBe(0);
    expect(f.verse).toBe(TTC);
    expect(f.statutFinancier).toBe("Soldée");
    expect(f.rapprochement).toMatchObject({ ok: true, ecarts: [] });
    expect(f.versements.map((v: { numeroRecu: string }) => v.numeroRecu).sort()).toEqual([`REC ${code(1)}`, `REC ${code(2)}`]);

    // Soldée : la facture s'émet (finance ou gérant)
    e = await etat(id);
    expect(e.ids).toContain("emettre_facture");
    refus(await agir(id, "administration", "emettre_facture"), 403, "réservée à : finance, gerant");
    const emission = ok(await agir(id, "finance", "emettre_facture"));
    expect(emission.documents).toEqual([`FAC ${code(1)}`]); // suite FAC propre : première facture de l'année
    expect(emission.nouveauStatut).toBe("Livrée");
    refus(await agir(id, "finance", "emettre_facture"), 400, "non applicable"); // une seule facture active

    f = await lireFinance(id);
    expect(f.statutFinancier).toBe("Soldée");
    expect(f.rapprochement).toMatchObject({ ok: true, ecarts: [] });
    expect(f.facture).toMatchObject({
      numero: `FAC ${code(1)}`,
      actif: true,
      emisPar: nomDe("finance"),
      blNumero: `BL ${CODE}`,
      montantHt: HT,
      tauxTva: 19,
      montantTva: TVA,
      montantTtc: TTC,
    });
    expect(f.facture.donnees).toMatchObject({
      codeCommande: CODE,
      numeroDevis: `D${CODE.slice(1)}`,
      numeroBL: `BL ${CODE}`,
      entreprise: { raisonSociale: "CHIP7 SYSTEMS" },
      client: { nom: "Cartonnerie Atlas" },
    });
    // Coefficient intégré au prix unitaire facturé
    expect(f.facture.donnees.lignes.map((l: { prixUnitaire: number; totalLigne: number }) => [l.prixUnitaire, l.totalLigne])).toEqual([
      [48000, 72000],
      [6000, 6000],
    ]);

    // Toutes les conditions sont remplies : clôture par la finance (pas par l'administration)
    e = await etat(id);
    expect(e.conditions("cloturer")).toEqual([
      "Bon de livraison signé",
      "Tracé archivé (tracé client ou converti déposé)",
      SOLDE,
      RAPPROCHEMENT,
    ]);
    expect(e.manquantes("cloturer")).toEqual([]);
    refus(await agir(id, "administration", "cloturer"), 403, "réservée à : finance, gerant");
    const cloture = ok(await agir(id, "finance", "cloturer"));
    expect(cloture.nouveauStatut).toBe("Clôturée — soldée");

    e = await etat(id);
    expect(e.statut).toBe("Clôturée — soldée");
    expect(e.etape).toBe(12);
    expect((await lireFinance(id)).statutFinancier).toBe("Clôturée — soldée");
    expect((await lireCommande(id)).date_cloture).toBeTruthy();
  });

  it("bilan — documents, dossier d'archive, historique, plus rien de modifiable", async () => {
    const docs = await lireDocuments(id);
    expect(docs.numeros("OP")).toEqual([`OP ${CODE}`]);
    expect(docs.numeros("BL")).toEqual([`BL ${CODE}`]);
    expect(docs.numeros("FAC")).toEqual([`FAC ${code(1)}`]);
    expect(docs.documents.every((d) => d.actif)).toBe(true);
    const devis = await lireDevis(id);
    expect(devis.versions.map((v: { numeroDevis: string; statut: string }) => [v.numeroDevis, v.statut])).toEqual([
      [`D${CODE.slice(1)}`, "Accepté"],
    ]);

    // Dossier d'archive : 7 pièces requises (pas de preuve de livraison pour un retrait), toutes présentes
    const archive = await lireArchive(id);
    expect(archive.requises).toBe(7);
    expect(archive.completes).toBe(7);

    // Historique : une ligne par action de la procédure, dans l'ordre
    const c = await lireCommande(id);
    expect(c.historique.map((h: { action: string }) => h.action).reverse()).toEqual([
      "creation",
      "accuser_reception",
      "soumettre_devis",
      "valider_devis",
      "envoyer_devis",
      "confirmer",
      "valider_trace",
      "lancer_production",
      "fin_production",
      "receptionner",
      "emettre_bl",
      "planifier_retrait",
      "remettre_client",
      "emettre_facture",
      "cloturer",
    ]);

    // Commande clôturée : ni annulation, ni annulation de facture, ni devis
    refus(await agir(id, "gerant", "annuler", { motif: "Erreur" }), 400, "impossible depuis le statut");
    refus(await agir(id, "gerant", "annuler_facture", { motif: "Erreur" }), 400, "impossible depuis le statut");
    refus(await saisirDevis(id, "administration", { lignes: LIGNES }), 409, "Devis non modifiable");

    const client = await financesClient(clientId);
    expect(client.solde).toMatchObject({ totalFacture: TTC, totalVerse: TTC, balance: 0, nonAffecte: 0 });
    expect(client.commandesOuvertes).toEqual([]);
  });

  // DÉFAUT NON CORRIGÉ (rapport de recette, lot 8-B) — aucun rôle métier n'est contrôlé à la création
  // (POST /api/commandes) ni à la modification (PUT /api/commandes/[id]) d'une commande : un utilisateur connecté
  // sans aucun rôle, ou l'atelier, crée une commande (201) et modifie sa fiche (200), alors que l'étape 1
  // (réception) relève de l'administration (ETAPES, matrice RACI). Seul le versement à la création est protégé.
  // `it.fails` : ce test passe tant que le défaut existe ; une fois les rôles décidés et appliqués, le passer en `it`.
  it.fails("création et modification d'une commande refusées à un utilisateur sans rôle métier", async () => {
    refus(await creerCommande("sans_role", saisieCommande(clientId)), 403);
    refus(await modifierCommande(id, "sans_role", { observation: "Modifiée sans rôle" }), 403);
  });
});
