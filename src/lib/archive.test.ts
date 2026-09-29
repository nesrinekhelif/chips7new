import { describe, expect, it } from "vitest";
import { bilanArchive, piecesArchive, type SourceArchive } from "./archive";

function source(p: Partial<SourceArchive> = {}): SourceArchive {
  return {
    commandeId: 7,
    etape: 1,
    origine: "APP",
    modeReception: null,
    preuveConfirmation: null,
    preuveLivraison: null,
    dateFinProduction: null,
    controleQualiteLe: null,
    controleQualitePar: null,
    fichiers: [],
    devisAccepte: null,
    opActif: null,
    ...p,
  };
}

const parCle = (src: SourceArchive) => Object.fromEntries(piecesArchive(src).map((p) => [p.cle, p]));

/** Commande livrée par livreur avec toutes les pièces. */
const complete = source({
  etape: 11,
  modeReception: "LIVRAISON",
  preuveConfirmation: "Capture WhatsApp",
  dateFinProduction: new Date(2026, 8, 10, 12),
  controleQualiteLe: new Date(2026, 8, 10, 12),
  controleQualitePar: "Karim",
  fichiers: [
    { id: 4, type: "PREUVE_LIVRAISON", nom: "photo.jpg" },
    { id: 3, type: "BL_SIGNE", nom: "bl.pdf" },
    { id: 2, type: "TRACE_CLIENT", nom: "trace-v2.dxf" },
    { id: 1, type: "TRACE_CLIENT", nom: "trace.dxf" },
  ],
  devisAccepte: { id: 12, numero: "DEV 01545/26", validePar: "Gérant" },
  opActif: { id: 30, numero: "OP 01545/26" },
});

describe("piecesArchive", () => {
  it("renvoie les 8 pièces dans l'ordre de la procédure", () => {
    expect(piecesArchive(source()).map((p) => p.cle)).toEqual([
      "reception",
      "trace",
      "devis",
      "confirmation",
      "op",
      "fin_production",
      "bl_signe",
      "preuve_livraison",
    ]);
  });

  it("à la réception : seule la fiche de réception est requise (et présente)", () => {
    const pieces = piecesArchive(source());
    expect(pieces.filter((p) => p.requise).map((p) => p.cle)).toEqual(["reception"]);
    expect(pieces[0]).toMatchObject({ presente: true, lien: "/app/imprimer/reception/7" });
    expect(bilanArchive(pieces)).toEqual({ completes: 1, requises: 1 });
  });

  it("confirmée (étape 5) : devis et preuve de confirmation requis, pas encore l'OP", () => {
    const p = parCle(source({ etape: 5 }));
    expect(p.devis.requise).toBe(true);
    expect(p.confirmation.requise).toBe(true);
    expect(p.op.requise).toBe(false);
    expect(p.trace.requise).toBe(false);
  });

  it("en production (étape 6) : tracé et OP requis ; fin de production à partir de l'étape 7", () => {
    expect(parCle(source({ etape: 6 })).op.requise).toBe(true);
    expect(parCle(source({ etape: 6 })).trace.requise).toBe(true);
    expect(parCle(source({ etape: 6 })).fin_production.requise).toBe(false);
    expect(parCle(source({ etape: 7 })).fin_production.requise).toBe(true);
  });

  it("dossier complet d'une commande livrée par livreur", () => {
    const pieces = piecesArchive(complete);
    expect(pieces.every((p) => p.requise && p.presente)).toBe(true);
    expect(bilanArchive(pieces)).toEqual({ completes: 8, requises: 8 });
    const p = parCle(complete);
    expect(p.devis).toMatchObject({ lien: "/app/imprimer/devis/12", detail: "DEV 01545/26 — validé par Gérant" });
    expect(p.op).toMatchObject({ lien: "/app/imprimer/document/30", detail: "OP 01545/26" });
    expect(p.fin_production).toMatchObject({
      lien: "/app/imprimer/fin-production/7",
      detail: "Contrôle qualité le 10/09/2026 par Karim",
    });
    // Fichier le plus récent, et le nombre d'autres
    expect(p.trace).toMatchObject({ fichierId: 2, detail: "trace-v2.dxf (+ 1 autre)" });
    expect(p.bl_signe).toMatchObject({ fichierId: 3, detail: "bl.pdf" });
    expect(p.confirmation).toMatchObject({ detail: "Capture WhatsApp" });
    expect(p.confirmation.fichierId).toBeUndefined();
  });

  it("tracé converti accepté ; preuve de confirmation par fichier", () => {
    const p = parCle(
      source({
        etape: 6,
        fichiers: [
          { id: 9, type: "TRACE_CONVERTI", nom: "converti.dxf" },
          { id: 8, type: "PREUVE_CONFIRMATION", nom: "capture.png" },
        ],
      })
    );
    expect(p.trace).toMatchObject({ presente: true, fichierId: 9 });
    expect(p.confirmation).toMatchObject({ presente: true, fichierId: 8, detail: "capture.png" });
  });

  it("retrait client : la preuve de livraison n'est pas requise", () => {
    const p = parCle(source({ etape: 11, modeReception: "RETRAIT" }));
    expect(p.preuve_livraison).toMatchObject({ requise: false, presente: false, detail: "Retrait client : non applicable" });
    expect(p.bl_signe.requise).toBe(true);
  });

  it("livraison : preuve texte acceptée", () => {
    const p = parCle(source({ etape: 12, modeReception: "LIVRAISON", preuveLivraison: "Accusé livreur" }));
    expect(p.preuve_livraison).toMatchObject({ requise: true, presente: true, detail: "Accusé livreur" });
  });

  it("fin de production incomplète sans contrôle qualité", () => {
    const p = parCle(source({ etape: 7, dateFinProduction: new Date() }));
    expect(p.fin_production).toMatchObject({ requise: true, presente: false });
    expect(p.fin_production.lien).toBeUndefined();
  });

  it("commande importée : seules les pièces présentes comptent", () => {
    const pieces = piecesArchive(
      source({ etape: 12, origine: "IMPORT", fichiers: [{ id: 1, type: "BL_SIGNE", nom: "bl.pdf" }] })
    );
    expect(pieces.filter((p) => p.requise).map((p) => p.cle)).toEqual(["reception", "bl_signe"]);
    expect(bilanArchive(pieces)).toEqual({ completes: 2, requises: 2 });
  });

  it("commande annulée (étape 0) : rien d'autre que la réception n'est exigé", () => {
    expect(bilanArchive(piecesArchive(source({ etape: 0 })))).toEqual({ completes: 1, requises: 1 });
  });

  it("pièces manquantes comptées dans le bilan", () => {
    expect(bilanArchive(piecesArchive(source({ etape: 11, modeReception: "LIVRAISON" })))).toEqual({
      completes: 1,
      requises: 8,
    });
  });
});
