import type { Prisma } from "@/generated/prisma/client";
import { ErreurApi } from "./api";
import { db } from "./db";
import {
  STATUT_APRES,
  STATUTS_LIVRABLES,
  actionsBon,
  commandeLivrable,
  etatBon,
  type ActionBon,
  type BonLivraisonDTO,
  type CommandeLivrableDTO,
  type ModeReception,
} from "./bons-livraison";
import { instantaneBL, prochaineVersion, type DonneesBL } from "./documents";
import { appliquerTentative, sourceDocument } from "./documents-serveur";
import { prochainNumero } from "./numerotation";
import { STATUTS, type Contexte } from "./workflow";

// Bons de livraison groupés côté serveur (règles : lib/bons-livraison).
// Chaque écriture se fait dans une transaction : le bon, le document BL de chaque commande,
// le statut et les dates de chaque commande, les tentatives de livraison et l'historique.

const iso = (d: Date | null) => (d ? d.toISOString() : null);

const includeBon = {
  client: { select: { id: true, nom: true } },
  documents: {
    orderBy: { id: "asc" },
    select: {
      id: true,
      donnees: true,
      commande: { select: { id: true, numeroCommande: true, nomFichier: true, quantite: true, statut: true } },
    },
  },
} satisfies Prisma.BonLivraisonInclude;

type BonCharge = Prisma.BonLivraisonGetPayload<{ include: typeof includeBon }>;

function versBonDTO(b: BonCharge): BonLivraisonDTO {
  return {
    id: b.id,
    numero: b.numero,
    client: b.client,
    modeReception: b.modeReception,
    adresseLivraison: b.adresseLivraison,
    observation: b.observation,
    emisLe: b.emisLe.toISOString(),
    emisPar: b.emisPar,
    livreurNom: b.livreurNom,
    creneau: b.creneau,
    expedieLe: iso(b.expedieLe),
    livreLe: iso(b.livreLe),
    recuParNom: b.recuParNom,
    annuleLe: iso(b.annuleLe),
    motifAnnulation: b.motifAnnulation,
    etat: etatBon(b),
    lignes: b.documents.map((d) => {
      const donnees = (d.donnees ?? {}) as Partial<DonneesBL>;
      return {
        commandeId: d.commande.id,
        numeroCommande: d.commande.numeroCommande,
        designation: donnees.designation ?? d.commande.nomFichier,
        quantite: donnees.quantite ?? d.commande.quantite,
        statut: d.commande.statut,
        documentId: d.id,
      };
    }),
  };
}

/** GET /api/bons-livraison : tous les bons, récents d'abord. */
export async function listerBons(clientId?: number): Promise<BonLivraisonDTO[]> {
  const bons = await db.bonLivraison.findMany({
    where: clientId === undefined ? undefined : { clientId },
    include: includeBon,
    orderBy: [{ emisLe: "desc" }, { id: "desc" }],
  });
  return bons.map(versBonDTO);
}

export async function chargerBon(id: number): Promise<BonLivraisonDTO | null> {
  const b = await db.bonLivraison.findUnique({ where: { id }, include: includeBon });
  return b ? versBonDTO(b) : null;
}

/** GET /api/bons-livraison/livrables : commandes confirmées, pas encore parties, sans BL actif. */
export async function commandesLivrables(): Promise<CommandeLivrableDTO[]> {
  const commandes = await db.commande.findMany({
    where: { statut: { in: STATUTS_LIVRABLES } },
    include: {
      client: { select: { nom: true, adresse: true } },
      documents: { where: { type: "BL", annuleLe: null }, select: { id: true }, take: 1 },
    },
    orderBy: [{ dateCommande: "asc" }, { id: "asc" }],
  });
  return commandes
    .filter((c) => commandeLivrable({ ...c, blActif: c.documents.length > 0 }))
    .map((c) => ({
      id: c.id,
      numeroCommande: c.numeroCommande,
      nomFichier: c.nomFichier,
      quantite: c.quantite,
      statut: c.statut,
      clientId: c.clientId,
      clientNom: c.client?.nom ?? null,
      clientAdresse: c.client?.adresse ?? null,
      modeReception: c.modeReception,
      adresseLivraison: c.adresseLivraison,
    }));
}

async function historique(
  tx: Prisma.TransactionClient,
  commandeId: number,
  ancienStatut: string,
  nouveauStatut: string,
  action: string,
  commentaire: string,
  ctx: Contexte
) {
  await tx.historiqueStatut.create({
    data: { commandeId, ancienStatut, nouveauStatut, action, par: ctx.par || null, commentaire },
  });
}

// ─────────────────────────── Création ───────────────────────────

export interface NouveauBon {
  commandeIds: number[];
  modeReception: ModeReception;
  adresseLivraison: string | null;
  observation: string | null;
}

/** Crée le bon : numéro BL (suite propre), document BL par commande, commandes « Bon de livraison émis ». */
export async function creerBon(saisie: NouveauBon, ctx: Contexte): Promise<{ id: number; numero: string }> {
  const ids = [...new Set(saisie.commandeIds)];
  if (ids.length === 0) throw new ErreurApi(400, "Choisissez au moins une commande");
  if (saisie.modeReception === "LIVRAISON" && !saisie.adresseLivraison) {
    throw new ErreurApi(400, "Champ obligatoire : adresse de livraison (mode livraison)");
  }

  return db.$transaction(async (tx) => {
    const commandes = await tx.commande.findMany({
      where: { id: { in: ids } },
      include: { documents: { where: { type: "BL" }, select: { id: true, type: true, version: true, annuleLe: true } } },
      // Lignes du bon dans l'ordre des commandes
      orderBy: [{ dateCommande: "asc" }, { id: "asc" }],
    });
    if (commandes.length !== ids.length) throw new ErreurApi(404, "Commande introuvable");

    const refusees = commandes.filter(
      (c) => !commandeLivrable({ ...c, blActif: c.documents.some((d) => d.annuleLe === null) })
    );
    if (refusees.length > 0) {
      throw new ErreurApi(
        409,
        `Déjà sur un bon actif, déjà partie ou pas encore confirmée : ${refusees.map((c) => c.numeroCommande).join(", ")}`
      );
    }
    const clients = new Set(commandes.map((c) => c.clientId));
    if (clients.size > 1) throw new ErreurApi(400, "Un bon de livraison regroupe les commandes d'un seul client");

    const numero = await prochainNumero("BL", tx, ctx.maintenant);
    const bon = await tx.bonLivraison.create({
      data: {
        numero,
        clientId: commandes[0].clientId,
        modeReception: saisie.modeReception,
        adresseLivraison: saisie.adresseLivraison,
        observation: saisie.observation,
        emisLe: ctx.maintenant,
        emisPar: ctx.par || null,
      },
    });

    const codes = commandes.map((c) => c.numeroCommande);
    const vers = STATUT_APRES.creer!;
    for (const c of commandes) {
      await tx.commande.update({
        where: { id: c.id },
        data: {
          statut: vers,
          dateLogistique: ctx.maintenant,
          modeReception: saisie.modeReception,
          adresseLivraison: saisie.adresseLivraison,
        },
      });
      // Instantané après mise à jour (mode, adresse) ; version suivante des BL de la commande
      const source = await sourceDocument(tx, c.id);
      await tx.documentCommande.create({
        data: {
          commandeId: c.id,
          type: "BL",
          numero,
          version: prochaineVersion(c.documents, "BL"),
          bonLivraisonId: bon.id,
          donnees: instantaneBL(source, { numero, le: ctx.maintenant, par: ctx.par || null }) as unknown as Prisma.InputJsonValue,
          emisLe: ctx.maintenant,
          emisPar: ctx.par || null,
        },
      });
      const autres = codes.filter((x) => x !== c.numeroCommande);
      await historique(
        tx,
        c.id,
        c.statut,
        vers,
        "bon_livraison",
        `Bon de livraison ${numero} émis — ${saisie.modeReception === "RETRAIT" ? "retrait client" : "livraison"}` +
          (autres.length > 0 ? ` (avec ${autres.join(", ")})` : ""),
        ctx
      );
    }
    return { id: bon.id, numero };
  });
}

// ─────────────────────────── Suivi : livreur, livraison, annulation ───────────────────────────

export interface SaisieBon {
  livreur?: string;
  creneau?: string;
  consignes?: string;
  recuPar?: string;
  motif?: string;
}

const LABELS: Record<ActionBon, string> = {
  expedier: "Remis au livreur",
  livrer: "Livré",
  annuler: "Bon annulé",
};

/** Applique une action à un bon et à toutes ses commandes (celles dont le BL du bon est encore actif). */
export async function agirSurBon(id: number, action: ActionBon, s: SaisieBon, ctx: Contexte) {
  const bon = await db.bonLivraison.findUnique({ where: { id } });
  if (!bon) throw new ErreurApi(404, "Bon de livraison introuvable");
  const etat = etatBon(bon);
  if (!actionsBon({ etat, modeReception: bon.modeReception }).includes(action)) {
    throw new ErreurApi(409, `Action « ${LABELS[action]} » impossible : bon ${etat.toLowerCase()}`);
  }
  const livreur = s.livreur?.trim() || "";
  const recuPar = s.recuPar?.trim() || "";
  const motif = s.motif?.trim() || "";
  if (action === "expedier" && !livreur) throw new ErreurApi(400, "Champ obligatoire : livreur");
  if (action === "livrer" && !recuPar) throw new ErreurApi(400, "Champ obligatoire : reçu par");
  if (action === "annuler" && !motif) throw new ErreurApi(400, "Champ obligatoire : motif");

  await db.$transaction(async (tx) => {
    const docs = await tx.documentCommande.findMany({
      where: { bonLivraisonId: id, annuleLe: null },
      include: { commande: true },
    });
    const saisie = { livreur, creneau: s.creneau?.trim() || "", consignes: s.consignes?.trim() || "", recuPar, motif };

    if (action === "expedier") {
      await tx.bonLivraison.update({
        where: { id },
        data: { expedieLe: ctx.maintenant, livreurNom: livreur, creneau: saisie.creneau || null },
      });
    } else if (action === "livrer") {
      await tx.bonLivraison.update({ where: { id }, data: { livreLe: ctx.maintenant, recuParNom: recuPar } });
    } else {
      await tx.bonLivraison.update({ where: { id }, data: { annuleLe: ctx.maintenant, motifAnnulation: motif } });
      await tx.documentCommande.updateMany({
        where: { bonLivraisonId: id, annuleLe: null },
        data: { annuleLe: ctx.maintenant, motifAnnulation: `Bon ${bon.numero} annulé : ${motif}` },
      });
    }

    for (const { commande: c } of docs) {
      let vers: string = STATUT_APRES[action]!;
      let data: Prisma.CommandeUpdateInput = {};
      let commentaire = "";
      if (action === "expedier") {
        data = {
          dateExpedition: ctx.maintenant,
          livreurNom: livreur,
          creneauLivraison: saisie.creneau || null,
          consignesLivraison: saisie.consignes || null,
        };
        await appliquerTentative(tx, c.id, "ouvrir", saisie, ctx, c);
        commentaire = `Expédiée avec le bon ${bon.numero} — livreur : ${livreur}`;
      } else if (action === "livrer") {
        data = { dateLivraison: ctx.maintenant, recuParNom: recuPar, blSigneLe: ctx.maintenant };
        if (bon.expedieLe) await appliquerTentative(tx, c.id, "livree", saisie, ctx, c);
        commentaire = `Livrée (bon ${bon.numero}) — reçu par ${recuPar}`;
      } else {
        // Seules les commandes encore en route vers le client reviennent à « Prête pour livraison »
        const enCours = c.statut === STATUTS.BL_EMIS || c.statut === STATUTS.EXPEDIEE;
        if (!enCours) vers = c.statut;
        if (c.statut === STATUTS.EXPEDIEE) {
          await appliquerTentative(tx, c.id, "echec", { motif: `Bon ${bon.numero} annulé : ${motif}` }, ctx, c);
          data = { dateExpedition: null, creneauLivraison: null };
        }
        commentaire = `Bon de livraison ${bon.numero} annulé : ${motif}`;
      }
      await tx.commande.update({ where: { id: c.id }, data: { ...data, statut: vers } });
      await historique(tx, c.id, c.statut, vers, `bon_livraison_${action}`, commentaire, ctx);
    }
  });
}
