import { describe, expect, it } from "vitest";
import {
  ACTIONS,
  CAS_B,
  STATUTS,
  STATUTS_DUS,
  actionsDisponibles,
  etapeCourante,
  getAction,
  peutAgir,
  statutCible,
  verifier,
  type Dossier,
  type Saisie,
} from "./workflow";

const T = new Date("2026-09-26T10:00:00Z");

function dossier(p: Partial<Dossier> = {}): Dossier {
  return {
    statut: STATUTS.RECUE,
    origine: "APP",
    typeEntree: "TRACE_FOURNI",
    avecFacture: false,
    clientId: 1,
    prix: 0,
    reste: 0,
    reference: null,
    nbFichiers: 0,
    ...p,
  };
}

function action(id: string) {
  const a = getAction(id);
  if (!a) throw new Error(`action ${id} inconnue`);
  return a;
}

/** Applique une action comme le fait l'API : statut + effets. */
function appliquer(d: Dossier, id: string, s: Saisie = {}): Dossier {
  const a = action(id);
  const r = verifier(a, d, s);
  expect(r.erreurs).toEqual([]);
  const effets = a.effets?.(d, s, { maintenant: T, par: "test" }) ?? {};
  const suivant: Dossier = { ...d, statut: statutCible(a, s) ?? d.statut };
  for (const [k, v] of Object.entries(effets)) {
    if (k === "prixChip7") suivant.prix = Number(v);
    else if (k === "codeFichier") suivant.reference = v as string;
    else (suivant as unknown as Record<string, unknown>)[k] = v;
  }
  return suivant;
}

describe("définition des actions", () => {
  it("chaque action a des identifiants uniques et au moins un rôle", () => {
    const ids = ACTIONS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of ACTIONS) expect(a.roles.length).toBeGreaterThan(0);
  });
});

describe("parcours complet — cas A, retrait client", () => {
  it("va de la réception à la clôture", () => {
    let d = dossier();
    expect(etapeCourante(d)).toBe(1);
    d = appliquer(d, "accuser_reception", { canal: "WhatsApp" });
    expect(etapeCourante(d)).toBe(2);
    d = appliquer(d, "valider_devis", { montant: 3500 });
    expect(d.prix).toBe(3500);
    d = appliquer(d, "envoyer_devis", { canal: "Email" });
    expect(d.statut).toBe(STATUTS.DEVIS_ENVOYE);
    d = appliquer(d, "confirmer", { preuve: "Accord WhatsApp du 26/09" });
    expect(d.statut).toBe(STATUTS.CONFIRMEE);
    d = appliquer(d, "definir_reference", { reference: "F-1024" });
    d = { ...d, nbFichiers: 1 };
    d = appliquer(d, "valider_trace");
    d = appliquer(d, "lancer_production");
    expect(d.statut).toBe(STATUTS.EN_PRODUCTION);
    d = appliquer(d, "fin_production", { controle: true, identification: true });
    d = appliquer(d, "receptionner", { verification: true });
    expect(d.statut).toBe(STATUTS.PRETE_LIVRAISON);
    d = appliquer(d, "emettre_bl", { mode: "RETRAIT" });
    expect(d.statut).toBe(STATUTS.BL_EMIS);
    d = appliquer(d, "remettre_client", { recuPar: "M. Client", blSigne: true });
    expect(d.statut).toBe(STATUTS.LIVREE);
    d = { ...d, reste: 0 };
    d = appliquer(d, "cloturer");
    expect(d.statut).toBe(STATUTS.CLOTUREE);
    expect(etapeCourante(d)).toBe(12);
  });
});

describe("conditions bloquantes", () => {
  it("interdit d'envoyer un devis non validé par le gérant", () => {
    const r = verifier(action("envoyer_devis"), dossier({ prix: 1000 }), { canal: "Email" });
    expect(r.ok).toBe(false);
    expect(r.erreurs.join()).toContain("Devis validé par le gérant");
  });

  it("interdit de lancer la production sans référence ni tracé validé", () => {
    const r = verifier(action("lancer_production"), dossier({ statut: STATUTS.CONFIRMEE }), {});
    expect(r.ok).toBe(false);
    expect(r.erreurs).toHaveLength(2);
  });

  it("cas B : exige la validation du tracé converti par le client", () => {
    const d = dossier({
      statut: STATUTS.CONFIRMEE,
      typeEntree: CAS_B,
      reference: "F-1",
      traceValideLe: T,
    });
    expect(verifier(action("lancer_production"), d, {}).ok).toBe(false);
    expect(verifier(action("lancer_production"), { ...d, traceValideClientLe: T }, {}).ok).toBe(true);
    expect(actionsDisponibles({ ...d, typeEntree: "TRACE_FOURNI" }).map((a) => a.id)).not.toContain(
      "valider_trace_client"
    );
  });

  it("ne réceptionne pas une forme sans contrôle qualité", () => {
    const r = verifier(action("receptionner"), dossier({ statut: STATUTS.EN_PRODUCTION }), { verification: true });
    expect(r.ok).toBe(false);
  });

  it("ne livre pas sans bon de livraison signé", () => {
    const d = dossier({ statut: STATUTS.BL_EMIS, modeReception: "RETRAIT" });
    expect(verifier(action("remettre_client"), d, { recuPar: "X" }).ok).toBe(false);
  });

  it("n'autorise le retrait que si le mode est retrait", () => {
    const d = dossier({ statut: STATUTS.BL_EMIS, modeReception: "LIVRAISON" });
    const ids = actionsDisponibles(d).map((a) => a.id);
    expect(ids).toContain("expedier");
    expect(ids).not.toContain("remettre_client");
  });

  it("règle d'or : pas de clôture tant que le solde n'est pas encaissé", () => {
    const d = dossier({
      statut: STATUTS.LIVREE,
      blSigneLe: T,
      reference: "F-1",
      nbFichiers: 1,
      reste: 1200,
    });
    expect(verifier(action("cloturer"), d, {}).ok).toBe(false);
    expect(verifier(action("cloturer"), { ...d, reste: 0 }, {}).ok).toBe(true);
  });

  it("les commandes importées sont clôturables sans BL ni tracé", () => {
    const d = dossier({ statut: STATUTS.LIVREE, origine: "IMPORT", reste: 0 });
    expect(verifier(action("cloturer"), d, {}).ok).toBe(true);
  });

  it("refuse un départ depuis un mauvais statut", () => {
    expect(verifier(action("confirmer"), dossier(), { preuve: "x" }).ok).toBe(false);
  });

  it("exige les champs obligatoires", () => {
    const r = verifier(action("refuser"), dossier({ statut: STATUTS.DEVIS_ENVOYE }), {});
    expect(r.erreurs.join()).toContain("Motif");
  });
});

describe("branches retour", () => {
  it("négociation : retour à « Reçue » avec devis à revalider", () => {
    const d = appliquer(
      dossier({ statut: STATUTS.DEVIS_ENVOYE, devisValideLe: T, prix: 100 }),
      "negocier",
      { motif: "Prix trop élevé" }
    );
    expect(d.statut).toBe(STATUTS.RECUE);
    expect(d.devisValideLe).toBeNull();
  });

  it("échec de livraison : retour à « BL émis »", () => {
    const d = appliquer(dossier({ statut: STATUTS.EXPEDIEE, modeReception: "LIVRAISON" }), "echec_livraison", {
      motif: "Client absent",
    });
    expect(d.statut).toBe(STATUTS.BL_EMIS);
  });

  it("forcer : lit le statut cible dans la saisie", () => {
    const a = action("forcer");
    expect(statutCible(a, { statut: STATUTS.LIVREE })).toBe(STATUTS.LIVREE);
    expect(verifier(a, dossier(), { statut: "Inconnu", motif: "x" }).ok).toBe(false);
  });
});

describe("rôles (RACI)", () => {
  it("seul le gérant valide le devis", () => {
    expect(peutAgir(action("valider_devis"), ["administration"], false)).toBe(false);
    expect(peutAgir(action("valider_devis"), ["gerant"], false)).toBe(true);
  });

  it("plusieurs rôles se cumulent, l'administrateur peut tout", () => {
    expect(peutAgir(action("cloturer"), ["administration", "finance"], false)).toBe(true);
    expect(peutAgir(action("lancer_production"), [], true)).toBe(true);
  });
});

describe("STATUTS_DUS", () => {
  it("contient Confirmée et tous les statuts suivants jusqu'à la clôture", () => {
    expect(STATUTS_DUS).toEqual([
      STATUTS.CONFIRMEE,
      STATUTS.EN_PRODUCTION,
      STATUTS.PRETE_LIVRAISON,
      STATUTS.BL_EMIS,
      STATUTS.EXPEDIEE,
      STATUTS.LIVREE,
      STATUTS.CLOTUREE,
    ]);
  });

  it("exclut les devis non acceptés et les commandes annulées", () => {
    expect(STATUTS_DUS).not.toContain(STATUTS.RECUE);
    expect(STATUTS_DUS).not.toContain(STATUTS.DEVIS_ENVOYE);
    expect(STATUTS_DUS).not.toContain(STATUTS.ANNULEE);
  });
});
