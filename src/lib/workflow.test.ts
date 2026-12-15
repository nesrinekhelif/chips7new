import { describe, expect, it } from "vitest";
import {
  ACTIONS,
  CAS_B,
  STATUTS,
  STATUTS_DUS,
  actionsDisponibles,
  auStadeDevis,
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
    fichiers: {},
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

describe("auStadeDevis — un dossier devient commande à l'acceptation", () => {
  it("reçu ou devis envoyé : devis", () => {
    expect(auStadeDevis({ statut: STATUTS.RECUE })).toBe(true);
    expect(auStadeDevis({ statut: STATUTS.DEVIS_ENVOYE })).toBe(true);
  });
  it("confirmé et au-delà : commande", () => {
    expect(auStadeDevis({ statut: STATUTS.CONFIRMEE, dateConfirmation: T })).toBe(false);
    expect(auStadeDevis({ statut: STATUTS.CLOTUREE, dateConfirmation: T })).toBe(false);
  });
  it("annulé : devis refusé avant confirmation, commande après ; une annulée importée reste commande", () => {
    expect(auStadeDevis({ statut: STATUTS.ANNULEE, dateConfirmation: null })).toBe(true);
    expect(auStadeDevis({ statut: STATUTS.ANNULEE, dateConfirmation: T })).toBe(false);
    expect(auStadeDevis({ statut: STATUTS.ANNULEE, dateConfirmation: null, origine: "IMPORT" })).toBe(false);
  });
});

describe("définition des actions", () => {
  it("chaque action a des identifiants uniques et au moins un rôle (sauf deplacer)", () => {
    const ids = ACTIONS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Sauf le déplacement libre du pipeline : aucun rôle, réservé à l'administrateur
    for (const a of ACTIONS) if (a.id !== "deplacer") expect(a.roles.length).toBeGreaterThan(0);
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
    d = { ...d, nbFichiers: 1, fichiers: { TRACE_CLIENT: 1 } };
    d = appliquer(d, "valider_trace");
    d = { ...d, nbFichiers: 2, fichiers: { TRACE_CLIENT: 1, FICHIER_MACHINE: 1 } };
    d = appliquer(d, "lancer_production", { typeLame: "Lame 23,8 mm", matiereSupport: "Bois 18 mm" });
    expect(d.statut).toBe(STATUTS.EN_PRODUCTION);
    d = appliquer(d, "fin_production", { controle: true, identification: true });
    d = appliquer(d, "receptionner", { verification: true, emplacement: "Zone expédition B" });
    expect(d.statut).toBe(STATUTS.PRETE_LIVRAISON);
    d = appliquer(d, "emettre_bl", { mode: "RETRAIT" });
    expect(d.statut).toBe(STATUTS.BL_EMIS);
    d = appliquer(d, "planifier_retrait", { creneau: "Mardi 10 h" });
    expect(d.statut).toBe(STATUTS.BL_EMIS);
    d = { ...d, fichiers: { ...d.fichiers, BL_SIGNE: 1 } };
    d = appliquer(d, "remettre_client", { recuPar: "M. Client", identiteVerifiee: true });
    expect(d.statut).toBe(STATUTS.LIVREE);
    d = { ...d, reste: 0 };
    d = appliquer(d, "cloturer");
    expect(d.statut).toBe(STATUTS.CLOTUREE);
    expect(etapeCourante(d)).toBe(12);
  });
});

describe("parcours complet — cas B, livraison", () => {
  it("modèle converti, livraison avec un échec puis une seconde tentative", () => {
    let d = avecDevis({ typeEntree: CAS_B, accuseEnvoyeLe: T, fichiers: { MODELE: 1 } });
    // Pas de tracé : l'administration demande sa conception au service technique
    expect(actionsDisponibles(d).map((a) => a.id)).not.toContain("valider_trace");
    d = appliquer(d, "demander_trace", { note: "Boîte reçue, 300 x 200 mm" });
    expect(d.demandeTraceLe).toBe(T);
    // Conversion avant le devis définitif : il faut le tracé converti, le modèle ne suffit pas
    expect(verifier(action("valider_trace"), d, {}).ok).toBe(false);
    d = { ...d, fichiers: { MODELE: 1, TRACE_CONVERTI: 1 } };
    d = appliquer(d, "valider_trace");
    d = appliquer(d, "soumettre_devis");
    d = appliquer(d, "valider_devis");
    d = appliquer(d, "envoyer_devis", { canal: "Email" });
    d = appliquer(d, "confirmer", { preuve: "Bon de commande signé" });
    d = appliquer(d, "valider_trace_client", { preuve: "Accord email" });
    d = { ...d, fichiers: { ...d.fichiers, FICHIER_MACHINE: 1 } };
    d = appliquer(d, "lancer_production", { typeLame: "Lame 23,8 mm", matiereSupport: "Bois 15 mm" });
    d = appliquer(d, "fin_production", { controle: true, identification: true });
    d = appliquer(d, "receptionner", { verification: true, emplacement: "Rack 3" });
    expect(verifier(action("emettre_bl"), d, { mode: "LIVRAISON" }).ok).toBe(false);
    d = appliquer(d, "emettre_bl", { mode: "LIVRAISON", adresse: "Zone industrielle, Oran" });
    expect(d.modeReception).toBe("LIVRAISON");
    d = appliquer(d, "expedier", { livreur: "Transports K", priseEnCharge: true });
    expect(d.statut).toBe(STATUTS.EXPEDIEE);
    d = appliquer(d, "echec_livraison", { motif: "Client absent" });
    expect(d.statut).toBe(STATUTS.BL_EMIS);
    d = appliquer(d, "expedier", { livreur: "Transports K", creneau: "Jeudi matin", priseEnCharge: true });
    expect(verifier(action("confirmer_livraison"), d, { recuPar: "M. B", blSigne: true }).ok).toBe(false);
    d = { ...d, fichiers: { ...d.fichiers, BL_SIGNE: 1 } };
    d = appliquer(d, "confirmer_livraison", { recuPar: "M. B", blSigne: true });
    expect(d.statut).toBe(STATUTS.LIVREE);
    d = { ...d, reste: 0 };
    d = appliquer(d, "cloturer");
    expect(d.statut).toBe(STATUTS.CLOTUREE);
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
    const op = { typeLame: "Lame 23,8 mm", matiereSupport: "Bois 18 mm" };
    const machine = { FICHIER_MACHINE: 1 };
    const r = verifier(action("lancer_production"), dossier({ statut: STATUTS.CONFIRMEE, fichiers: machine }), op);
    expect(r.ok).toBe(false);
    expect(r.erreurs).toHaveLength(1);
    const d = dossier({ statut: STATUTS.CONFIRMEE, traceValideLe: T, fichiers: machine });
    expect(verifier(action("lancer_production"), d, op).ok).toBe(true);
  });

  it("cas B : exige la validation du tracé converti par le client", () => {
    const op = { typeLame: "Lame 23,8 mm", matiereSupport: "Bois 18 mm" };
    const d = dossier({
      statut: STATUTS.CONFIRMEE,
      typeEntree: CAS_B,
      traceValideLe: T,
      fichiers: { FICHIER_MACHINE: 1 },
    });
    expect(verifier(action("lancer_production"), d, op).ok).toBe(false);
    expect(verifier(action("lancer_production"), { ...d, traceValideClientLe: T }, op).ok).toBe(true);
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
    const s = { recuPar: "X", identiteVerifiee: true };
    const r = verifier(action("remettre_client"), d, s);
    expect(r.ok).toBe(false);
    expect(r.erreurs.join()).toContain("Bon de livraison signé déposé");
    expect(verifier(action("remettre_client"), { ...d, fichiers: { BL_SIGNE: 1 } }, s).ok).toBe(true);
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
      fichiers: { TRACE_CLIENT: 1 },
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
    // Le devis initial est préparé par l'administration, validé ou renvoyé par le gérant
    expect(peutAgir(action("soumettre_devis"), ["administration"], false)).toBe(true);
    expect(peutAgir(action("soumettre_devis"), ["technique"], false)).toBe(false);
    expect(peutAgir(action("ajuster_devis"), ["administration"], false)).toBe(false);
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

  it("devis validé non envoyé : modifiable (retour en brouillon, validation effacée)", () => {
    const d = avecDevis({ devisStatut: DEVIS.VALIDE, devisValideLe: T });
    expect(actionsDisponibles(d).map((a) => a.id)).toContain("modifier_devis");
    expect(actionsDisponibles(avecDevis()).map((a) => a.id)).not.toContain("modifier_devis");
    const a = action("modifier_devis");
    expect(peutAgir(a, ["administration"], false)).toBe(true);
    expect(verifier(a, d, {}).ok).toBe(false);
    const apres = appliquer(d, "modifier_devis", { motif: "Quantité" });
    expect(apres.devisStatut).toBe(DEVIS.BROUILLON);
    expect(apres.devisValideLe).toBeNull();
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

  it("cas B : demande de conception par l'administration, puis conversion dès la réception", () => {
    const sansDemande = avecDevis({ typeEntree: CAS_B, nbFichiers: 1, fichiers: { TRACE_CONVERTI: 1 } });
    const ids = actionsDisponibles(sansDemande).map((a) => a.id);
    expect(ids).toContain("demander_trace");
    expect(ids).not.toContain("valider_trace");
    expect(peutAgir(action("demander_trace"), ["administration"], false)).toBe(true);
    expect(peutAgir(action("demander_trace"), ["technique"], false)).toBe(false);
    const b = appliquer(sansDemande, "demander_trace");
    expect(actionsDisponibles(b).map((a) => a.id)).not.toContain("demander_trace");
    expect(actionsDisponibles(b).map((a) => a.id)).toContain("valider_trace");
    expect(appliquer(b, "valider_trace").traceValideLe).toBe(T);
    expect(actionsDisponibles(b).map((a) => a.id)).not.toContain("valider_trace_client");
    // Cas A : pas de demande de tracé, et le tracé se valide après confirmation seulement
    const a = actionsDisponibles(avecDevis({ nbFichiers: 1, fichiers: { TRACE_CLIENT: 1 } })).map((x) => x.id);
    expect(a).not.toContain("valider_trace");
    expect(a).not.toContain("demander_trace");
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

describe("deplacer — pipeline sans contrainte", () => {
  const a = () => action("deplacer");
  it("admin seul, aucune condition : n'importe quelle colonne, en avant comme en arrière", () => {
    expect(peutAgir(a(), ["atelier", "gerant", "administration", "technique", "finance"], false)).toBe(false);
    expect(peutAgir(a(), [], true)).toBe(true);
    const d = dossier({ statut: STATUTS.CONFIRMEE, reste: 5000 });
    expect(verifier(a(), d, { statut: STATUTS.CLOTUREE }).ok).toBe(true);
    expect(statutCible(a(), { statut: STATUTS.CLOTUREE })).toBe(STATUTS.CLOTUREE);
    expect(verifier(a(), dossier({ statut: STATUTS.LIVREE }), { statut: STATUTS.CONFIRMEE }).ok).toBe(true);
  });
  it("hors pipeline : ni vers un statut de devis, ni depuis un devis", () => {
    expect(verifier(a(), dossier({ statut: STATUTS.CONFIRMEE }), { statut: STATUTS.RECUE }).ok).toBe(false);
    expect(verifier(a(), dossier({ statut: STATUTS.RECUE }), { statut: STATUTS.CONFIRMEE }).ok).toBe(false);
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

describe("fichiers typés", () => {
  it("cas A : le tracé client est exigé (un autre type ne suffit pas)", () => {
    const d = dossier({ statut: STATUTS.CONFIRMEE, nbFichiers: 1, fichiers: { TRACE_CONVERTI: 1 } });
    expect(verifier(action("valider_trace"), d, {}).ok).toBe(false);
    expect(verifier(action("valider_trace"), { ...d, fichiers: { TRACE_CLIENT: 1 } }, {}).ok).toBe(true);
  });

  it("cas B : le tracé converti est exigé", () => {
    const d = dossier({ statut: STATUTS.CONFIRMEE, typeEntree: CAS_B, fichiers: { TRACE_CLIENT: 1, MODELE: 1 } });
    expect(verifier(action("valider_trace"), d, {}).ok).toBe(false);
    expect(verifier(action("valider_trace"), { ...d, fichiers: { TRACE_CONVERTI: 1 } }, {}).ok).toBe(true);
  });

  it("clôture : tracé archivé = tracé client ou converti (ou import)", () => {
    const d = dossier({ statut: STATUTS.LIVREE, blSigneLe: T, nbFichiers: 1, fichiers: { AUTRE: 1 }, reste: 0 });
    const r = verifier(action("cloturer"), d, {});
    expect(r.ok).toBe(false);
    expect(r.erreurs.join()).toContain("Tracé archivé");
    expect(verifier(action("cloturer"), { ...d, fichiers: { TRACE_CONVERTI: 1 } }, {}).ok).toBe(true);
  });
});

describe("étape 5 — lancement et ordre de production", () => {
  const ctx = { maintenant: T, par: "tech" };
  const pret = dossier({ statut: STATUTS.CONFIRMEE, traceValideLe: T, fichiers: { TRACE_CLIENT: 1, FICHIER_MACHINE: 1 } });
  const op = { typeLame: "Lame 23,8 mm", matiereSupport: "Bois 12 mm" };

  it("exige le fichier machine, le type de lame et une matière connue", () => {
    const sansMachine = verifier(action("lancer_production"), { ...pret, fichiers: { TRACE_CLIENT: 1 } }, op);
    expect(sansMachine.erreurs.join()).toContain("format machine");
    const r = verifier(action("lancer_production"), pret, { matiereSupport: "Carton" });
    expect(r.erreurs).toEqual(["Champ obligatoire : Type de lame", "Champ obligatoire : Matière support"]);
    expect(verifier(action("lancer_production"), pret, op).ok).toBe(true);
  });

  it("commande importée : dispensée du fichier machine", () => {
    const d = { ...pret, origine: "IMPORT", fichiers: {} };
    expect(verifier(action("lancer_production"), d, op).ok).toBe(true);
  });

  it("écrit lame et matière, émet l'OP (motif si un OP est déjà actif)", () => {
    const a = action("lancer_production");
    expect(a.effets?.(pret, op, ctx)).toEqual({ dateProduction: T, typeLame: "Lame 23,8 mm", matiereSupport: "Bois 12 mm" });
    expect(a.documents?.(pret, op, ctx)).toEqual([{ type: "OP" }]);
    const relance = a.documents?.({ ...pret, docActifs: { OP: "OP 01545/26" } }, op, ctx);
    expect(relance).toHaveLength(1);
    expect(relance?.[0]).toMatchObject({ type: "OP", motifRemplacement: expect.any(String) });
  });
});

describe("étape 6 — anomalie", () => {
  const ctx = { maintenant: T, par: "atelier" };
  const d = dossier({ statut: STATUTS.EN_PRODUCTION, dateFinProduction: T, controleQualiteLe: T });
  const a = action("signaler_anomalie");

  it("reprise : compteur + 1, délai et client informé optionnels, pas de nouvel OP", () => {
    const s = { description: "Rainage décalé", traitement: "Reprise" };
    expect(a.effets?.(d, s, ctx)).toEqual({
      dateFinProduction: null,
      controleQualiteLe: null,
      controleQualitePar: null,
      nbReprises: { increment: 1 },
    });
    expect(a.documents?.(d, s, ctx)).toEqual([]);
  });

  it("nouveau délai et client informé", () => {
    const s = { description: "x", traitement: "Reprise", nouveauDelaiJ: "4", clientInforme: true };
    expect(verifier(a, d, s).ok).toBe(true);
    expect(a.effets?.(d, s, ctx)).toMatchObject({ delaiProductionJ: 4, clientInformeAnomalieLe: T });
    expect(verifier(a, d, { ...s, nouveauDelaiJ: "-2" }).ok).toBe(false);
    expect(verifier(a, d, { ...s, nouveauDelaiJ: "abc" }).ok).toBe(false);
    // Champ facultatif laissé vide (0) : délai inchangé
    expect(verifier(a, d, { ...s, nouveauDelaiJ: 0 }).ok).toBe(true);
    expect(a.effets?.(d, { ...s, nouveauDelaiJ: 0 }, ctx)).not.toHaveProperty("delaiProductionJ");
  });

  it("refabrication : l'OP est réémis avec la description pour motif", () => {
    const s = { description: "Bois fendu", traitement: "Refabrication" };
    expect(a.documents?.(d, s, ctx)).toEqual([{ type: "OP", motifRemplacement: "Bois fendu" }]);
  });
});

describe("étapes 7 à 9 — stockage, BL, retrait", () => {
  const ctx = { maintenant: T, par: "admin" };

  it("réception : l'emplacement de stockage est obligatoire", () => {
    const d = dossier({ statut: STATUTS.EN_PRODUCTION, dateFinProduction: T, controleQualiteLe: T });
    const a = action("receptionner");
    expect(verifier(a, d, { verification: true }).erreurs.join()).toContain("Emplacement de stockage");
    expect(a.effets?.(d, { verification: true, emplacement: " Rack 2 " }, ctx)).toEqual({
      dateRecuperation: T,
      emplacementStockage: "Rack 2",
    });
  });

  it("émission du BL : adresse obligatoire en livraison, document BL", () => {
    const d = dossier({ statut: STATUTS.PRETE_LIVRAISON });
    const a = action("emettre_bl");
    expect(verifier(a, d, { mode: "LIVRAISON" }).erreurs.join()).toContain("adresse de livraison");
    expect(verifier(a, d, { mode: "LIVRAISON", adresse: "Oran" }).ok).toBe(true);
    expect(verifier(a, d, { mode: "RETRAIT" }).ok).toBe(true);
    expect(a.documents?.(d, { mode: "RETRAIT" }, ctx)).toEqual([{ type: "BL" }]);
  });

  it("changement de mode : même contrôle, BL réémis", () => {
    const d = dossier({ statut: STATUTS.BL_EMIS, modeReception: "RETRAIT", docActifs: { BL: "BL 01545/26" } });
    const a = action("changer_mode");
    expect(verifier(a, d, { mode: "LIVRAISON" }).ok).toBe(false);
    expect(a.documents?.(d, { mode: "LIVRAISON", adresse: "Oran" }, ctx)).toEqual([
      { type: "BL", motifRemplacement: "Changement de mode de réception" },
    ]);
  });

  it("planifier le retrait : seulement en mode retrait, créneau obligatoire", () => {
    const retrait = dossier({ statut: STATUTS.BL_EMIS, modeReception: "RETRAIT" });
    expect(actionsDisponibles(retrait).map((a) => a.id)).toContain("planifier_retrait");
    expect(actionsDisponibles({ ...retrait, modeReception: "LIVRAISON" }).map((a) => a.id)).not.toContain(
      "planifier_retrait"
    );
    const a = action("planifier_retrait");
    expect(a.roles).toEqual(["administration"]);
    expect(verifier(a, retrait, {}).ok).toBe(false);
    expect(a.effets?.(retrait, { creneau: "Lundi 14 h" }, ctx)).toEqual({ creneauRetrait: "Lundi 14 h" });
  });

  it("remise au client : identité vérifiée, procuration obligatoire pour un tiers", () => {
    const d = dossier({ statut: STATUTS.BL_EMIS, modeReception: "RETRAIT", fichiers: { BL_SIGNE: 1 } });
    const a = action("remettre_client");
    expect(verifier(a, d, { recuPar: "X" }).ok).toBe(false);
    expect(verifier(a, d, { recuPar: "X", identiteVerifiee: true, tiers: true }).erreurs.join()).toContain("procuration");
    expect(verifier(a, d, { recuPar: "X", identiteVerifiee: true, tiers: true, procuration: true }).ok).toBe(true);
  });

  it("commande importée : remise sans BL signé déposé", () => {
    const d = dossier({ statut: STATUTS.BL_EMIS, modeReception: "RETRAIT", origine: "IMPORT" });
    expect(verifier(action("remettre_client"), d, { recuPar: "X", identiteVerifiee: true }).ok).toBe(true);
  });
});

describe("étape 10 — livreur et tentatives", () => {
  const ctx = { maintenant: T, par: "admin" };

  it("expédition : prise en charge confirmée, consignes, tentative ouverte", () => {
    const d = dossier({ statut: STATUTS.BL_EMIS, modeReception: "LIVRAISON" });
    const a = action("expedier");
    expect(a.tentative).toBe("ouvrir");
    expect(verifier(a, d, { livreur: "K" }).erreurs.join()).toContain("prise en charge");
    expect(a.effets?.(d, { livreur: "K", consignes: "Appeler avant", priseEnCharge: true }, ctx)).toEqual({
      dateExpedition: T,
      livreurNom: "K",
      creneauLivraison: null,
      consignesLivraison: "Appeler avant",
    });
  });

  it("confirmation : BL signé déposé exigé, tentative livrée", () => {
    const d = dossier({ statut: STATUTS.EXPEDIEE, modeReception: "LIVRAISON" });
    const a = action("confirmer_livraison");
    expect(a.tentative).toBe("livree");
    const s = { recuPar: "M. B", blSigne: true };
    expect(verifier(a, d, s).erreurs.join()).toContain("Bon de livraison signé déposé");
    expect(verifier(a, { ...d, fichiers: { BL_SIGNE: 1 } }, s).ok).toBe(true);
  });

  it("échec : tentative close en échec", () => {
    expect(action("echec_livraison").tentative).toBe("echec");
  });

  it("seules ces trois actions touchent aux tentatives", () => {
    const avec = ACTIONS.filter((a) => a.tentative).map((a) => a.id);
    expect(avec.sort()).toEqual(["confirmer_livraison", "echec_livraison", "expedier"]);
  });
});

describe("lot 5 — facture", () => {
  const ctx = { maintenant: T, par: "finance" };
  const pret = dossier({
    statut: STATUTS.BL_EMIS,
    avecFacture: true,
    prix: 11900,
    reste: 11900,
    devisStatut: DEVIS.ACCEPTE,
    devisMontant: 11900,
    devisNbLignes: 2,
    devisAccepteMontant: 11900,
    docActifs: { BL: "BL 01545/26" },
  });

  it("émission : commande soldée, devis = commande, aucune facture active (avec ou sans facture)", () => {
    const a = action("emettre_facture");
    const soldee = { ...pret, reste: 0 };
    expect(a.facture).toBe("emettre");
    expect(a.vers).toBeUndefined();
    expect(a.roles).toEqual(["finance", "gerant"]);
    expect(verifier(a, soldee, {}).ok).toBe(true);
    // Proposée seulement une fois la commande soldée
    expect(actionsDisponibles(pret).map((x) => x.id)).not.toContain("emettre_facture");
    expect(actionsDisponibles(soldee).map((x) => x.id)).toContain("emettre_facture");
    expect(actionsDisponibles({ ...soldee, avecFacture: false }).map((x) => x.id)).toContain("emettre_facture");
    expect(actionsDisponibles({ ...soldee, statut: STATUTS.CLOTUREE }).map((x) => x.id)).toContain("emettre_facture");
    expect(actionsDisponibles({ ...soldee, factureNumero: "FAC 00001/26" }).map((x) => x.id)).not.toContain("emettre_facture");
    expect(verifier(a, pret, {}).erreurs.join()).toContain("Commande soldée");
    const ecart = verifier(a, { ...soldee, prix: 12000 }, {});
    expect(ecart.ok).toBe(false);
    expect(ecart.erreurs.join()).toContain("avenant requis");
    expect(verifier(a, { ...soldee, statut: STATUTS.PRETE_LIVRAISON }, {}).ok).toBe(false);
    expect(a.effets?.(soldee, {}, ctx) ?? {}).toEqual({});
  });

  it("annulation : gérant, motif, facture active, commande non clôturée", () => {
    const a = action("annuler_facture");
    const f = { ...pret, factureNumero: "FAC 00001/26", factureMontantTtc: 11900 };
    expect(a.facture).toBe("annuler");
    expect(a.roles).toEqual(["gerant"]);
    expect(actionsDisponibles(pret).map((x) => x.id)).not.toContain("annuler_facture");
    expect(verifier(a, f, {}).ok).toBe(false);
    expect(verifier(a, f, { motif: "Erreur d'adresse" }).ok).toBe(true);
    expect(verifier(a, { ...f, statut: STATUTS.CLOTUREE }, { motif: "x" }).ok).toBe(false);
  });

  it("une commande avec facture active ne s'annule pas", () => {
    const f = { ...pret, factureNumero: "FAC 00001/26" };
    expect(verifier(action("annuler"), f, { motif: "x" }).erreurs.join()).toContain("Facture annulée");
    expect(verifier(action("annuler"), pret, { motif: "x" }).ok).toBe(true);
  });

  it("clôture : facture non exigée, mais rapprochement sans écart si elle existe (sauf import)", () => {
    const livree = { ...pret, statut: STATUTS.LIVREE, blSigneLe: T, fichiers: { TRACE_CLIENT: 1 }, reste: 0 };
    expect(verifier(action("cloturer"), livree, {}).erreurs.join()).not.toContain("Facture");
    const facturee = { ...livree, factureNumero: "FAC 00001/26", factureMontantTtc: 11900 };
    expect(verifier(action("cloturer"), facturee, {}).ok).toBe(true);
    // Facture d'un autre montant : écart
    const r = verifier(action("cloturer"), { ...facturee, factureMontantTtc: 10000 }, {});
    expect(r.erreurs.join()).toContain("Rapprochement");
    // Trop-perçu : encaissé ≠ montant dû
    expect(verifier(action("cloturer"), { ...facturee, reste: -100 }, {}).ok).toBe(false);
    // Import : dispensé
    expect(verifier(action("cloturer"), { ...livree, origine: "IMPORT", factureMontantTtc: 1 }, {}).ok).toBe(true);
  });

  it("parcours avec facture : BL, livraison, encaissement, facture, clôture", () => {
    let d: Dossier = { ...pret, modeReception: "RETRAIT" };
    d = { ...d, fichiers: { TRACE_CLIENT: 1, BL_SIGNE: 1 } };
    d = appliquer(d, "remettre_client", { recuPar: "M. Client", identiteVerifiee: true });
    expect(verifier(action("cloturer"), d, {}).ok).toBe(false);
    d = { ...d, reste: 0 };
    d = appliquer(d, "emettre_facture");
    d = { ...d, factureNumero: "FAC 00001/26", factureMontantTtc: 11900 };
    d = appliquer(d, "cloturer");
    expect(d.statut).toBe(STATUTS.CLOTUREE);
  });
});

describe("lot 5 — avenant", () => {
  const ctx = { maintenant: T, par: "gerant" };
  const confirmee = dossier({
    statut: STATUTS.EN_PRODUCTION,
    prix: 10000,
    reste: 10000,
    devisStatut: DEVIS.ACCEPTE,
    devisMontant: 10000,
    devisNbLignes: 2,
    devisAccepteMontant: 10000,
  });
  const enCours = { ...confirmee, devisStatut: DEVIS.BROUILLON, devisAvenant: true, devisMontant: 12000 };

  it("établir : gérant, motif, devis accepté, pas de facture ni d'avenant en cours", () => {
    const a = action("etablir_avenant");
    expect(a.avenant).toBe("etablir");
    expect(a.roles).toEqual(["gerant"]);
    expect(a.vers).toBeUndefined();
    expect(verifier(a, confirmee, {}).ok).toBe(false);
    expect(verifier(a, confirmee, { motif: "Ajout de rainage" }).ok).toBe(true);
    expect(actionsDisponibles({ ...confirmee, factureNumero: "FAC 00001/26" }).map((x) => x.id)).not.toContain(
      "etablir_avenant"
    );
    expect(actionsDisponibles(enCours).map((x) => x.id)).not.toContain("etablir_avenant");
    expect(verifier(a, { ...confirmee, statut: STATUTS.DEVIS_ENVOYE }, { motif: "x" }).ok).toBe(false);
    expect(verifier(a, { ...confirmee, statut: STATUTS.CLOTUREE }, { motif: "x" }).ok).toBe(false);
    expect(verifier(a, { ...confirmee, statut: STATUTS.LIVREE }, { motif: "x" }).ok).toBe(true);
  });

  it("valider : avenant communiqué, le montant dû devient celui de l'avenant", () => {
    const a = action("valider_avenant");
    expect(a.avenant).toBe("valider");
    expect(actionsDisponibles(confirmee).map((x) => x.id)).not.toContain("valider_avenant");
    expect(actionsDisponibles({ ...enCours, devisNbLignes: 0 }).map((x) => x.id)).not.toContain("valider_avenant");
    expect(verifier(a, enCours, {}).erreurs.join()).toContain("Avenant communiqué au client");
    expect(verifier(a, enCours, { communique: true }).ok).toBe(true);
    expect(a.effets?.(enCours, { communique: true }, ctx)).toEqual({ prixChip7: 12000 });
    expect(a.effetsDevis?.(enCours, { communique: true }, ctx)).toMatchObject({ statut: DEVIS.ACCEPTE });
    const d = appliquer(enCours, "valider_avenant", { communique: true });
    expect(d.prix).toBe(12000);
    expect(d.devisStatut).toBe(DEVIS.ACCEPTE);
  });

  it("abandonner : l'avenant est refusé, la version acceptée reste en vigueur", () => {
    const a = action("abandonner_avenant");
    expect(actionsDisponibles(enCours).map((x) => x.id)).toEqual(
      expect.arrayContaining(["valider_avenant", "abandonner_avenant"])
    );
    expect(verifier(a, enCours, {}).ok).toBe(false);
    expect(a.effetsDevis?.(enCours, { motif: "Client refuse" }, ctx)).toMatchObject({ statut: DEVIS.REFUSE });
    expect(a.effets).toBeUndefined();
  });

  it("un écart devis / commande bloque la facture tant que l'avenant n'est pas validé", () => {
    const f = { ...enCours, statut: STATUTS.BL_EMIS, avecFacture: true, docActifs: { BL: "BL 01545/26" } };
    expect(verifier(action("emettre_facture"), f, {}).erreurs.join()).toContain("Aucun avenant en cours");
  });
});
