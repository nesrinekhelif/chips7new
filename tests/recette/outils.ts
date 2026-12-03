// Recette : outils communs aux scénarios.
// Les VRAIS handlers de routes (src/app/api/**/route.ts) sont appelés avec un NextRequest et une
// session simulée (un utilisateur par rôle métier, aucun n'est administrateur : les refus 403 sont réels).
// Les « fichiers » sont des lignes `commande_fichiers` typées insérées directement (pas de MinIO).

import { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { expect, vi } from "vitest";
import { db } from "@/lib/db";
import type { TypeFichier } from "@/lib/fichiers";
import { formaterCode, formaterNumero } from "@/lib/numerotation";
import type { Role } from "@/lib/workflow";
import { BASE_RECETTE } from "./base";

import * as routeClients from "@/app/api/clients/route";
import * as routeClient from "@/app/api/clients/[id]/route";
import * as routeCredit from "@/app/api/clients/[id]/credit/route";
import * as routeFinancesClient from "@/app/api/clients/[id]/finances/route";
import * as routeVersements from "@/app/api/clients/[id]/versements/route";
import * as routeCommandes from "@/app/api/commandes/route";
import * as routeCommande from "@/app/api/commandes/[id]/route";
import * as routeActions from "@/app/api/commandes/[id]/actions/route";
import * as routeArchive from "@/app/api/commandes/[id]/archive/route";
import * as routeDevis from "@/app/api/commandes/[id]/devis/route";
import * as routeDocuments from "@/app/api/commandes/[id]/documents/route";
import * as routeFinance from "@/app/api/commandes/[id]/finance/route";
import * as routePaiement from "@/app/api/commandes/[id]/paiement/route";
import * as routeCreances from "@/app/api/finances/creances/route";
import * as routeTableauFinance from "@/app/api/finances/tableau-de-bord/route";

// ─────────────────────────── Session simulée ───────────────────────────

/** Un rôle métier, `sans_role` (connecté sans rôle) ou `null` (non connecté). */
export type Acteur = Role | "sans_role" | null;

/** Un utilisateur par rôle, jamais administrateur (`role: "user"`). */
export const UTILISATEURS: Record<Exclude<Acteur, null>, { id: string; name: string; role: string; roles: string[] }> = {
  gerant: { id: "1", name: "Gérant Recette", role: "user", roles: ["gerant"] },
  administration: { id: "2", name: "Administration Recette", role: "user", roles: ["administration"] },
  technique: { id: "3", name: "Technique Recette", role: "user", roles: ["technique"] },
  atelier: { id: "4", name: "Atelier Recette", role: "user", roles: ["atelier"] },
  finance: { id: "5", name: "Finance Recette", role: "user", roles: ["finance"] },
  sans_role: { id: "6", name: "Sans Rôle Recette", role: "user", roles: [] },
};

export const nomDe = (acteur: Exclude<Acteur, null>) => UTILISATEURS[acteur].name;

function connecter(acteur: Acteur) {
  vi.mocked(getServerSession).mockResolvedValue(
    acteur ? ({ user: UTILISATEURS[acteur], expires: "2099-01-01T00:00:00.000Z" } as never) : null
  );
}

// ─────────────────────────── Appel d'un handler ───────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Corps = any;
export interface Reponse {
  status: number;
  corps: Corps;
}

type Handler = (req: NextRequest, ctx?: { params?: Corps }) => Promise<Response>;

interface OptionsAppel {
  methode?: "GET" | "POST" | "PUT" | "DELETE";
  /** Paramètres d'URL de la route ([id]…). */
  params?: Record<string, string | number>;
  /** Chaîne de requête (`?statut=…`). */
  requete?: string;
  corps?: unknown;
}

/** Appelle un handler de route avec la session de `acteur` ; renvoie le statut HTTP et le corps JSON. */
export async function appeler(handler: Handler, acteur: Acteur, options: OptionsAppel = {}): Promise<Reponse> {
  connecter(acteur);
  const methode = options.methode ?? (options.corps !== undefined ? "POST" : "GET");
  const req = new NextRequest(`http://localhost/api/recette${options.requete ?? ""}`, {
    method: methode,
    ...(options.corps !== undefined && {
      body: JSON.stringify(options.corps),
      headers: { "content-type": "application/json" },
    }),
  });
  const params = Object.fromEntries(Object.entries(options.params ?? {}).map(([k, v]) => [k, String(v)]));
  const res = await handler(req, { params });
  const texte = await res.text();
  let corps: Corps = null;
  try {
    corps = texte ? JSON.parse(texte) : null;
  } catch {
    corps = texte;
  }
  return { status: res.status, corps };
}

/** Vérifie que l'appel a réussi (200 par défaut) et renvoie le corps. */
export function ok(rep: Reponse, status = 200): Corps {
  expect(rep.status, `réponse inattendue : ${JSON.stringify(rep.corps)}`).toBe(status);
  return rep.corps;
}

/** Vérifie un refus : statut HTTP et, si fourni, extrait attendu du message d'erreur. */
export function refus(rep: Reponse, status: number, extrait?: string | RegExp): Corps {
  expect(rep.status, `réponse inattendue : ${JSON.stringify(rep.corps)}`).toBe(status);
  if (extrait instanceof RegExp) expect(String(rep.corps?.error)).toMatch(extrait);
  else if (extrait) expect(String(rep.corps?.error)).toContain(extrait);
  return rep.corps;
}

// ─────────────────────────── Base ───────────────────────────

/** Numéro attendu du n-ième FAC / REC / BL de l'année en cours : `00001/26`. */
export const code = (n: number) => formaterCode(n, new Date().getFullYear());
/** Code attendu de la n-ième commande de l'année en cours : `C1/2026`. */
export const codeCommande = (n: number) => formaterNumero("CMD", new Date().getFullYear(), n);

export const aujourdhui = () => new Date().toISOString().slice(0, 10);

/**
 * Vide toutes les tables (compteurs compris : chaque scénario repart de 00001) et fixe les paramètres :
 * TVA 19 %, acompte par défaut 30 %, validité du devis 30 jours.
 */
export async function reinitialiserBase() {
  const base = await db.$queryRaw<Array<{ base: string }>>`SELECT current_database() AS base`;
  if (base[0]?.base !== BASE_RECETTE) throw new Error(`Recette refusée : base « ${base[0]?.base} »`);

  const tables = await db.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  `;
  const liste = tables.map((t) => `"${t.tablename}"`).join(", ");
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${liste} RESTART IDENTITY CASCADE`);
  await db.parametres.create({
    data: {
      id: 1,
      tauxTva: 19,
      acomptePctDefaut: 30,
      validiteDevisJ: 30,
      raisonSociale: "CHIP7 SYSTEMS",
      adresse: "Zone industrielle, Alger",
      identifiantFiscal: "NIF 000000000000000",
    },
  });
}

let numeroFichier = 0;

/** Dépôt d'un « fichier » typé : ligne `commande_fichiers` insérée directement (pas de MinIO). */
export async function deposerFichier(commandeId: number, type: TypeFichier, nom?: string) {
  numeroFichier += 1;
  return db.commandeFichier.create({
    data: {
      commandeId,
      type,
      nomOriginal: nom ?? `${type.toLowerCase()}-${numeroFichier}.pdf`,
      cleStockage: `recette/${commandeId}/${Date.now()}-${numeroFichier}`,
      taille: 1024,
      contentType: "application/pdf",
      deposePar: "Recette",
    },
  });
}

// ─────────────────────────── Clients et commandes ───────────────────────────

export const posterClient = (acteur: Acteur, nom: string, extra: Record<string, unknown> = {}) =>
  appeler(routeClients.POST, acteur, {
    corps: { nom, telephone: "0550 00 00 00", adresse: "12 rue des Cartonniers, Blida", ...extra },
  });

/** Plafond de créance et délai de paiement (`extra`) : réservés au gérant, d'où l'acteur en option. */
export async function creerClient(
  nom: string,
  extra: Record<string, unknown> = {},
  acteur: Acteur = "administration"
): Promise<number> {
  return ok(await posterClient(acteur, nom, extra), 201).id as number;
}

export const modifierClient = (clientId: number, acteur: Acteur, corps: Record<string, unknown>) =>
  appeler(routeClient.PUT, acteur, { methode: "PUT", params: { id: clientId }, corps });

/** GET /api/clients/[id]/credit : encours HT, plafond, ancienneté, délai. */
export const creditClient = async (clientId: number, acteur: Acteur = "administration") =>
  ok(await appeler(routeCredit.GET, acteur, { params: { id: clientId } }));

/** Saisie complète du formulaire « Nouvelle commande » (cas A, avec facture, sans versement). */
export function saisieCommande(clientId: number, extra: Record<string, unknown> = {}) {
  return {
    clientId,
    nomFichier: "Étui pharmacie 120x80",
    dateCommande: aujourdhui(),
    canalReception: "Email",
    typeEntree: "TRACE_FOURNI",
    avecFacture: true,
    quantite: 1,
    typeCarton: "Compact 350 g",
    typeMachine: "Bobst SP 102",
    largeurContourMm: 10,
    effetMiroir: false,
    longueurMm: 1200,
    largeurMm: 800,
    surfaceM2: 0.96,
    versement: false,
    ...extra,
  };
}

/** POST /api/commandes (handler réel). */
export const creerCommande = (acteur: Acteur, saisie: Record<string, unknown>) =>
  appeler(routeCommandes.POST as Handler, acteur, { corps: saisie });

export const listeCommandes = (acteur: Acteur = "gerant") => appeler(routeCommandes.GET as Handler, acteur);

/** GET /api/commandes/[id] : la commande en snake_case + historique. */
export const lireCommande = async (id: number, acteur: Acteur = "gerant") =>
  ok(await appeler(routeCommande.GET, acteur, { params: { id } }));

export const modifierCommande = (id: number, acteur: Acteur, corps: Record<string, unknown>) =>
  appeler(routeCommande.PUT, acteur, { methode: "PUT", params: { id }, corps });

// ─────────────────────────── Procédure ───────────────────────────

/** POST /api/commandes/[id]/actions : seul chemin pour faire avancer une commande. */
export const agir = (commandeId: number, acteur: Acteur, action: string, saisie: Record<string, unknown> = {}) =>
  appeler(routeActions.POST, acteur, { params: { id: commandeId }, corps: { action, saisie } });

interface ActionProposee {
  id: string;
  autorise: boolean;
  conditions: { label: string; ok: boolean }[];
  /** Contrôle de crédit client (confirmer, valider_avenant). */
  credit?: { bloque: boolean; raisons: string[]; peutDeroger: boolean; encoursHt: number; ajoutHt: number } | null;
}

/** GET /api/commandes/[id]/actions : statut, étape courante et actions proposées. */
export async function etat(commandeId: number, acteur: Acteur = "gerant") {
  const corps = ok(await appeler(routeActions.GET, acteur, { params: { id: commandeId } }));
  const actions = corps.actions as ActionProposee[];
  return {
    statut: corps.statut as string,
    etape: corps.etape as number,
    actions,
    ids: actions.map((a) => a.id),
    /** Libellés des conditions non remplies d'une action proposée. */
    manquantes: (id: string) =>
      (actions.find((a) => a.id === id)?.conditions ?? []).filter((c) => !c.ok).map((c) => c.label),
    conditions: (id: string) => (actions.find((a) => a.id === id)?.conditions ?? []).map((c) => c.label),
    credit: (id: string) => actions.find((a) => a.id === id)?.credit ?? null,
  };
}

// ─────────────────────────── Devis ───────────────────────────

export interface LigneDevis {
  designation: string;
  typeCalcul: string;
  quantite: number;
  prixUnitaire: number;
}

/** PUT /api/commandes/[id]/devis : enregistrement du brouillon (lignes, délai, conditions…). */
export const saisirDevis = (commandeId: number, acteur: Acteur, corps: { lignes: LigneDevis[] } & Record<string, unknown>) =>
  appeler(routeDevis.PUT, acteur, { methode: "PUT", params: { id: commandeId }, corps });

export const lireDevis = async (commandeId: number, acteur: Acteur = "gerant") =>
  ok(await appeler(routeDevis.GET, acteur, { params: { id: commandeId } }));

// ─────────────────────────── Finance ───────────────────────────

/** POST /api/clients/[id]/versements. */
export const verser = (clientId: number, acteur: Acteur, corps: Record<string, unknown>) =>
  appeler(routeVersements.POST, acteur, { params: { id: clientId }, corps });

/** POST /api/commandes/[id]/paiement (solder / détacher). */
export const payer = (commandeId: number, acteur: Acteur, corps: Record<string, unknown>) =>
  appeler(routePaiement.POST, acteur, { params: { id: commandeId }, corps });

export const lireFinance = async (commandeId: number, acteur: Acteur = "finance") =>
  ok(await appeler(routeFinance.GET, acteur, { params: { id: commandeId } }));

export const financesClient = async (clientId: number, acteur: Acteur = "finance") =>
  ok(await appeler(routeFinancesClient.GET, acteur, { params: { id: clientId } }));

export const creances = async (acteur: Acteur = "finance") => ok(await appeler(routeCreances.GET, acteur));

export const encours = async (acteur: Acteur = "finance") =>
  ok(await appeler(routeCreances.GET, acteur, { requete: "?encours=1" }));

export const tableauFinance = async (acteur: Acteur = "finance") => ok(await appeler(routeTableauFinance.GET, acteur));

// ─────────────────────────── Documents et archive ───────────────────────────

interface DocumentEmis {
  id: number;
  type: string;
  numero: string;
  version: number;
  actif: boolean;
  emisPar: string | null;
  motifAnnulation: string | null;
  donnees: Corps;
}

/** GET /api/commandes/[id]/documents : OP, BL, factures (FAC) et tentatives de livraison. */
export async function lireDocuments(commandeId: number, acteur: Acteur = "gerant") {
  const corps = ok(await appeler(routeDocuments.GET, acteur, { params: { id: commandeId } }));
  const documents = corps.documents as DocumentEmis[];
  return {
    documents,
    tentatives: corps.tentatives as Corps[],
    /** Numéros des documents de ce type, du plus ancien au plus récent. */
    numeros: (type: string) =>
      documents
        .filter((d) => d.type === type)
        .sort((a, b) => a.version - b.version)
        .map((d) => d.numero),
    actif: (type: string) => documents.find((d) => d.type === type && d.actif) ?? null,
  };
}

export const lireArchive = async (commandeId: number, acteur: Acteur = "gerant") =>
  ok(await appeler(routeArchive.GET, acteur, { params: { id: commandeId } }));

// ─────────────────────────── Parcours standard ───────────────────────────

export const LIGNES_TYPE: LigneDevis[] = [
  { designation: "Forme de découpe", typeCalcul: "surface", quantite: 1, prixUnitaire: 40000 },
  { designation: "Mousse d'éjection", typeCalcul: "forfait", quantite: 1, prixUnitaire: 10000 },
];

export const JALONS = [
  "recue",
  "devis_valide",
  "devis_envoye",
  "confirmee",
  "en_production",
  "prete",
  "bl_emis",
  "livree",
] as const;
export type Jalon = (typeof JALONS)[number];

interface OptionsParcours {
  /** Jalon déjà atteint par la commande (défaut : elle vient d'être reçue). */
  depuis?: Jalon;
  lignes?: LigneDevis[];
  /** Mode de réception choisi au bon de livraison (défaut : retrait). */
  mode?: "RETRAIT" | "LIVRAISON";
  adresse?: string;
}

/**
 * Fait avancer une commande cas A (tracé fourni) du jalon `depuis` au jalon `jusqua`, par les actions réelles
 * et les rôles de la procédure ; chaque action doit réussir. Les scénarios détaillent ensuite ce qu'ils vérifient.
 */
export async function avancer(commandeId: number, jusqua: Jalon, options: OptionsParcours = {}) {
  const mode = options.mode ?? "RETRAIT";
  const etapes: Record<Exclude<Jalon, "recue">, () => Promise<void>> = {
    // Étapes 1 et 2 : accusé, devis préparé et soumis par l'administration, validé par le gérant
    devis_valide: async () => {
      ok(await agir(commandeId, "administration", "accuser_reception", { canal: "Email" }));
      ok(await saisirDevis(commandeId, "administration", { lignes: options.lignes ?? LIGNES_TYPE, delaiProductionJ: 4 }));
      ok(await agir(commandeId, "administration", "soumettre_devis"));
      ok(await agir(commandeId, "gerant", "valider_devis"));
    },
    // Étape 3 : envoi au client
    devis_envoye: async () => {
      ok(await agir(commandeId, "administration", "envoyer_devis", { canal: "Email" }));
    },
    // Étape 4 : confirmation
    confirmee: async () => {
      ok(await agir(commandeId, "administration", "confirmer", { preuve: "Bon pour accord reçu par email" }));
    },
    // Étape 5 : tracé validé, fichier machine, lancement (OP)
    en_production: async () => {
      await deposerFichier(commandeId, "TRACE_CLIENT");
      ok(await agir(commandeId, "technique", "valider_trace"));
      await deposerFichier(commandeId, "FICHIER_MACHINE", "forme.cf2");
      ok(await agir(commandeId, "technique", "lancer_production", { typeLame: "Lame 23,80 mm", matiereSupport: "Bois 18 mm" }));
    },
    // Étapes 6 et 7 : fin de production, réception par l'administration
    prete: async () => {
      ok(await agir(commandeId, "atelier", "fin_production", { controle: true, identification: true }));
      ok(await agir(commandeId, "administration", "receptionner", { verification: true, emplacement: "Étagère A1" }));
    },
    // Étape 8 : bon de livraison
    bl_emis: async () => {
      ok(await agir(commandeId, "administration", "emettre_bl", { mode, adresse: options.adresse ?? "" }));
    },
    // Étapes 9 / 10 : remise au client, ou remise au livreur puis livraison confirmée
    livree: async () => {
      await deposerFichier(commandeId, "BL_SIGNE");
      if (mode === "RETRAIT") {
        ok(await agir(commandeId, "administration", "remettre_client", { recuPar: "M. Client", identiteVerifiee: true }));
      } else {
        ok(await agir(commandeId, "administration", "expedier", { livreur: "Express Livraison", priseEnCharge: true }));
        ok(await agir(commandeId, "administration", "confirmer_livraison", { recuPar: "M. Client", blSigne: true }));
      }
    },
  };

  const debut = JALONS.indexOf(options.depuis ?? "recue");
  const fin = JALONS.indexOf(jusqua);
  for (const jalon of JALONS.slice(debut + 1, fin + 1)) {
    if (jalon !== "recue") await etapes[jalon]();
  }
}

/** Crée une commande cas A pour ce client et l'amène au jalon demandé ; renvoie son id et son code. */
export async function commandeAuJalon(
  clientId: number,
  jusqua: Jalon,
  saisie: Record<string, unknown> = {},
  options: OptionsParcours = {}
): Promise<{ id: number; numero: string }> {
  const creation = ok(await creerCommande("administration", saisieCommande(clientId, saisie)), 201);
  await avancer(creation.id, jusqua, options);
  return { id: creation.id, numero: creation.numero };
}
