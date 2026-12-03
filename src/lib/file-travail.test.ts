import { describe, expect, it } from "vitest";
import {
  ACTIONS_EXCEPTION,
  DELAIS_DEFAUT,
  TACHES,
  echeanceEtape,
  fileDeTravail,
  grouperParRole,
  nombrePretes,
  rolesAffiches,
  rolesConcernes,
  type ResumeCommande,
} from "./file-travail";
import { CAS_B, STATUTS, getAction, type Dossier } from "./workflow";
import { DEVIS } from "./devis";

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

let n = 0;
function el(p: Partial<Dossier> = {}, c: Partial<ResumeCommande> = {}) {
  n++;
  const d = dossier(p);
  return {
    commande: {
      id: n,
      numeroCommande: `0${1000 + n}/26`,
      clientNom: `Client ${n}`,
      statut: d.statut,
      dateCommande: new Date(Date.UTC(2026, 8, n)),
      ...c,
    },
    dossier: d,
  };
}

const action = (id: string) => {
  const a = getAction(id);
  if (!a) throw new Error(id);
  return a;
};

/** Actions d'une commande pour ces rôles : [id, état]. */
const etats = (e: ReturnType<typeof el>, roles: string[], estAdmin = false) =>
  (fileDeTravail([e], roles, estAdmin)[0]?.actions ?? []).map((a) => [a.id, a.etat]);

describe("fileDeTravail", () => {
  it("commande reçue : accusé de réception et devis à préparer pour l'administration seulement", () => {
    const e = el();
    // L'envoi du devis (étape 3, même phase) attend la validation : il n'encombre pas la file
    expect(etats(e, ["administration"])).toEqual([
      ["accuser_reception", "prete"],
      [TACHES.PREPARER_DEVIS, "prete"],
    ]);
    expect(fileDeTravail([e], ["atelier"], false)).toEqual([]);
    expect(fileDeTravail([e], ["technique"], false)).toEqual([]);
  });

  it("sans devis, la commande reste dans la file une fois l'accusé envoyé", () => {
    const e = el({ accuseEnvoyeLe: new Date() });
    const [item] = fileDeTravail([e], ["administration"], false);
    expect(item.actions).toHaveLength(1);
    expect(item.actions[0]).toMatchObject({ id: TACHES.PREPARER_DEVIS, procedure: false, ancre: "devis" });
    // Le brouillon créé, c'est l'action de la procédure qui prend le relais
    const brouillon = el({ accuseEnvoyeLe: new Date(), devisStatut: DEVIS.BROUILLON });
    expect(etats(brouillon, ["administration"]).map(([id]) => id)).toEqual(["soumettre_devis"]);
    // Le gérant valide le devis soumis : préparer et soumettre reviennent à l'administration
    expect(fileDeTravail([e, brouillon], ["gerant"], false)).toEqual([]);
  });

  it("une saisie qui revient à l'utilisateur est « à faire », avec les conditions en consignes", () => {
    const e = el({ accuseEnvoyeLe: new Date(), devisStatut: DEVIS.BROUILLON, devisNbLignes: 0, devisMontant: 0 });
    // Le devis initial est préparé par l'administration : rien pour le service technique à cette étape
    expect(fileDeTravail([e], ["technique"], false)).toEqual([]);
    const [item] = fileDeTravail([e], ["administration"], false);
    const soumettre = item.actions.find((a) => a.id === "soumettre_devis")!;
    expect(soumettre).toMatchObject({ etat: "a_faire", bloquee: true, ancre: "devis", attend: [] });
    expect(soumettre.manquantes).toEqual(["Au moins une ligne de devis", "Montant du devis supérieur à 0"]);
    expect(soumettre.consignes).toEqual(soumettre.manquantes);
    expect(item.etape).toBe(2);
    expect(item.etapeTitre).toBe("Devis — validation gérant");
  });

  it("le gérant valide le devis depuis la section Devis, pas la commande à l'aveugle", () => {
    const e = el({ accuseEnvoyeLe: new Date(), devisStatut: DEVIS.SOUMIS, devisNbLignes: 2, devisMontant: 5000 });
    const [item] = fileDeTravail([e], ["gerant"], false);
    expect(item.actions.map((a) => [a.id, a.etat, a.ancre])).toEqual([
      ["valider_devis", "prete", "devis"],
      ["ajuster_devis", "prete", "devis"],
    ]);
  });

  it("une action sans condition n'est pas bloquée", () => {
    const [item] = fileDeTravail([el()], ["administration"], false);
    expect(item.actions[0]).toMatchObject({ id: "accuser_reception", etat: "prete", bloquee: false, manquantes: [] });
  });

  it("exclut les actions d'exception, même pour le gérant ou l'administrateur", () => {
    const e = el({ statut: STATUTS.CONFIRMEE, devisStatut: DEVIS.ACCEPTE });
    const ids = fileDeTravail([e], [], true).flatMap((x) => x.actions.map((a) => a.id));
    for (const id of ACTIONS_EXCEPTION) expect(ids).not.toContain(id);
    // Gérant seul : rien d'autre que des exceptions à l'étape 5 → absent de la file
    expect(fileDeTravail([e], ["gerant"], false)).toEqual([]);
  });

  it("une condition qui dépend d'un autre rôle met l'action en attente de ce rôle", () => {
    // Cas A confirmé, tracé du client pas encore déposé : c'est l'administration qui le dépose
    const e = el({ statut: STATUTS.CONFIRMEE, devisStatut: DEVIS.ACCEPTE });
    const [technique] = fileDeTravail([e], ["technique"], false);
    expect(technique.actions.find((a) => a.id === "valider_trace")).toMatchObject({
      etat: "attente",
      attend: ["administration"],
      consignes: [],
    });
    // … et l'administration le voit comme une tâche, pour l'action qu'elle débloque
    const [administration] = fileDeTravail([e], ["administration"], false);
    expect(administration.actions).toHaveLength(1);
    expect(administration.actions[0]).toMatchObject({
      id: "fournir:valider_trace:0",
      etat: "prete",
      procedure: false,
      ancre: "fichiers",
      pour: "Tracé validé (technique)",
      roles: ["administration"],
    });
    expect(administration.actions[0].label).toContain("Tracé client déposé");
  });

  it("une condition levée par une autre action de l'utilisateur reste en attente, sans rôle attendu", () => {
    // Tracé déposé mais pas encore validé : le lancement attend la validation du tracé (même rôle)
    const e = el({ statut: STATUTS.CONFIRMEE, devisStatut: DEVIS.ACCEPTE, fichiers: { TRACE_CLIENT: 1 } });
    const [item] = fileDeTravail([e], ["technique"], false);
    expect(item.actions.map((a) => [a.id, a.etat])).toEqual([
      ["valider_trace", "prete"],
      ["lancer_production", "attente"],
    ]);
    expect(item.actions[1].attend).toEqual([]);
    // Tracé validé : il ne manque que le fichier machine, que le technique dépose lui-même
    const valide = el({
      statut: STATUTS.CONFIRMEE,
      devisStatut: DEVIS.ACCEPTE,
      fichiers: { TRACE_CLIENT: 1 },
      traceValideLe: new Date(),
    });
    expect(fileDeTravail([valide], ["technique"], false)[0].actions[0]).toMatchObject({
      id: "lancer_production",
      etat: "a_faire",
      ancre: "fichiers",
      consignes: ["Fichier de production (format machine) déposé"],
    });
  });

  it("date de commande rendue en ISO", () => {
    const e = el({}, { dateCommande: "2026-09-05T08:00:00.000Z" });
    expect(fileDeTravail([e], ["administration"], false)[0].dateCommande).toBe("2026-09-05T08:00:00.000Z");
  });
});

describe("encaissements", () => {
  const confirmee = { statut: STATUTS.CONFIRMEE, devisStatut: DEVIS.ACCEPTE, prix: 10000, reste: 10000 };

  it("acompte à encaisser de la confirmation au bon de livraison, pour la finance et l'administration", () => {
    const e = el({ ...confirmee, acompteRestant: 3000, fichiers: { TRACE_CLIENT: 1 } });
    for (const role of ["finance", "administration"]) {
      const [item] = fileDeTravail([e], [role], false);
      expect(item.actions).toEqual([
        expect.objectContaining({ id: TACHES.ENCAISSER_ACOMPTE, etat: "prete", montant: 3000, ancre: "finance", roles: [role] }),
      ]);
    }
    const technique = etats(e, ["technique"]).map(([id]) => id);
    expect(technique).not.toContain(TACHES.ENCAISSER_ACOMPTE);
    // Avant la confirmation rien n'est dû ; sans acompte prévu, pas de tâche
    expect(etats(el({ acompteRestant: 3000 }), ["finance"])).toEqual([]);
    expect(etats(el({ ...confirmee, acompteRestant: 0 }), ["finance"])).toEqual([]);
  });

  it("solde à encaisser dès le bon de livraison ; la clôture l'attend", () => {
    const e = el({ statut: STATUTS.LIVREE, devisStatut: DEVIS.ACCEPTE, prix: 10000, reste: 4000, acompteRestant: 0 });
    const [item] = fileDeTravail([e], ["finance"], false);
    expect(item.actions.map((a) => [a.id, a.etat])).toEqual([
      ["cloturer", "attente"],
      [TACHES.ENCAISSER_SOLDE, "prete"],
    ]);
    expect(item.actions[1].montant).toBe(4000);
    const bl = el({ statut: STATUTS.BL_EMIS, modeReception: "RETRAIT", prix: 10000, reste: 4000 });
    expect(etats(bl, ["administration"]).map(([id]) => id)).toContain(TACHES.ENCAISSER_SOLDE);
    // Solde déjà encaissé : plus de tâche
    const soldee = el({ statut: STATUTS.LIVREE, prix: 10000, reste: 0, fichiers: { TRACE_CLIENT: 1 } });
    expect(etats(soldee, ["administration"])).toEqual([]);
    // Tracé jamais déposé : l'administration peut l'archiver pour débloquer la clôture
    const sansTrace = el({ statut: STATUTS.LIVREE, prix: 10000, reste: 0 });
    expect(etats(sansTrace, ["administration"])).toEqual([["fournir:cloturer:1", "prete"]]);
  });

  it("l'acompte non encaissé est rappelé au lancement de la production, sans le bloquer", () => {
    const d = dossier({ ...confirmee, acompteRestant: 3000 });
    expect(action("lancer_production").avertissements?.(d)).toEqual(["Acompte non encaissé : 3000 DA restent à encaisser"]);
    expect(action("lancer_production").avertissements?.(dossier(confirmee))).toEqual([]);
    expect(action("lancer_production").conditions?.(d).map((c) => c.label).join()).not.toContain("Acompte");
  });
});

describe("ancienneté et retard", () => {
  const maintenant = new Date("2026-09-30T12:00:00Z");
  const p = DELAIS_DEFAUT;
  const c = (x: Partial<ResumeCommande> = {}): ResumeCommande => ({
    id: 1,
    numeroCommande: "01001/26",
    clientNom: null,
    statut: STATUTS.RECUE,
    dateCommande: "2026-09-01T00:00:00Z",
    ...x,
  });

  it("sans délai propre : dernière action + délai maximal par étape", () => {
    const e = echeanceEtape(1, dossier(), c({ depuis: "2026-09-29T08:00:00Z" }), p);
    expect(e.toISOString()).toBe("2026-10-01T08:00:00.000Z");
    // Sans historique : la date de commande
    expect(echeanceEtape(1, dossier(), c(), { ...p, delaiMaxEtapeJ: 5 }).toISOString()).toBe("2026-09-06T00:00:00.000Z");
  });

  it("devis validé : délai d'envoi ; devis envoyé : validité ; production : délai promis", () => {
    const valide = dossier({ devisStatut: DEVIS.VALIDE, devisValideLe: "2026-09-29T10:00:00Z" });
    expect(echeanceEtape(3, valide, c(), p).toISOString()).toBe("2026-09-30T10:00:00.000Z");
    const envoye = dossier({ statut: STATUTS.DEVIS_ENVOYE, dateDevisEnvoye: "2026-09-01T00:00:00Z" });
    expect(echeanceEtape(4, envoye, c(), p).toISOString()).toBe("2026-10-01T00:00:00.000Z");
    expect(echeanceEtape(4, envoye, c({ validiteDevisJ: 10 }), p).toISOString()).toBe("2026-09-11T00:00:00.000Z");
    const production = c({ depuis: "2026-09-20T00:00:00Z", dateProduction: "2026-09-20T00:00:00Z", delaiProductionJ: 7 });
    expect(echeanceEtape(6, dossier({ statut: STATUTS.EN_PRODUCTION }), production, p).toISOString()).toBe(
      "2026-09-27T00:00:00.000Z"
    );
  });

  it("jours écoulés depuis la dernière action et jours de retard", () => {
    const e = el({}, { depuis: "2026-09-25T12:00:00Z" });
    const [item] = fileDeTravail([e], ["administration"], false, { maintenant });
    expect(item).toMatchObject({ ageJ: 5, enRetard: true, retardJ: 3, echeance: "2026-09-27T12:00:00.000Z" });
    const recente = el({}, { depuis: "2026-09-30T09:00:00Z" });
    expect(fileDeTravail([recente], ["administration"], false, { maintenant })[0]).toMatchObject({
      ageJ: 0,
      enRetard: false,
      retardJ: 0,
    });
  });

  it("trie par échéance : les commandes les plus en retard d'abord", () => {
    const recente = el({}, { depuis: "2026-09-30T09:00:00Z" });
    const ancienne = el({}, { depuis: "2026-09-10T09:00:00Z" });
    // Devis envoyé il y a 5 jours, valable 30 jours : échéance lointaine malgré une action plus ancienne
    const attenteClient = el(
      { statut: STATUTS.DEVIS_ENVOYE, devisStatut: DEVIS.ENVOYE, dateDevisEnvoye: "2026-09-25T09:00:00Z" },
      { depuis: "2026-09-25T09:00:00Z" }
    );
    const file = fileDeTravail([recente, attenteClient, ancienne], ["administration"], false, { maintenant });
    expect(file.map((x) => x.commandeId)).toEqual([ancienne.commande.id, recente.commande.id, attenteClient.commande.id]);
    expect(file.map((x) => x.enRetard)).toEqual([true, false, false]);
  });
});

describe("rôles concernés et regroupement", () => {
  it("préfère les rôles de l'étape de l'action", () => {
    // Envoi du devis (étape 3 : administration) — ouvert à administration et gérant
    expect(rolesConcernes(action("envoyer_devis"), ["administration", "gerant"], false)).toEqual(["administration"]);
    expect(rolesConcernes(action("envoyer_devis"), ["gerant"], false)).toEqual(["gerant"]);
    expect(rolesConcernes(action("envoyer_devis"), [], true)).toEqual(["administration"]);
  });

  it("la facture (étape 11, commande soldée) va à la finance même si la commande est à l'étape 9", () => {
    const e = el({ statut: STATUTS.BL_EMIS, avecFacture: true, modeReception: "RETRAIT", docActifs: { BL: "BL x" }, prix: 10000, reste: 0 });
    const [item] = fileDeTravail([e], ["administration", "finance"], false);
    expect(item.etape).toBe(9);
    expect(item.roles).toEqual(["administration", "finance"]);
    const sections = grouperParRole([item], ["administration", "finance"]);
    expect(sections[1].elements[0].actions.map((a) => a.id)).toEqual(["emettre_facture"]);
    expect(sections[0].elements[0].actions.map((a) => a.id)).not.toContain("emettre_facture");
  });

  it("un administrateur voit la file de chaque rôle, sans tâche de dépôt en double", () => {
    const e = el({ statut: STATUTS.CONFIRMEE, devisStatut: DEVIS.ACCEPTE, typeEntree: CAS_B, acompteRestant: 100, prix: 1000, reste: 1000 });
    const [item] = fileDeTravail([e], [], true);
    expect(item.actions.some((a) => a.id.startsWith("fournir:"))).toBe(false);
    expect(item.actions.find((a) => a.id === TACHES.ENCAISSER_ACOMPTE)?.roles).toEqual(["administration", "finance"]);
  });

  it("sections vides conservées pour un état vide clair", () => {
    const sections = grouperParRole([], ["atelier"]);
    expect(sections).toEqual([{ role: "atelier", elements: [] }]);
  });

  it("rolesAffiches : tous pour l'administrateur, rôles connus sinon", () => {
    expect(rolesAffiches(["finance", "inconnu", "gerant"], false)).toEqual(["gerant", "finance"]);
    expect(rolesAffiches([], true)).toHaveLength(5);
  });
});

describe("nombrePretes", () => {
  it("compte les commandes avec au moins une action à traiter", () => {
    const pret = el();
    // Un dépôt ou une saisie à faire soi-même compte comme du travail à traiter
    const aFaire = el({ accuseEnvoyeLe: new Date(), devisStatut: DEVIS.BROUILLON });
    // Livrée, soldée, BL pas encore signé : la clôture attend, rien à traiter
    const enAttente = el({ statut: STATUTS.LIVREE, devisStatut: DEVIS.ACCEPTE, fichiers: { TRACE_CLIENT: 1 } });
    const file = fileDeTravail([pret, aFaire, enAttente], ["administration", "finance"], false);
    expect(file).toHaveLength(3);
    expect(nombrePretes(file)).toBe(2);
  });
});
