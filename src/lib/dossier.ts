import { db } from "./db";
import { DEVIS } from "./devis";
import { estTypeDocument, type TypeDocument } from "./documents";
import type { Dossier } from "./workflow";

/** Charge une commande, son devis courant et son état évalué par le moteur de procédure (lib/workflow). */
export async function chargerDossier(id: number) {
  const commande = await db.commande.findUnique({
    where: { id },
    include: {
      _count: { select: { fichiers: true } },
      // Devis courant : plus grande version non remplacée
      devis: {
        where: { statut: { not: DEVIS.REMPLACE } },
        orderBy: { version: "desc" },
        take: 1,
        include: { _count: { select: { lignes: true } } },
      },
      // Documents actifs (un par type) et tentative de livraison en cours
      documents: { where: { annuleLe: null }, select: { type: true, numero: true } },
      tentativesLivraison: { where: { resultat: null }, select: { id: true }, take: 1 },
    },
  });
  if (!commande) return null;
  const devis = commande.devis[0] ?? null;

  // Nombre de fichiers par type (TYPES_FICHIER)
  const parType = await db.commandeFichier.groupBy({
    by: ["type"],
    where: { commandeId: id },
    _count: { _all: true },
  });
  const fichiers: Record<string, number> = {};
  for (const g of parType) fichiers[g.type] = g._count._all;

  const docActifs: Partial<Record<TypeDocument, string>> = {};
  for (const doc of commande.documents) if (estTypeDocument(doc.type)) docActifs[doc.type] = doc.numero;

  const dossier: Dossier = {
    statut: commande.statut,
    origine: commande.origine,
    typeEntree: commande.typeEntree,
    avecFacture: commande.avecFacture,
    clientId: commande.clientId,
    prix: Number(commande.prixChip7),
    reste: Number(commande.resteAPayer),
    reference: commande.codeFichier?.trim() || null,
    nbFichiers: commande._count.fichiers,
    fichiers,
    docActifs,
    livraisonEnCours: commande.tentativesLivraison.length > 0,
    devisStatut: devis?.statut ?? null,
    devisMontant: devis ? Number(devis.montant) : 0,
    devisNbLignes: devis?._count.lignes ?? 0,
    devisDelaiProductionJ: devis?.delaiProductionJ ?? null,
    accuseEnvoyeLe: commande.accuseEnvoyeLe,
    devisValideLe: commande.devisValideLe,
    dateDevisEnvoye: commande.dateDevisEnvoye,
    dateConfirmation: commande.dateConfirmation,
    traceValideLe: commande.traceValideLe,
    traceValideClientLe: commande.traceValideClientLe,
    dateFinProduction: commande.dateFinProduction,
    controleQualiteLe: commande.controleQualiteLe,
    modeReception: commande.modeReception,
    livreurNom: commande.livreurNom,
    recuParNom: commande.recuParNom,
    blSigneLe: commande.blSigneLe,
  };

  return { commande, devis, dossier };
}
