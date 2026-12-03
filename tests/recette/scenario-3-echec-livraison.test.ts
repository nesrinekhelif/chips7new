// Scénario 3 — Changement de mode de réception (BL v2), livraison en échec puis nouveau créneau.
// BL émis en retrait → passage en livraison (BL v2, v1 annulé) → remise au livreur → échec (tentative conservée,
// retour à « Bon de livraison émis ») → nouvelle tentative → livrée → facture sur le BL v2 → clôture.

import { beforeAll, describe, expect, it } from "vitest";
import {
  agir,
  code,
  codeCommande,
  commandeAuJalon,
  creerClient,
  deposerFichier,
  etat,
  lireCommande,
  lireDocuments,
  lireFinance,
  ok,
  refus,
  reinitialiserBase,
  verser,
} from "./outils";

describe("Scénario 3 — livraison en échec puis nouveau créneau, BL v2", () => {
  let clientId: number;
  let id: number;
  const CODE = codeCommande(1);
  const TTC = 59500; // 50 000 HT + TVA 19 %
  const ADRESSE = "Route de Meftah, hangar 3, Blida";

  beforeAll(async () => {
    await reinitialiserBase();
    clientId = await creerClient("Imprimerie El Djazair");
    // Commande cas A avec facture, amenée par la procédure jusqu'au BL (mode retrait)
    id = (await commandeAuJalon(clientId, "bl_emis", {}, { mode: "RETRAIT" })).id;
  });

  it("changement de mode de réception : le BL est réémis en version 2", async () => {
    let e = await etat(id);
    expect(e.statut).toBe("Bon de livraison émis");
    expect(e.etape).toBe(9);
    expect((await lireDocuments(id)).numeros("BL")).toEqual([`BL ${CODE}`]);

    refus(await agir(id, "atelier", "changer_mode", { mode: "LIVRAISON", adresse: ADRESSE }), 403, "réservée à : administration");
    refus(await agir(id, "administration", "changer_mode", { mode: "LIVRAISON" }), 400, "adresse de livraison (mode livraison)");
    const changement = ok(await agir(id, "administration", "changer_mode", { mode: "LIVRAISON", adresse: ADRESSE }));
    expect(changement.documents).toEqual([`BL ${CODE} v2`]);
    expect(changement.nouveauStatut).toBe("Bon de livraison émis");

    const docs = await lireDocuments(id);
    expect(docs.numeros("BL")).toEqual([`BL ${CODE}`, `BL ${CODE} v2`]);
    const [v1] = docs.documents.filter((d) => d.type === "BL" && d.version === 1);
    expect(v1).toMatchObject({ actif: false, motifAnnulation: "Changement de mode de réception" });
    expect(v1.donnees.modeReception).toBe("RETRAIT"); // l'instantané annulé reste consultable
    expect(docs.actif("BL")).toMatchObject({ numero: `BL ${CODE} v2`, version: 2 });
    expect(docs.actif("BL")?.donnees).toMatchObject({ modeReception: "LIVRAISON", adresseLivraison: ADRESSE });

    e = await etat(id);
    expect(e.etape).toBe(9);
    expect(e.ids).toContain("expedier");
    expect(e.ids).not.toContain("remettre_client");
    const c = await lireCommande(id);
    expect(c.mode_reception).toBe("LIVRAISON");
    expect(c.adresse_livraison).toBe(ADRESSE);
  });

  it("première tentative : remise au livreur, puis échec de livraison", async () => {
    ok(await agir(id, "administration", "expedier", { livreur: "Rapid Colis", creneau: "Lundi 9 h – 12 h", priseEnCharge: true }));
    let e = await etat(id);
    expect(e.statut).toBe("Expédiée");
    expect(e.etape).toBe(10);
    // Le mode ne se change plus une fois la forme remise au livreur
    refus(await agir(id, "administration", "changer_mode", { mode: "RETRAIT" }), 400, "impossible depuis le statut");

    refus(await agir(id, "technique", "echec_livraison", { motif: "Absent" }), 403, "réservée à : administration");
    refus(await agir(id, "administration", "echec_livraison"), 400, "Champ obligatoire : Motif");
    const echec = ok(await agir(id, "administration", "echec_livraison", { motif: "Client absent à l'adresse indiquée" }));
    expect(echec.ancienStatut).toBe("Expédiée");
    expect(echec.nouveauStatut).toBe("Bon de livraison émis");

    e = await etat(id);
    expect(e.statut).toBe("Bon de livraison émis");
    expect(e.etape).toBe(9);
    const docs = await lireDocuments(id);
    expect(docs.tentatives).toHaveLength(1);
    expect(docs.tentatives[0]).toMatchObject({
      livreurNom: "Rapid Colis",
      creneau: "Lundi 9 h – 12 h",
      resultat: "ECHEC",
      motif: "Client absent à l'adresse indiquée",
    });
    // Le BL n'est pas réémis pour une nouvelle tentative
    expect(docs.numeros("BL")).toEqual([`BL ${CODE}`, `BL ${CODE} v2`]);
    const c = await lireCommande(id);
    expect(c.date_expedition).toBeNull();
    expect(c.creneau_livraison).toBeNull();
    expect(c.bl_signe_le).toBeNull();

    // Revenue au BL : la livraison ne peut pas être confirmée sans nouvelle remise au livreur
    refus(await agir(id, "administration", "confirmer_livraison", { recuPar: "X", blSigne: true }), 400, "impossible depuis le statut");
  });

  it("nouveau créneau : seconde tentative livrée, la tentative en échec reste dans l'historique", async () => {
    ok(await agir(id, "administration", "expedier", { livreur: "Rapid Colis", creneau: "Mercredi 14 h – 17 h", priseEnCharge: true }));
    expect((await etat(id)).statut).toBe("Expédiée");
    let docs = await lireDocuments(id);
    expect(docs.tentatives).toHaveLength(2);
    // Récentes d'abord : la tentative en cours, puis l'échec
    expect(docs.tentatives[0]).toMatchObject({ creneau: "Mercredi 14 h – 17 h", resultat: null });
    expect(docs.tentatives[1]).toMatchObject({ creneau: "Lundi 9 h – 12 h", resultat: "ECHEC" });

    await deposerFichier(id, "BL_SIGNE");
    ok(await agir(id, "administration", "confirmer_livraison", { recuPar: "Chef d'atelier", blSigne: true, preuve: "Accusé du livreur" }));
    const e = await etat(id);
    expect(e.statut).toBe("Livrée");
    expect(e.etape).toBe(11);

    docs = await lireDocuments(id);
    expect(docs.tentatives.map((t) => t.resultat)).toEqual(["LIVREE", "ECHEC"]);
    expect(docs.tentatives[0].recuParNom).toBe("Chef d'atelier");
    expect(docs.tentatives[1].motif).toBe("Client absent à l'adresse indiquée");
    expect((await lireCommande(id)).historique.map((h: { action: string }) => h.action).slice(0, 4)).toEqual([
      "confirmer_livraison",
      "expedier",
      "echec_livraison",
      "expedier",
    ]);
  });

  it("règlement, facture rattachée au BL v2, clôture", async () => {
    // Non réglée : ni clôture ni facture (la facture s'émet une fois la commande soldée)
    refus(await agir(id, "finance", "cloturer"), 400, "Solde financier encaissé");
    refus(await agir(id, "finance", "emettre_facture"), 400, "Commande soldée (reste à payer = 0)");

    const v = ok(await verser(clientId, "finance", { montant: TTC, mode: "Virement" }), 201);
    expect(v.numeroRecu).toBe(`REC ${code(1)}`);
    let f = await lireFinance(id);
    expect(f.statutFinancier).toBe("Soldée");
    expect(f.rapprochement.ok).toBe(true);

    const emission = ok(await agir(id, "finance", "emettre_facture"));
    expect(emission.documents).toEqual([`FAC ${code(1)}`]);
    f = await lireFinance(id);
    expect(f.facture).toMatchObject({ blNumero: `BL ${CODE} v2`, montantTtc: TTC, montantHt: 50000, montantTva: 9500 });
    expect(f.facture.donnees.numeroBL).toBe(`BL ${CODE} v2`);
    expect(f.statutFinancier).toBe("Soldée");
    expect(f.rapprochement.ok).toBe(true);

    expect((await etat(id)).manquantes("cloturer")).toEqual([]);
    ok(await agir(id, "finance", "cloturer"));
    const e = await etat(id);
    expect(e.statut).toBe("Clôturée — soldée");
    expect(e.etape).toBe(12);
    expect((await lireFinance(id)).statutFinancier).toBe("Clôturée — soldée");
  });
});
