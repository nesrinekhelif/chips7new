import { describe, expect, it } from "vitest";
import {
  ACTIONS_EXCEPTION,
  fileDeTravail,
  grouperParRole,
  nombrePretes,
  rolesAffiches,
  rolesConcernes,
  type ResumeCommande,
} from "./file-travail";
import { STATUTS, getAction, type Dossier } from "./workflow";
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

describe("fileDeTravail", () => {
  it("propose l'accusé de réception à l'administration seulement", () => {
    const e = el();
    const [item] = fileDeTravail([e], ["administration"], false);
    // L'envoi du devis (étape 3, même phase) attend la validation : il n'encombre pas la file
    expect(item.actions.map((a) => [a.id, a.bloquee])).toEqual([["accuser_reception", false]]);
    expect(fileDeTravail([e], ["atelier"], false)).toEqual([]);
  });

  it("indique les actions bloquées et leurs conditions manquantes", () => {
    const e = el({ accuseEnvoyeLe: new Date(), devisStatut: DEVIS.BROUILLON, devisNbLignes: 0, devisMontant: 0 });
    // Le devis initial est préparé par l'administration : rien pour le service technique à cette étape
    expect(fileDeTravail([e], ["technique"], false)).toEqual([]);
    const [item] = fileDeTravail([e], ["administration"], false);
    const soumettre = item.actions.find((a) => a.id === "soumettre_devis")!;
    expect(soumettre.bloquee).toBe(true);
    expect(soumettre.manquantes).toEqual(["Au moins une ligne de devis", "Montant du devis supérieur à 0"]);
    expect(item.etape).toBe(2);
    expect(item.etapeTitre).toBe("Devis — validation gérant");
  });

  it("une action sans condition n'est pas bloquée", () => {
    const [item] = fileDeTravail([el()], ["administration"], false);
    expect(item.actions[0]).toMatchObject({ id: "accuser_reception", bloquee: false, manquantes: [] });
  });

  it("exclut les actions d'exception, même pour le gérant ou l'administrateur", () => {
    const e = el({ statut: STATUTS.CONFIRMEE, devisStatut: DEVIS.ACCEPTE });
    const ids = fileDeTravail([e], [], true).flatMap((x) => x.actions.map((a) => a.id));
    for (const id of ACTIONS_EXCEPTION) expect(ids).not.toContain(id);
    // Gérant seul : rien d'autre que des exceptions à l'étape 5 → absent de la file
    expect(fileDeTravail([e], ["gerant"], false)).toEqual([]);
  });

  it("trie par étape puis par date de commande", () => {
    const tardive = el({}, { dateCommande: new Date("2026-09-20T00:00:00Z") });
    const ancienne = el({}, { dateCommande: new Date("2026-09-01T00:00:00Z") });
    const livree = el({ statut: STATUTS.BL_EMIS, modeReception: "RETRAIT" }, { dateCommande: new Date("2026-01-01") });
    const file = fileDeTravail([livree, tardive, ancienne], ["administration"], false);
    expect(file.map((x) => x.commandeId)).toEqual([ancienne.commande.id, tardive.commande.id, livree.commande.id]);
    expect(file.map((x) => x.etape)).toEqual([1, 1, 9]);
  });

  it("date de commande rendue en ISO", () => {
    const e = el({}, { dateCommande: "2026-09-05T08:00:00.000Z" });
    expect(fileDeTravail([e], ["administration"], false)[0].dateCommande).toBe("2026-09-05T08:00:00.000Z");
  });
});

describe("rôles concernés et regroupement", () => {
  it("préfère les rôles de l'étape de l'action", () => {
    // Envoi du devis (étape 3 : administration) — ouvert à administration et gérant
    expect(rolesConcernes(action("envoyer_devis"), ["administration", "gerant"], false)).toEqual(["administration"]);
    expect(rolesConcernes(action("envoyer_devis"), ["gerant"], false)).toEqual(["gerant"]);
    expect(rolesConcernes(action("envoyer_devis"), [], true)).toEqual(["administration"]);
  });

  it("la facture (étape 11) va à la finance même si la commande est à l'étape 9", () => {
    const e = el({ statut: STATUTS.BL_EMIS, avecFacture: true, modeReception: "RETRAIT", docActifs: { BL: "BL x" } });
    const [item] = fileDeTravail([e], ["administration", "finance"], false);
    expect(item.etape).toBe(9);
    expect(item.roles).toEqual(["administration", "finance"]);
    const sections = grouperParRole([item], ["administration", "finance"]);
    expect(sections[1].elements[0].actions.map((a) => a.id)).toEqual(["emettre_facture"]);
    expect(sections[0].elements[0].actions.map((a) => a.id)).not.toContain("emettre_facture");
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
  it("compte les commandes avec au moins une action non bloquée", () => {
    const pret = el();
    const bloque = el({ accuseEnvoyeLe: new Date(), devisStatut: DEVIS.BROUILLON });
    const file = fileDeTravail([pret, bloque], ["administration", "technique"], false);
    expect(file).toHaveLength(2);
    expect(nombrePretes(file)).toBe(1);
  });
});
