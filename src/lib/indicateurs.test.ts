import { describe, expect, it } from "vitest";
import {
  CIBLES_KPI,
  FILTRE_OUVERTES,
  bornesMois,
  caMensuel,
  calculerIndicateurs,
  decalerMois,
  delaiMoyenProduction,
  derniersMois,
  estConvertie,
  evaluerCible,
  filtrerTableauFinance,
  libelleMois,
  ligneTableauFinance,
  lireMois,
  moisDe,
  tauxAnnulation,
  tauxConversion,
  tauxEncaissement,
  totauxTableauFinance,
  type DonneesIndicateurs,
  type LigneCA,
  type SourceLigneFinance,
} from "./indicateurs";
import { STATUTS_FINANCIERS as SF } from "./finance-statut";
import { STATUTS } from "./workflow";

describe("mois (heure d'Algérie)", () => {
  it("un instant UTC tard le 31 appartient au mois suivant à Alger", () => {
    expect(moisDe(new Date("2026-08-31T22:59:59Z"))).toBe("2026-08");
    expect(moisDe(new Date("2026-08-31T23:00:00Z"))).toBe("2026-09");
    expect(moisDe("2026-12-31T23:30:00Z")).toBe("2027-01");
    expect(moisDe(null)).toBeNull();
    expect(moisDe("pas une date")).toBeNull();
  });

  it("cohérent avec Intl (Africa/Algiers)", () => {
    const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Algiers", year: "numeric", month: "2-digit" });
    for (const iso of ["2026-01-31T23:10:00Z", "2026-03-31T22:30:00Z", "2026-06-30T23:00:00Z", "2026-10-31T23:59:00Z"]) {
      expect(moisDe(iso)).toBe(fmt.format(new Date(iso)).slice(0, 7));
    }
  });

  it("bornes du mois", () => {
    const b = bornesMois("2026-09");
    expect(b.debut.toISOString()).toBe("2026-08-31T23:00:00.000Z");
    expect(b.fin.toISOString()).toBe("2026-09-30T23:00:00.000Z");
    expect(moisDe(b.debut)).toBe("2026-09");
    expect(moisDe(new Date(b.fin.getTime() - 1))).toBe("2026-09");
    expect(moisDe(b.fin)).toBe("2026-10");
  });

  it("lecture, décalage, 12 derniers mois, libellé", () => {
    expect(lireMois("2026-09")).toBe("2026-09");
    expect(lireMois("2026-13")).toBeNull();
    expect(lireMois("2026-9")).toBeNull();
    expect(lireMois(null)).toBeNull();
    expect(decalerMois("2026-01", -1)).toBe("2025-12");
    expect(decalerMois("2026-12", 1)).toBe("2027-01");
    const l = derniersMois("2026-03", 12);
    expect(l).toHaveLength(12);
    expect(l[0]).toBe("2025-04");
    expect(l[11]).toBe("2026-03");
    expect(libelleMois("2026-09")).toBe("septembre 2026");
    expect(libelleMois("2026-02", true)).toBe("févr. 2026");
  });
});

describe("délai moyen de production", () => {
  it("OP v1, à défaut dateProduction ; fin dans le mois", () => {
    const r = delaiMoyenProduction(
      [
        { dateFinProduction: "2026-09-10T10:00:00Z", opV1EmisLe: "2026-09-06T10:00:00Z", dateProduction: "2026-09-08T10:00:00Z" }, // 4 j (OP v1)
        { dateFinProduction: "2026-09-20T10:00:00Z", opV1EmisLe: null, dateProduction: "2026-09-14T10:00:00Z" }, // 6 j
        { dateFinProduction: "2026-10-01T10:00:00Z", opV1EmisLe: "2026-09-01T10:00:00Z", dateProduction: null }, // autre mois
        { dateFinProduction: "2026-09-21T10:00:00Z", opV1EmisLe: null, dateProduction: null }, // sans début : ignorée
        { dateFinProduction: "2026-09-21T10:00:00Z", opV1EmisLe: "2026-09-25T10:00:00Z", dateProduction: null }, // négatif : ignorée
      ],
      "2026-09"
    );
    expect(r).toEqual({ valeur: 5, nb: 2 });
  });

  it("mois sans données : null", () => {
    expect(delaiMoyenProduction([], "2026-09")).toEqual({ valeur: null, nb: 0 });
  });
});

describe("taux d'annulation", () => {
  it("annulées / reçues du mois", () => {
    const lignes = [
      { dateCommande: "2026-09-02T09:00:00Z", statut: STATUTS.ANNULEE },
      { dateCommande: "2026-09-03T09:00:00Z", statut: STATUTS.LIVREE },
      { dateCommande: "2026-09-04T09:00:00Z", statut: STATUTS.RECUE },
      { dateCommande: "2026-09-05T09:00:00Z", statut: STATUTS.CLOTUREE },
      { dateCommande: "2026-08-05T09:00:00Z", statut: STATUTS.ANNULEE },
    ];
    expect(tauxAnnulation(lignes, "2026-09")).toEqual({ valeur: 25, annulees: 1, recues: 4 });
  });

  it("aucune commande reçue : null (pas de division par zéro)", () => {
    expect(tauxAnnulation([], "2026-09").valeur).toBeNull();
  });
});

const ca = (l: Partial<LigneCA> & Pick<LigneCA, "commandeId" | "source" | "date">): LigneCA => ({
  montantHt: 0,
  montantTtc: null,
  prix: 0,
  verse: 0,
  ...l,
});

describe("CA mensuel et encaissement", () => {
  const lignes: LigneCA[] = [
    ca({ commandeId: 1, source: "FACTURE", date: "2026-09-05T10:00:00Z", montantHt: 10000, montantTtc: 11900, prix: 11900, verse: 11900 }),
    ca({ commandeId: 2, source: "BL", date: "2026-09-10T10:00:00Z", montantHt: 5000, prix: 5000, verse: 2000 }),
    // Trop-perçu : plafonné au dû
    ca({ commandeId: 3, source: "BL", date: "2026-09-12T10:00:00Z", montantHt: 1000, prix: 1000, verse: 1500 }),
    // Autre mois
    ca({ commandeId: 4, source: "FACTURE", date: "2026-08-30T10:00:00Z", montantHt: 3000, montantTtc: 3570, prix: 3570, verse: 0 }),
    // Commande 1 aussi vue par son BL : jamais recomptée
    ca({ commandeId: 1, source: "BL", date: "2026-09-01T10:00:00Z", montantHt: 11900, prix: 11900, verse: 11900 }),
  ];

  it("HT facturé + HT sans facture au BL v1, TTC facturé", () => {
    expect(caMensuel(lignes, "2026-09")).toEqual({ ht: 16000, ttcFacture: 11900, htFacture: 10000, htSansFacture: 6000, nb: 3 });
    expect(caMensuel(lignes, "2026-08")).toMatchObject({ ht: 3000, ttcFacture: 3570, nb: 1 });
  });

  it("encaissement : Σ versé (plafonné) / Σ dû des commandes du CA", () => {
    // (11900 + 2000 + 1000) / (11900 + 5000 + 1000) = 14900 / 17900
    expect(tauxEncaissement(lignes, "2026-09")).toEqual({ valeur: 83.2, verse: 14900, du: 17900 });
    expect(tauxEncaissement(lignes, "2026-08").valeur).toBe(0);
  });

  it("mois sans données : CA 0, encaissement null", () => {
    expect(caMensuel([], "2026-09")).toEqual({ ht: 0, ttcFacture: 0, htFacture: 0, htSansFacture: 0, nb: 0 });
    expect(tauxEncaissement([], "2026-09")).toEqual({ valeur: null, verse: 0, du: 0 });
    // Dû nul (commandes à 0 DA) : pas de division par zéro
    expect(tauxEncaissement([ca({ commandeId: 9, source: "BL", date: "2026-09-02T10:00:00Z" })], "2026-09").valeur).toBeNull();
  });
});

describe("taux de conversion des devis", () => {
  it("confirmée ou au-delà ; confirmée puis annulée compte, refusée non", () => {
    const d = "2026-09-03T10:00:00Z";
    const lignes = [
      { dateDevisEnvoye: d, statut: STATUTS.CONFIRMEE, dateConfirmation: d },
      { dateDevisEnvoye: d, statut: STATUTS.CLOTUREE, dateConfirmation: d },
      { dateDevisEnvoye: d, statut: STATUTS.DEVIS_ENVOYE, dateConfirmation: null },
      { dateDevisEnvoye: d, statut: STATUTS.ANNULEE, dateConfirmation: null }, // refusée
      { dateDevisEnvoye: d, statut: STATUTS.ANNULEE, dateConfirmation: d }, // annulée en production
      { dateDevisEnvoye: "2026-08-03T10:00:00Z", statut: STATUTS.LIVREE, dateConfirmation: d },
    ];
    expect(tauxConversion(lignes, "2026-09")).toEqual({ valeur: 60, converties: 3, envoyes: 5 });
    expect(estConvertie({ statut: STATUTS.RECUE, dateConfirmation: null })).toBe(false);
    expect(tauxConversion([], "2026-09").valeur).toBeNull();
  });
});

describe("evaluerCible", () => {
  it("seuils stricts", () => {
    expect(evaluerCible("delai_production", 4.9)).toBe("ok");
    expect(evaluerCible("delai_production", 5)).toBe("alerte");
    expect(evaluerCible("taux_annulation", 4)).toBe("ok");
    expect(evaluerCible("taux_annulation", 5)).toBe("alerte");
    expect(evaluerCible("taux_encaissement", 95.1)).toBe("ok");
    expect(evaluerCible("taux_encaissement", 95)).toBe("alerte");
    expect(evaluerCible("taux_conversion", 70.5)).toBe("ok");
    expect(evaluerCible("taux_conversion", 40)).toBe("alerte");
  });

  it("na : valeur nulle, pas de cible", () => {
    expect(evaluerCible("delai_production", null)).toBe("na");
    expect(evaluerCible("taux_encaissement", NaN)).toBe("na");
    expect(evaluerCible("en_cours", 12)).toBe("na");
    expect(CIBLES_KPI.en_cours.cible).toBeNull();
  });

  it("CA : croissance par rapport au mois précédent", () => {
    expect(evaluerCible("ca_mensuel", 120, 100)).toBe("ok");
    expect(evaluerCible("ca_mensuel", 100, 100)).toBe("alerte");
    expect(evaluerCible("ca_mensuel", 0, 100)).toBe("alerte");
    expect(evaluerCible("ca_mensuel", 50, 0)).toBe("ok");
    expect(evaluerCible("ca_mensuel", 0, 0)).toBe("na");
    expect(evaluerCible("ca_mensuel", 100)).toBe("na");
  });
});

describe("calculerIndicateurs", () => {
  const donnees: DonneesIndicateurs = {
    commandesEnCours: 7,
    production: [{ dateFinProduction: "2026-09-10T10:00:00Z", opV1EmisLe: "2026-09-07T10:00:00Z", dateProduction: null }],
    receptions: [
      { dateCommande: "2026-09-02T09:00:00Z", statut: STATUTS.LIVREE },
      { dateCommande: "2026-08-02T09:00:00Z", statut: STATUTS.ANNULEE },
    ],
    ca: [
      ca({ commandeId: 1, source: "BL", date: "2026-09-05T10:00:00Z", montantHt: 2000, prix: 2000, verse: 2000 }),
      ca({ commandeId: 2, source: "BL", date: "2026-08-05T10:00:00Z", montantHt: 1000, prix: 1000, verse: 0 }),
    ],
    devisEnvoyes: [],
  };

  it("six KPI avec cible, état et mois précédent", () => {
    const r = calculerIndicateurs(donnees, "2026-09");
    expect(r.mois).toBe("2026-09");
    expect(r.kpis.map((k) => k.cle)).toEqual([
      "en_cours",
      "delai_production",
      "taux_annulation",
      "ca_mensuel",
      "taux_encaissement",
      "taux_conversion",
    ]);
    const k = Object.fromEntries(r.kpis.map((x) => [x.cle, x]));
    expect(k.en_cours).toMatchObject({ valeur: 7, etat: "na", precedent: null, cible: null });
    expect(k.delai_production).toMatchObject({ valeur: 3, etat: "ok", precedent: null, unite: "j" });
    expect(k.taux_annulation).toMatchObject({ valeur: 0, etat: "ok", precedent: 100 });
    expect(k.ca_mensuel).toMatchObject({ valeur: 2000, etat: "ok", precedent: 1000, unite: "DA" });
    expect(k.taux_encaissement).toMatchObject({ valeur: 100, etat: "ok", precedent: 0 });
    expect(k.taux_conversion).toMatchObject({ valeur: null, etat: "na" });
  });

  it("tendance sur 12 mois, mois vides à null / 0", () => {
    const r = calculerIndicateurs(donnees, "2026-09");
    expect(r.tendance).toHaveLength(12);
    expect(r.tendance[11]).toMatchObject({ mois: "2026-09", caHt: 2000, delaiMoyenJ: 3, tauxEncaissement: 100 });
    expect(r.tendance[10]).toMatchObject({ mois: "2026-08", caHt: 1000, tauxAnnulation: 100, tauxEncaissement: 0 });
    expect(r.tendance[0]).toEqual({
      mois: "2025-10",
      caHt: 0,
      caTtc: 0,
      delaiMoyenJ: null,
      tauxAnnulation: null,
      tauxEncaissement: null,
      tauxConversion: null,
    });
  });

  it("aucune donnée : aucune erreur, tout en na sauf le CA sans comparaison", () => {
    const r = calculerIndicateurs({ commandesEnCours: 0, production: [], receptions: [], ca: [], devisEnvoyes: [] }, "2026-01");
    expect(r.kpis.every((k) => k.etat === "na")).toBe(true);
    expect(r.tendance[0].mois).toBe("2025-02");
  });
});

describe("tableau de bord financier", () => {
  const src = (s: Partial<SourceLigneFinance>): SourceLigneFinance => ({
    commandeId: 1,
    numeroCommande: "01545/26",
    clientId: 3,
    clientNom: "Émballages Sétif",
    statut: STATUTS.EN_PRODUCTION,
    avecFacture: false,
    dateCommande: "2026-09-01T10:00:00Z",
    prix: 10000,
    verse: 3000,
    devisMontant: 10000,
    acomptePct: 30,
    factureNumero: null,
    ...s,
  });

  it("ligne : acompte, solde dû, statut financier, facture", () => {
    expect(ligneTableauFinance(src({}))).toMatchObject({
      devisTtc: 10000,
      acompteAttendu: 3000,
      verse: 3000,
      soldeDu: 7000,
      statutFinancier: SF.ACOMPTE,
      facture: null,
      dateCommande: "2026-09-01T10:00:00.000Z",
    });
    const f = ligneTableauFinance(src({ avecFacture: true, statut: STATUTS.LIVREE, factureNumero: "FAC 00012/26" }));
    expect(f).toMatchObject({ statutFinancier: SF.FACTUREE, facture: "FAC 00012/26" });
  });

  it("avant confirmation rien n'est dû ; trop-perçu : solde 0 ; sans devis accepté : null", () => {
    expect(ligneTableauFinance(src({ statut: STATUTS.DEVIS_ENVOYE, verse: 0 })).soldeDu).toBe(0);
    expect(ligneTableauFinance(src({ statut: STATUTS.LIVREE, verse: 12000 })).soldeDu).toBe(0);
    expect(ligneTableauFinance(src({ devisMontant: null, acomptePct: 0 }))).toMatchObject({ devisTtc: null, acompteAttendu: 0 });
  });

  it("filtres (statut, ouvertes, client, recherche sans accents) et totaux", () => {
    const lignes = [
      ligneTableauFinance(src({})),
      ligneTableauFinance(src({ commandeId: 2, numeroCommande: "01546/26", statut: STATUTS.CLOTUREE, verse: 10000 })),
      ligneTableauFinance(src({ commandeId: 3, numeroCommande: "01547/26", clientId: 4, clientNom: "Carton Oran", verse: 0 })),
    ];
    expect(filtrerTableauFinance(lignes, {}).length).toBe(3);
    expect(filtrerTableauFinance(lignes, { statut: FILTRE_OUVERTES }).map((l) => l.commandeId)).toEqual([1, 3]);
    expect(filtrerTableauFinance(lignes, { statut: SF.EN_ATTENTE_REGLEMENT }).map((l) => l.commandeId)).toEqual([3]);
    expect(filtrerTableauFinance(lignes, { clientId: 4 }).map((l) => l.commandeId)).toEqual([3]);
    expect(filtrerTableauFinance(lignes, { q: "emballages setif" }).map((l) => l.commandeId)).toEqual([1, 2]);
    expect(filtrerTableauFinance(lignes, { q: "01547" }).map((l) => l.commandeId)).toEqual([3]);
    expect(totauxTableauFinance(lignes)).toEqual({ nb: 3, devisTtc: 30000, acompteAttendu: 9000, verse: 13000, soldeDu: 17000 });
    expect(totauxTableauFinance([])).toEqual({ nb: 0, devisTtc: 0, acompteAttendu: 0, verse: 0, soldeDu: 0 });
  });
});
