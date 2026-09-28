import { describe, expect, it } from "vitest";
import {
  instantane,
  instantaneBL,
  instantaneOP,
  numeroDocumentVersion,
  prochaineVersion,
  versDocumentDTO,
  versTentativeDTO,
  type SourceDocument,
} from "./documents";
import { estTypeFichier, libelleTypeFichier, TYPES_FICHIER } from "./fichiers";

const T = new Date("2026-09-29T08:30:00Z");

const source = (p: Partial<SourceDocument> = {}): SourceDocument => ({
  numeroCommande: "01545/26",
  nomFichier: "Boîte pizza 33",
  typeEntree: "TRACE_FOURNI",
  quantite: 2,
  typeMachine: "Bobst",
  typeCarton: "Micro-cannelure",
  typeLame: "Lame 23,8 mm",
  matiereSupport: "Bois 18 mm",
  effetMiroir: false,
  largeurContourMm: 10,
  longueurMm: 700,
  largeurMm: 500,
  surfaceM2: 0.35,
  metrageCoupantMm: 3200,
  metrageRainantMm: 1200,
  metragePerforantMm: 0,
  metrageMousseNoireMm: 400,
  metrageMousseMm: 0,
  delaiProductionJ: 5,
  observation: null,
  modeReception: "LIVRAISON",
  adresseLivraison: "Zone industrielle, Oran",
  client: { nom: "Cartonnerie X", telephone: "0550 00 00 00", adresse: "Rue 1, Oran" },
  fichierMachine: "pizza33.dxf",
  numeroDevisAccepte: "DEV 01545/26 v2",
  ...p,
});

describe("numéros", () => {
  it("reprend le code commande, version affichée à partir de 2", () => {
    expect(numeroDocumentVersion("OP", "01545/26", 1)).toBe("OP 01545/26");
    expect(numeroDocumentVersion("BL", "01545/26")).toBe("BL 01545/26");
    expect(numeroDocumentVersion("OP", "01545/26", 2)).toBe("OP 01545/26 v2");
  });

  it("version suivante par type, annulées comprises", () => {
    const docs = [
      { type: "OP", version: 1 },
      { type: "OP", version: 2 },
      { type: "BL", version: 1 },
    ];
    expect(prochaineVersion(docs, "OP")).toBe(3);
    expect(prochaineVersion(docs, "BL")).toBe(2);
    expect(prochaineVersion([], "BL")).toBe(1);
  });
});

describe("instantanés", () => {
  const em = { numero: "OP 01545/26", le: T, par: "Tech" };

  it("OP : spécifications de production", () => {
    const op = instantaneOP(source(), em);
    expect(op).toMatchObject({
      numero: "OP 01545/26",
      codeCommande: "01545/26",
      dateLancement: T.toISOString(),
      lancePar: "Tech",
      client: { nom: "Cartonnerie X", telephone: "0550 00 00 00" },
      designation: "Boîte pizza 33",
      fichierMachine: "pizza33.dxf",
      dimensions: { longueurMm: 700, largeurMm: 500, surfaceM2: 0.35 },
      typeLame: "Lame 23,8 mm",
      matiereSupport: "Bois 18 mm",
      metrages: { coupantMm: 3200, rainantMm: 1200, perforantMm: 0, mousseNoireMm: 400, mousseMm: 0 },
      quantite: 2,
      delaiProductionJ: 5,
      casB: false,
    });
    expect(instantaneOP(source({ typeEntree: "MODELE_A_CONVERTIR" }), em).casB).toBe(true);
  });

  it("BL : références, client, identification = code commande", () => {
    const bl = instantaneBL(source(), { numero: "BL 01545/26", le: T, par: "Admin" });
    expect(bl).toEqual({
      numero: "BL 01545/26",
      codeCommande: "01545/26",
      numeroDevis: "DEV 01545/26 v2",
      dateEmission: T.toISOString(),
      emisPar: "Admin",
      client: { nom: "Cartonnerie X", adresse: "Rue 1, Oran", telephone: "0550 00 00 00" },
      adresseLivraison: "Zone industrielle, Oran",
      designation: "Boîte pizza 33",
      identification: "01545/26",
      quantite: 2,
      modeReception: "LIVRAISON",
    });
  });

  it("sans client ni devis accepté : champs nuls", () => {
    const bl = instantaneBL(source({ client: null, numeroDevisAccepte: null }), { numero: "BL x", le: T, par: null });
    expect(bl.client).toEqual({ nom: null, adresse: null, telephone: null });
    expect(bl.numeroDevis).toBeNull();
    expect(instantane("OP", source(), em)).toHaveProperty("dateLancement");
    expect(instantane("BL", source(), em)).toHaveProperty("dateEmission");
  });
});

describe("formats API", () => {
  it("document : actif si non annulé, dates ISO", () => {
    const base = {
      id: 1,
      type: "BL",
      numero: "BL 01545/26",
      version: 1,
      donnees: { numero: "BL 01545/26" },
      emisLe: T,
      emisPar: "Admin",
      annuleLe: null,
      motifAnnulation: null,
    };
    expect(versDocumentDTO(base)).toMatchObject({ actif: true, emisLe: T.toISOString(), annuleLe: null });
    expect(versDocumentDTO({ ...base, annuleLe: T, motifAnnulation: "Changement de mode de réception" })).toMatchObject({
      actif: false,
      annuleLe: T.toISOString(),
      motifAnnulation: "Changement de mode de réception",
    });
  });

  it("tentative : résultat nul tant qu'en cours", () => {
    const t = versTentativeDTO({
      id: 3,
      livreurNom: "Transports K",
      creneau: null,
      consignes: "Appeler",
      priseEnChargeLe: T,
      resultat: null,
      resultatLe: null,
      motif: null,
      recuParNom: null,
      saisiPar: "Admin",
    });
    expect(t).toEqual({
      id: 3,
      livreurNom: "Transports K",
      creneau: null,
      consignes: "Appeler",
      priseEnChargeLe: T.toISOString(),
      resultat: null,
      resultatLe: null,
      motif: null,
      recuParNom: null,
      saisiPar: "Admin",
    });
  });
});

describe("types de fichier", () => {
  it("liste fermée, AUTRE compris", () => {
    expect(TYPES_FICHIER).toContain("AUTRE");
    expect(estTypeFichier("BL_SIGNE")).toBe(true);
    expect(estTypeFichier("bl_signe")).toBe(false);
    expect(libelleTypeFichier("FICHIER_MACHINE")).toBe("Fichier de production — format machine");
    expect(libelleTypeFichier("INCONNU")).toBe("INCONNU");
  });
});
