import { describe, expect, it } from "vitest";
import {
  aUnTrace,
  clientsDesTraces,
  commentaireRecommande,
  copiesPrevues,
  donneesRecommande,
  extension,
  filtrerTraces,
  grouperParClient,
  trierTraces,
  typeDansRecommande,
  type CommandeOrigine,
  type FichierSource,
  type TraceCommande,
} from "./traces";
import { STATUTS } from "./workflow";

const fichier = (id: number, type: string, p: Partial<FichierSource> = {}): FichierSource => ({
  id,
  nomOriginal: `f${id}.pdf`,
  cleStockage: `commandes/3/100-${id}.pdf`,
  taille: 1000 + id,
  contentType: "application/pdf",
  type,
  ...p,
});

describe("aUnTrace / typeDansRecommande", () => {
  it("exige un tracé client ou converti (le fichier machine seul ne suffit pas)", () => {
    expect(aUnTrace([{ type: "TRACE_CLIENT" }])).toBe(true);
    expect(aUnTrace([{ type: "AUTRE" }, { type: "TRACE_CONVERTI" }])).toBe(true);
    expect(aUnTrace([{ type: "FICHIER_MACHINE" }, { type: "MODELE" }])).toBe(false);
    expect(aUnTrace([{ type: null }, {}])).toBe(false);
    expect(aUnTrace([])).toBe(false);
  });

  it("reclasse le tracé converti en tracé client, garde les autres types", () => {
    expect(typeDansRecommande("TRACE_CONVERTI")).toBe("TRACE_CLIENT");
    expect(typeDansRecommande("TRACE_CLIENT")).toBe("TRACE_CLIENT");
    expect(typeDansRecommande("FICHIER_MACHINE")).toBe("FICHIER_MACHINE");
  });
});

describe("copiesPrevues", () => {
  const destination = {
    commandeId: 99,
    numeroCommande: "C99/2026",
    dateCommande: "2026-12-13",
    clientId: 4,
    clientNom: "SARL Emballage",
    clientSlug: "sarl-emballage",
  };
  const sources = [
    fichier(1, "MODELE"),
    fichier(2, "TRACE_CONVERTI", { cleStockage: "commandes/3/200-x.DXF", nomOriginal: "boite.dxf" }),
    fichier(3, "BL_SIGNE"),
    fichier(4, "FICHIER_MACHINE", { cleStockage: "commandes/3/sans-extension", nomOriginal: "prog.cf2" }),
    fichier(5, "TRACE_CLIENT", { taille: BigInt(42), contentType: null }),
    fichier(6, "PREUVE_CONFIRMATION"),
  ];

  it("ne copie que les tracés et fichiers machine, vers <client>/<date>/<commande>/…", () => {
    const copies = copiesPrevues(sources, destination, (i) => `s${i}`);
    expect(copies.map((c) => c.sourceId)).toEqual([2, 4, 5]);
    expect(copies.map((c) => c.destKey)).toEqual([
      "sarl-emballage-4/2026-12-13/c99-2026/boite-s0.dxf",
      "sarl-emballage-4/2026-12-13/c99-2026/prog-s1.cf2",
      "sarl-emballage-4/2026-12-13/c99-2026/f5-s2.pdf",
    ]);
  });

  it("reclasse TRACE_CONVERTI en TRACE_CLIENT et reprend nom, taille, type MIME", () => {
    const [converti, machine, client] = copiesPrevues(sources, destination, (i) => `s${i}`);
    expect(converti).toMatchObject({
      sourceKey: "commandes/3/200-x.DXF",
      nomOriginal: "boite.dxf",
      type: "TRACE_CLIENT",
      taille: BigInt(1002),
      contentType: "application/pdf",
    });
    expect(machine.type).toBe("FICHIER_MACHINE");
    expect(client).toMatchObject({ type: "TRACE_CLIENT", taille: BigInt(42), contentType: null });
  });

  it("aucun fichier à copier : liste vide", () => {
    expect(copiesPrevues([fichier(1, "AUTRE")], destination, () => "x")).toEqual([]);
  });
});

describe("extension", () => {
  it("clé de stockage, puis nom d'origine, puis « dat »", () => {
    expect(extension({ cleStockage: "a/b/c.PDF", nomOriginal: "x.dxf" })).toBe("pdf");
    expect(extension({ cleStockage: "a/b/c", nomOriginal: "x.dxf" })).toBe("dxf");
    expect(extension({ cleStockage: "a/b/c.", nomOriginal: ".profil" })).toBe("dat");
  });
});

describe("donneesRecommande", () => {
  const origine: CommandeOrigine = {
    id: 12,
    numeroCommande: "01545/26",
    clientId: 4,
    nomFichier: "Boîte pizza 30",
    typeCarton: "Micro-cannelure",
    typeMachine: "Bobst",
    longueurMm: 300,
    largeurMm: 250,
    surfaceM2: 0.075,
    metrageCoupantMm: 1200,
    metrageRainantMm: 800,
    metragePerforantMm: 10,
    metrageMousseNoireMm: 20,
    metrageMousseMm: 30,
    effetMiroir: true,
    largeurContourMm: 15,
    quantite: 2,
    avecFacture: true,
  };
  const maintenant = new Date("2026-09-30T10:00:00Z");

  it("recopie les caractéristiques et pose statut Reçue, cas A, origine APP, lien d'origine", () => {
    const d = donneesRecommande(origine, {
      canalReception: " WhatsApp ",
      par: "Samia",
      maintenant,
      avecFichiers: true,
    });
    expect(d).toEqual({
      clientId: 4,
      commandeOrigineId: 12,
      dateCommande: maintenant,
      statut: STATUTS.RECUE,
      origine: "APP",
      typeEntree: "TRACE_FOURNI",
      canalReception: "WhatsApp",
      recuPar: "Samia",
      saisiPar: "Samia",
      fichierRecu: true,
      nomFichier: "Boîte pizza 30",
      typeCarton: "Micro-cannelure",
      typeMachine: "Bobst",
      longueurMm: 300,
      largeurMm: 250,
      surfaceM2: 0.075,
      metrageCoupantMm: 1200,
      metrageRainantMm: 800,
      metragePerforantMm: 10,
      metrageMousseNoireMm: 20,
      metrageMousseMm: 30,
      effetMiroir: true,
      largeurContourMm: 15,
      quantite: 2,
      avecFacture: true,
    });
    // Le prix n'est pas repris : le devis est refait
    expect(d).not.toHaveProperty("prixChip7");
  });

  it("canal vide → null ; quantité au moins 1 ; utilisateur inconnu", () => {
    const d = donneesRecommande(
      { ...origine, quantite: 0, clientId: null },
      { canalReception: "  ", par: null, maintenant, avecFichiers: false }
    );
    expect(d).toMatchObject({ canalReception: null, quantite: 1, clientId: null, recuPar: null, fichierRecu: false });
  });

  it("commentaire d'historique", () => {
    expect(commentaireRecommande("01545/26")).toBe("Recommande de 01545/26");
    expect(commentaireRecommande("01545/26", "Email")).toBe("Recommande de 01545/26 (Email)");
  });
});

describe("base de tracés", () => {
  const ligne = (p: Partial<TraceCommande>): TraceCommande => ({
    commandeId: 1,
    numeroCommande: "00001/26",
    clientId: 1,
    clientNom: "Alpha",
    dateCommande: "2026-01-10T00:00:00.000Z",
    designation: "Boîte",
    longueurMm: null,
    largeurMm: null,
    typeCarton: null,
    typeMachine: null,
    statut: STATUTS.CLOTUREE,
    nbRecommandes: 0,
    origine: null,
    recommandable: true,
    fichiers: [],
    ...p,
  });

  const lignes = [
    ligne({ commandeId: 1, clientId: 2, clientNom: "Béta", dateCommande: "2026-02-01T00:00:00Z" }),
    ligne({ commandeId: 2, clientId: null, clientNom: null }),
    ligne({
      commandeId: 3,
      clientId: 1,
      clientNom: "alpha",
      dateCommande: "2026-01-01T00:00:00Z",
      designation: "Étui crème",
    }),
    ligne({
      commandeId: 4,
      clientId: 1,
      clientNom: "alpha",
      dateCommande: "2026-03-01T00:00:00Z",
      typeCarton: "Kraft",
    }),
    ligne({
      commandeId: 5,
      clientId: 2,
      clientNom: "Béta",
      dateCommande: "2026-05-01T00:00:00Z",
      numeroCommande: "01545/26",
      fichiers: [{ id: 9, nom: "plan-special.dxf", type: "TRACE_CLIENT", taille: 1, deposeLe: "2026-05-01" }],
    }),
  ];

  it("tri par client (sans client en dernier) puis date décroissante", () => {
    expect(trierTraces(lignes).map((l) => l.commandeId)).toEqual([4, 3, 5, 1, 2]);
  });

  it("homonymes : regroupés par identifiant", () => {
    const h = [
      ligne({ commandeId: 1, clientId: 8, clientNom: "Gamma", dateCommande: "2026-01-01T00:00:00Z" }),
      ligne({ commandeId: 2, clientId: 7, clientNom: "Gamma", dateCommande: "2026-02-01T00:00:00Z" }),
      ligne({ commandeId: 3, clientId: 8, clientNom: "Gamma", dateCommande: "2026-03-01T00:00:00Z" }),
    ];
    const groupes = grouperParClient(trierTraces(h));
    expect(groupes.map((g) => [g.clientId, g.commandes.map((c) => c.commandeId)])).toEqual([
      [7, [2]],
      [8, [3, 1]],
    ]);
  });

  it("filtre client et recherche (accents et casse ignorés, noms de fichier compris)", () => {
    expect(filtrerTraces(lignes, { client: 1 }).map((l) => l.commandeId)).toEqual([3, 4]);
    expect(filtrerTraces(lignes, { q: "etui" }).map((l) => l.commandeId)).toEqual([3]);
    expect(filtrerTraces(lignes, { q: "BETA" }).map((l) => l.commandeId)).toEqual([1, 5]);
    expect(filtrerTraces(lignes, { q: "special" }).map((l) => l.commandeId)).toEqual([5]);
    expect(filtrerTraces(lignes, { q: "01545" }).map((l) => l.commandeId)).toEqual([5]);
    expect(filtrerTraces(lignes, { q: "kraft", client: 2 })).toEqual([]);
    expect(filtrerTraces(lignes, { q: "  ", client: null })).toHaveLength(5);
  });

  it("groupes par client et liste des clients du filtre", () => {
    const groupes = grouperParClient(trierTraces(lignes));
    expect(groupes.map((g) => [g.clientNom, g.commandes.length])).toEqual([
      ["alpha", 2],
      ["Béta", 2],
      ["Sans client", 1],
    ]);
    expect(clientsDesTraces(lignes)).toEqual([
      { id: 1, nom: "alpha" },
      { id: 2, nom: "Béta" },
    ]);
  });
});
