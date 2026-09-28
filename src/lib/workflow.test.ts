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
import { DEVIS } from "./devis";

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
    devisStatut: null,
    devisMontant: 0,
    devisNbLignes: 0,
    ...p,
  };
}

function action(id: string) {
  const a = getAction(id);
  if (!a) throw new Error(`action ${id} inconnue`);
  return a;
}

/** Applique une action comme le fait l'API : statut + effets commande + effets devis. */
function appliquer(d: Dossier, id: string, s: Saisie = {}): Dossier {
  const a = action(id);
  const r = verifier(a, d, s);
  expect(r.erreurs).toEqual([]);
  const ctx = { maintenant: T, par: "test" };
  const effets = a.effets?.(d, s, ctx) ?? {};
  const effetsDevis = a.effetsDevis?.(d, s, ctx) ?? {};
  const suivant: Dossier = { ...d, statut: statutCible(a, s) ?? d.statut };
  for (const [k, v] of Object.entries(effets)) {
    if (k === "prixChip7") suivant.prix = Number(v);
    else (suivant as unknown as Record<string, unknown>)[k] = v;
  }
  if (typeof effetsDevis.statut === "string") suivant.devisStatut = effetsDevis.statut;
  // Nouvelle version : copie (mêmes lignes et montant) au statut Brouillon
  if (a.nouvelleVersionDevis) suivant.devisStatut = DEVIS.BROUILLON;
  return suivant;
}

/** Dossier « Reçue » avec un devis brouillon prêt à soumettre. */
const avecDevis = (p: Partial<Dossier> = {}) =>
  dossier({ devisStatut: DEVIS.BROUILLON, devisMontant: 3500, devisNbLignes: 2, devisDelaiProductionJ: 5, ...p });

describe("définition des actions", () => {
  it("chaque action a des identifiants uniques et au moins un rôle", () => {
    const ids = ACTIONS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of ACTIONS) expect(a.roles.length).toBeGreaterThan(0);
  });
});

describe("parcours complet — cas A, retrait client", () => {
  it("va de la réception à la clôture", () => {
    let d = avecDevis();
    expect(etapeCourante(d)).toBe(1);
    d = appliquer(d, "accuser_reception", { canal: "WhatsApp" });
    expect(etapeCourante(d)).toBe(2);
    d = appliquer(d, "soumettre_devis");
    expect(d.devisStatut).toBe(DEVIS.SOUMIS);
    expect(etapeCourante(d)).toBe(2);
    d = appliquer(d, "valider_devis");
    expect(d.devisStatut).toBe(DEVIS.VALIDE);
    expect(d.prix).toBe(3500);
    expect(etapeCourante(d)).toBe(3);
    d = appliquer(d, "envoyer_devis", { canal: "Email" });
    expect(d.statut).toBe(STATUTS.DEVIS_ENVOYE);
    expect(d.devisStatut).toBe(DEVIS.ENVOYE);
    d = appliquer(d, "confirmer", { preuve: "Accord WhatsApp du 26/09" });
    expect(d.statut).toBe(STATUTS.CONFIRMEE);
    expect(d.devisStatut).toBe(DEVIS.ACCEPTE);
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

  it("interdit d'envoyer tant que le devis n'est pas au statut « Validé »", () => {
    const d = avecDevis({ devisStatut: DEVIS.SOUMIS, devisValideLe: T, prix: 3500 });
    expect(verifier(action("envoyer_devis"), d, { canal: "Email" }).ok).toBe(false);
    expect(verifier(action("envoyer_devis"), { ...d, devisStatut: DEVIS.VALIDE }, { canal: "Email" }).ok).toBe(true);
  });

  it("interdit de lancer la production sans tracé validé (plus de référence exigée)", () => {
    const r = verifier(action("lancer_production"), dossier({ statut: STATUTS.CONFIRMEE }), {});
    expect(r.ok).toBe(false);
    expect(r.erreurs).toHaveLength(1);
    const d = dossier({ statut: STATUTS.CONFIRMEE, traceValideLe: T });
    expect(verifier(action("lancer_production"), d, {}).ok).toBe(true);
  });

  it("cas B : exige la validation du tracé converti par le client", () => {
    const d = dossier({
      statut: STATUTS.CONFIRMEE,
      typeEntree: CAS_B,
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

describe("devis", () => {
  const ctx = { maintenant: T, par: "g" };

  it("pas encore de devis : aucune action de devis proposée", () => {
    const ids = actionsDisponibles(dossier()).map((a) => a.id);
    expect(ids).not.toContain("soumettre_devis");
    expect(ids).not.toContain("valider_devis");
  });

  it("soumission : client, au moins une ligne et montant > 0", () => {
    const r = verifier(action("soumettre_devis"), avecDevis({ clientId: null, devisNbLignes: 0, devisMontant: 0 }), {});
    expect(r.erreurs).toHaveLength(3);
    expect(verifier(action("soumettre_devis"), avecDevis(), {}).ok).toBe(true);
  });

  it("brouillon : soumettre ; soumis : valider ou ajuster (gérant)", () => {
    const brouillon = actionsDisponibles(avecDevis()).map((a) => a.id);
    expect(brouillon).toContain("soumettre_devis");
    expect(brouillon).not.toContain("valider_devis");
    const soumis = actionsDisponibles(avecDevis({ devisStatut: DEVIS.SOUMIS })).map((a) => a.id);
    expect(soumis).toEqual(expect.arrayContaining(["valider_devis", "ajuster_devis"]));
    expect(soumis).not.toContain("soumettre_devis");
    expect(peutAgir(action("soumettre_devis"), ["technique"], false)).toBe(true);
    expect(peutAgir(action("ajuster_devis"), ["technique"], false)).toBe(false);
  });

  it("ajustement : le devis repart en brouillon avec le motif", () => {
    const d = avecDevis({ devisStatut: DEVIS.SOUMIS });
    const a = action("ajuster_devis");
    expect(verifier(a, d, {}).ok).toBe(false);
    expect(a.effetsDevis?.(d, { motif: "Coefficient" }, ctx)).toEqual({
      statut: DEVIS.BROUILLON,
      motifAjustement: "Coefficient",
    });
    expect(appliquer(d, "ajuster_devis", { motif: "Coefficient" }).devisStatut).toBe(DEVIS.BROUILLON);
  });

  it("validation : le montant et le délai viennent du devis, plus de saisie", () => {
    const a = action("valider_devis");
    expect(a.champs ?? []).toHaveLength(0);
    expect(a.effets?.(avecDevis({ devisStatut: DEVIS.SOUMIS }), {}, ctx)).toEqual({
      prixChip7: 3500,
      delaiProductionJ: 5,
      devisValideLe: T,
      devisValidePar: "g",
    });
    expect(a.effetsDevis?.(avecDevis(), {}, ctx)).toEqual({ statut: DEVIS.VALIDE, dateValidationGerant: T, validePar: "g" });
  });

  it("cas B non converti : devis soumis comme estimation préliminaire", () => {
    const a = action("soumettre_devis");
    expect(a.effetsDevis?.(avecDevis({ typeEntree: CAS_B }), {}, ctx)).toMatchObject({ estimationPreliminaire: true });
    expect(a.effetsDevis?.(avecDevis({ typeEntree: CAS_B, traceValideLe: T }), {}, ctx)).toMatchObject({
      estimationPreliminaire: false,
    });
    expect(a.effetsDevis?.(avecDevis(), {}, ctx)).toMatchObject({ estimationPreliminaire: false });
  });

  it("cas B : la conversion du tracé est possible dès la réception", () => {
    const b = avecDevis({ typeEntree: CAS_B, nbFichiers: 1 });
    expect(actionsDisponibles(b).map((a) => a.id)).toContain("valider_trace");
    expect(appliquer(b, "valider_trace").traceValideLe).toBe(T);
    expect(actionsDisponibles(b).map((a) => a.id)).not.toContain("valider_trace_client");
    // Cas A : le tracé se valide après confirmation seulement
    expect(actionsDisponibles(avecDevis({ nbFichiers: 1 })).map((a) => a.id)).not.toContain("valider_trace");
  });

  it("la référence technique n'est plus une action de la procédure", () => {
    expect(getAction("definir_reference")).toBeUndefined();
  });
});

describe("branches retour", () => {
  it("négociation : retour à « Reçue », nouvelle version du devis à revalider", () => {
    expect(action("negocier").nouvelleVersionDevis).toBe(true);
    const d = appliquer(
      avecDevis({ statut: STATUTS.DEVIS_ENVOYE, devisStatut: DEVIS.ENVOYE, devisValideLe: T, prix: 100 }),
      "negocier",
      { motif: "Prix trop élevé" }
    );
    expect(d.statut).toBe(STATUTS.RECUE);
    expect(d.devisValideLe).toBeNull();
    expect(d.devisStatut).toBe(DEVIS.BROUILLON);
    expect(etapeCourante({ ...d, accuseEnvoyeLe: T })).toBe(2);
    expect(actionsDisponibles(d).map((a) => a.id)).toContain("soumettre_devis");
  });

  it("refus du client : devis refusé", () => {
    const r = action("refuser").effetsDevis?.(dossier(), { motif: "x" }, { maintenant: T, par: "a" });
    expect(r).toEqual({ statut: DEVIS.REFUSE, dateRefus: T });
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

describe("annulation par le gérant", () => {
  const ctx = { maintenant: T, par: "test" };

  it("passe un devis non accepté à Refusé", () => {
    for (const statut of [DEVIS.BROUILLON, DEVIS.SOUMIS, DEVIS.VALIDE, DEVIS.ENVOYE]) {
      expect(action("annuler").effetsDevis!(avecDevis({ devisStatut: statut }), { motif: "x" }, ctx)).toEqual({
        statut: DEVIS.REFUSE,
        dateRefus: T,
      });
    }
  });

  it("laisse un devis accepté tel quel (commande annulée en production)", () => {
    const d = avecDevis({ statut: STATUTS.EN_PRODUCTION, devisStatut: DEVIS.ACCEPTE });
    expect(action("annuler").effetsDevis!(d, { motif: "x" }, ctx)).toEqual({});
  });
});
