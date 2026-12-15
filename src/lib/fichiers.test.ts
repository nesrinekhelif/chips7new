import { describe, expect, it } from "vitest";
import {
  cleStockageCommande,
  dossierStockageCommande,
  estTypeFichier,
  libelleTypeFichier,
  nomSansExtension,
} from "./fichiers";

describe("types de fichier", () => {
  it("reconnaît les types valides et renvoie le libellé", () => {
    expect(estTypeFichier("TRACE_CLIENT")).toBe(true);
    expect(estTypeFichier("INCONNU")).toBe(false);
    expect(libelleTypeFichier("TRACE_CLIENT")).toBe("Tracé fourni par le client");
    expect(libelleTypeFichier("PERSO")).toBe("PERSO");
    expect(libelleTypeFichier(null)).toBe("Autre");
  });
});

describe("nomSansExtension", () => {
  it("retire l'extension et les chemins éventuels", () => {
    expect(nomSansExtension("forme-123.dxf")).toBe("forme-123");
    expect(nomSansExtension("dossier/Boîte v2.PDF")).toBe("Boîte v2");
    expect(nomSansExtension("sans_extension")).toBe("sans_extension");
    expect(nomSansExtension(".cache")).toBe(".cache");
  });
});

describe("dossierStockageCommande et cleStockageCommande", () => {
  it("organise en client / date / commande sans slash interne", () => {
    expect(
      dossierStockageCommande({
        commandeId: 12,
        numeroCommande: "01545/26",
        dateCommande: new Date("2026-12-13T10:00:00Z"),
        clientId: 4,
        clientNom: "SARL Émballage & Co",
      })
    ).toBe("sarl-emballage-co-4/2026-12-13/01545-26");
  });

  it("gère client absent, nom sans alphanumérique, date invalide et numéro absent", () => {
    expect(
      dossierStockageCommande({
        commandeId: 7,
        dateCommande: "invalide",
      })
    ).toBe("sans-client/date-inconnue/commande-7");

    expect(
      dossierStockageCommande({
        commandeId: 8,
        numeroCommande: "C08/26",
        dateCommande: "2026-09-30T12:00:00Z",
        clientId: 9,
        clientNom: "---",
      })
    ).toBe("client-9/2026-09-30/c08-26");

    expect(
      dossierStockageCommande({
        commandeId: 10,
        numeroCommande: "00010/26",
        dateCommande: "2026-09-30",
        clientNom: "Client Externe",
      })
    ).toBe("client-externe/2026-09-30/00010-26");
  });

  it("utilise le slug figé du client : un renommage ne change pas le dossier", () => {
    expect(
      dossierStockageCommande({
        commandeId: 11,
        numeroCommande: "C11/2026",
        dateCommande: "2026-10-01",
        clientId: 4,
        clientNom: "Nouveau nom du client",
        clientSlug: "sarl-emballage-co",
      })
    ).toBe("sarl-emballage-co-4/2026-10-01/c11-2026");
  });

  it("construit la clé complète avec nom de base et extension propres", () => {
    expect(
      cleStockageCommande(
        {
          commandeId: 12,
          numeroCommande: "01545/26",
          dateCommande: "2026-12-13",
          clientId: 4,
          clientNom: "SARL Emballage",
        },
        "1700000-abc",
        "DXF",
        "Boîte Pizza 30"
      )
    ).toBe("sarl-emballage-4/2026-12-13/01545-26/boite-pizza-30-1700000-abc.dxf");

    expect(cleStockageCommande({ commandeId: 1, dateCommande: "2026-12-13" }, "1700000-xyz", "---", "...")).toBe(
      "sans-client/2026-12-13/commande-1/1700000-xyz.dat"
    );
  });
});
