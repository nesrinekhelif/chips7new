// Scénario 7 — Commande sans facture, payée en espèces : pas de TVA, pas de facture exigée,
// reçus émis, clôture.

import { beforeAll, describe, expect, it } from "vitest";
import {
  agir,
  avancer,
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
  listeCommandes,
  ok,
  refus,
  reinitialiserBase,
  saisieCommande,
  saisirDevis,
  tableauFinance,
  verser,
  LIGNES_TYPE,
} from "./outils";

const SOLDE = "Solde financier encaissé (reste à payer = 0)";
const RAPPROCHEMENT = "Rapprochement devis / facture / encaissé sans écart";

describe("Scénario 7 — sans facture, paiement en espèces", () => {
  let clientId: number;
  let id: number;
  const CODE = codeCommande(1);
  const MONTANT = 50000;

  beforeAll(async () => {
    await reinitialiserBase();
    clientId = await creerClient("Pâtisserie Nedjma");
    id = ok(await creerCommande("administration", saisieCommande(clientId, { avecFacture: false })), 201).id;
  });

  it("devis sans TVA : le montant dû est le HT", async () => {
    ok(await agir(id, "administration", "accuser_reception", { canal: "WhatsApp" }));
    const saisi = ok(await saisirDevis(id, "administration", { lignes: LIGNES_TYPE, delaiProductionJ: 4 }));
    expect(saisi.courant).toMatchObject({
      numeroDevis: `D${CODE.slice(1)}`,
      montantHt: MONTANT,
      tauxTva: 0,
      montantTva: 0,
      montantTtc: MONTANT,
      montant: MONTANT,
    });
    ok(await agir(id, "administration", "soumettre_devis"));
    ok(await agir(id, "gerant", "valider_devis"));
    expect((await lireCommande(id)).prix_chip7).toBe(MONTANT);

    await avancer(id, "bl_emis", { depuis: "devis_valide" });
    const e = await etat(id);
    expect(e.statut).toBe("Bon de livraison émis");
    expect((await lireDevis(id)).courant.statut).toBe("Accepté");
    expect((await lireFinance(id)).statutFinancier).toBe("En attente de règlement");
  });

  it("pas de facture pour une commande sans facture", async () => {
    const e = await etat(id);
    expect(e.ids).not.toContain("emettre_facture");
    refus(await agir(id, "finance", "emettre_facture"), 400, "non applicable");
    refus(await agir(id, "gerant", "emettre_facture"), 400, "non applicable");
    const f = await lireFinance(id);
    expect(f.avecFacture).toBe(false);
    expect(f.facture).toBeNull();
    expect(f.factures).toEqual([]);
  });

  it("acompte en espèces avant le retrait : reçu émis", async () => {
    refus(await verser(clientId, "technique", { montant: 20000, mode: "Espèces" }), 403, "Réservé à");
    const v1 = ok(await verser(clientId, "administration", { montant: 20000, mode: "Espèces" }), 201);
    expect(v1.numeroRecu).toBe(`REC ${code(1)}`);
    const f = await lireFinance(id);
    expect(f.statutFinancier).toBe("Acompte encaissé");
    expect(f.verse).toBe(20000);
    expect(f.reste).toBe(30000);
    expect(f.acompte).toEqual({ attendu: 15000, encaisse: 15000, restant: 0 }); // 30 % du montant

    await deposerFichier(id, "BL_SIGNE");
    ok(await agir(id, "administration", "remettre_client", { recuPar: "Mme Nedjma", identiteVerifiee: true }));
    const e = await etat(id);
    expect(e.statut).toBe("Livrée");
    expect(e.etape).toBe(11);
  });

  it("clôture : aucune facture exigée, mais le solde doit être encaissé", async () => {
    let e = await etat(id);
    // Quatre conditions : la facture n'en fait pas partie
    expect(e.conditions("cloturer")).toEqual([
      "Bon de livraison signé",
      "Tracé archivé (tracé client ou converti déposé)",
      SOLDE,
      RAPPROCHEMENT,
    ]);
    expect(e.manquantes("cloturer")).toEqual([SOLDE, RAPPROCHEMENT]);
    const bloque = refus(await agir(id, "finance", "cloturer"), 400);
    expect(bloque.erreurs).toEqual([SOLDE, RAPPROCHEMENT].map((l) => `Condition non remplie : ${l}`));

    const v2 = ok(await verser(clientId, "finance", { montant: 30000, mode: "Espèces", affectations: [{ commandeId: id, montant: 30000 }] }), 201);
    expect(v2.numeroRecu).toBe(`REC ${code(2)}`);
    const f = await lireFinance(id);
    expect(f.statutFinancier).toBe("Soldée"); // jamais « Facturée »
    expect(f.reste).toBe(0);
    expect(f.rapprochement).toMatchObject({ ok: true, ecarts: [] });
    expect(f.rapprochement.controles.map((k: { cle: string }) => k.cle)).toEqual(["devis", "encaisse"]); // pas de contrôle facture
    expect(f.versements.map((v: { numeroRecu: string; mode: string; montantAffecte: number }) => [v.numeroRecu, v.mode, v.montantAffecte]).sort()).toEqual([
      [`REC ${code(1)}`, "Espèces", 20000],
      [`REC ${code(2)}`, "Espèces", 30000],
    ]);

    e = await etat(id);
    expect(e.manquantes("cloturer")).toEqual([]);
    refus(await agir(id, "atelier", "cloturer"), 403, "réservée à : finance, gerant");
    ok(await agir(id, "finance", "cloturer"));
    e = await etat(id);
    expect(e.statut).toBe("Clôturée — soldée");
    expect(e.etape).toBe(12);
  });

  it("bilan : documents sans facture, archive complète, listes à jour", async () => {
    const docs = await lireDocuments(id);
    expect(docs.numeros("OP")).toEqual([`OP ${CODE}`]);
    expect(docs.numeros("BL")).toEqual([`BL ${CODE}`]);
    expect(docs.numeros("FAC")).toEqual([]);
    const archive = await lireArchive(id);
    expect(archive.requises).toBe(7);
    expect(archive.completes).toBe(7);

    expect((await lireFinance(id)).statutFinancier).toBe("Clôturée — soldée");
    const liste = ok(await listeCommandes());
    expect(liste[0]).toMatchObject({ numero_commande: CODE, statut: "Clôturée — soldée", statut_financier: "Clôturée — soldée" });
    const tableau = await tableauFinance();
    expect(tableau.lignes).toHaveLength(1);
    expect(tableau.lignes[0]).toMatchObject({
      numeroCommande: CODE,
      avecFacture: false,
      montantDu: MONTANT,
      devisTtc: MONTANT,
      verse: MONTANT,
      soldeDu: 0,
      statutFinancier: "Clôturée — soldée",
      facture: null,
    });
    expect((await financesClient(clientId)).solde).toMatchObject({ totalFacture: MONTANT, totalVerse: MONTANT, balance: 0 });
  });
});
