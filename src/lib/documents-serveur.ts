import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { DEVIS } from "./devis";
import {
  instantane,
  numeroDocumentVersion,
  prochaineVersion,
  versDocumentDTO,
  versTentativeDTO,
  type SourceDocument,
} from "./documents";
import { factureVersDocument } from "./factures";
import type { ActionDef, Contexte, DemandeDocument, Saisie } from "./workflow";

// Documents figés (OP, BL) et tentatives de livraison côté serveur :
// écriture dans la transaction des actions (route actions) et lecture au format API.

/** Commande + compléments lus pour construire un instantané (après application des effets). */
export async function sourceDocument(tx: Prisma.TransactionClient, commandeId: number) {
  const c = await tx.commande.findUniqueOrThrow({
    where: { id: commandeId },
    include: {
      client: { select: { nom: true, telephone: true, adresse: true } },
      fichiers: {
        where: { type: "FICHIER_MACHINE" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { nomOriginal: true },
      },
      // Version acceptée en vigueur (un avenant en cours n'est pas encore accepté)
      devis: {
        where: { statut: DEVIS.ACCEPTE },
        orderBy: { version: "desc" },
        take: 1,
        select: { statut: true, numeroDevis: true },
      },
    },
  });
  const devis = c.devis[0];
  const source: SourceDocument = {
    numeroCommande: c.numeroCommande,
    nomFichier: c.nomFichier,
    typeEntree: c.typeEntree,
    quantite: c.quantite,
    typeMachine: c.typeMachine,
    typeCarton: c.typeCarton,
    typeLame: c.typeLame,
    matiereSupport: c.matiereSupport,
    effetMiroir: c.effetMiroir,
    largeurContourMm: c.largeurContourMm,
    longueurMm: c.longueurMm,
    largeurMm: c.largeurMm,
    surfaceM2: c.surfaceM2,
    metrageCoupantMm: c.metrageCoupantMm,
    metrageRainantMm: c.metrageRainantMm,
    metragePerforantMm: c.metragePerforantMm,
    metrageMousseNoireMm: c.metrageMousseNoireMm,
    metrageMousseMm: c.metrageMousseMm,
    delaiProductionJ: c.delaiProductionJ,
    observation: c.observation,
    modeReception: c.modeReception,
    adresseLivraison: c.adresseLivraison,
    client: c.client,
    fichierMachine: c.fichiers[0]?.nomOriginal ?? null,
    numeroDevisAccepte: devis?.statut === DEVIS.ACCEPTE ? devis.numeroDevis : null,
  };
  return source;
}

/**
 * Émet les documents demandés par une action : le document actif du même type est annulé
 * (motif de remplacement), puis la version suivante est créée avec son instantané.
 * À appeler dans la transaction, après la mise à jour de la commande.
 */
export async function emettreDocuments(
  tx: Prisma.TransactionClient,
  commandeId: number,
  demandes: DemandeDocument[],
  ctx: Contexte
) {
  if (demandes.length === 0) return [];
  const source = await sourceDocument(tx, commandeId);
  const existants = await tx.documentCommande.findMany({
    where: { commandeId },
    select: { id: true, type: true, version: true, annuleLe: true },
  });

  const crees = [];
  for (const demande of demandes) {
    const actifs = existants.filter((d) => d.type === demande.type && d.annuleLe === null);
    if (actifs.length > 0) {
      await tx.documentCommande.updateMany({
        where: { id: { in: actifs.map((d) => d.id) } },
        data: { annuleLe: ctx.maintenant, motifAnnulation: demande.motifRemplacement?.trim() || "Réémission" },
      });
      for (const d of actifs) d.annuleLe = ctx.maintenant;
    }
    const version = prochaineVersion(existants, demande.type);
    const numero = numeroDocumentVersion(demande.type, source.numeroCommande, version);
    const donnees = instantane(demande.type, source, { numero, le: ctx.maintenant, par: ctx.par || null });
    const doc = await tx.documentCommande.create({
      data: {
        commandeId,
        type: demande.type,
        numero,
        version,
        donnees: donnees as unknown as Prisma.InputJsonValue,
        emisLe: ctx.maintenant,
        emisPar: ctx.par || null,
      },
    });
    existants.push({ id: doc.id, type: doc.type, version: doc.version, annuleLe: null });
    crees.push(doc);
  }
  return crees;
}

const txt = (s: Saisie, k: string) => String(s[k] ?? "").trim();

/**
 * Tentative de livraison : `ouvrir` à la remise au livreur, `livree` / `echec` au retour.
 * `commande` : état avant l'action (livreur, créneau, date d'expédition), pour reconstituer
 * une tentative absente (expédition antérieure aux tentatives).
 */
export async function appliquerTentative(
  tx: Prisma.TransactionClient,
  commandeId: number,
  mode: NonNullable<ActionDef["tentative"]>,
  s: Saisie,
  ctx: Contexte,
  commande: { livreurNom: string | null; creneauLivraison: string | null; dateExpedition: Date | null }
) {
  const enCours = await tx.tentativeLivraison.findFirst({
    where: { commandeId, resultat: null },
    orderBy: [{ priseEnChargeLe: "desc" }, { id: "desc" }],
  });

  if (mode === "ouvrir") {
    // Une seule tentative en cours : une précédente restée ouverte est close en échec
    if (enCours) {
      await tx.tentativeLivraison.update({
        where: { id: enCours.id },
        data: { resultat: "ECHEC", resultatLe: ctx.maintenant, motif: "Remplacée par une nouvelle remise au livreur" },
      });
    }
    return tx.tentativeLivraison.create({
      data: {
        commandeId,
        livreurNom: txt(s, "livreur"),
        creneau: txt(s, "creneau") || null,
        consignes: txt(s, "consignes") || null,
        priseEnChargeLe: ctx.maintenant,
        saisiPar: ctx.par || null,
      },
    });
  }

  const cloture = {
    resultat: mode === "livree" ? "LIVREE" : "ECHEC",
    resultatLe: ctx.maintenant,
    motif: mode === "echec" ? txt(s, "motif") || null : null,
    recuParNom: mode === "livree" ? txt(s, "recuPar") || null : null,
  };
  if (enCours) return tx.tentativeLivraison.update({ where: { id: enCours.id }, data: cloture });
  return tx.tentativeLivraison.create({
    data: {
      commandeId,
      livreurNom: commande.livreurNom?.trim() || "Non renseigné",
      creneau: commande.creneauLivraison,
      priseEnChargeLe: commande.dateExpedition ?? ctx.maintenant,
      saisiPar: ctx.par || null,
      ...cloture,
    },
  });
}

/**
 * Réponse de GET /api/commandes/[id]/documents : documents (OP, BL et factures en type « FAC »)
 * et tentatives, récents d'abord.
 */
export async function documentsDeLaCommande(commandeId: number) {
  const [documents, factures, tentatives] = await Promise.all([
    db.documentCommande.findMany({ where: { commandeId }, orderBy: [{ emisLe: "desc" }, { id: "desc" }] }),
    db.facture.findMany({ where: { commandeId }, orderBy: [{ dateEmission: "asc" }, { id: "asc" }] }),
    db.tentativeLivraison.findMany({ where: { commandeId }, orderBy: [{ priseEnChargeLe: "desc" }, { id: "desc" }] }),
  ]);
  // Version d'une facture = rang d'émission pour la commande
  const tous = [
    ...documents.map(versDocumentDTO),
    ...factures.map((f, i) => factureVersDocument(f, i + 1)),
  ].sort((a, b) => b.emisLe.localeCompare(a.emisLe) || b.id - a.id);
  return { documents: tous, tentatives: tentatives.map(versTentativeDTO) };
}
