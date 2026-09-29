import { db } from "./db";
import { DEVIS } from "./devis";
import { whereDevisCourant } from "./devis-serveur";
import { estTypeDocument, type TypeDocument } from "./documents";
import type { Dossier } from "./workflow";

/** Charge une commande, son devis courant et son état évalué par le moteur de procédure (lib/workflow). */
export async function chargerDossier(id: number) {
  const commande = await db.commande.findUnique({
    where: { id },
    include: {
      _count: { select: { fichiers: true } },
      // Devis courant : plus grande version non remplacée (hors avenant abandonné)
      devis: {
        where: whereDevisCourant,
        orderBy: { version: "desc" },
        take: 1,
        include: { _count: { select: { lignes: true } } },
      },
      // Documents actifs (un par type) et tentative de livraison en cours
      documents: { where: { annuleLe: null }, select: { type: true, numero: true } },
      tentativesLivraison: { where: { resultat: null }, select: { id: true }, take: 1 },
      // Facture active (au plus une)
      factures: {
        where: { annuleeLe: null },
        orderBy: { id: "desc" },
        take: 1,
        select: { id: true, numero: true, montantTtc: true },
      },
    },
  });
  if (!commande) return null;
  const devis = commande.devis[0] ?? null;
  const facture = commande.factures[0] ?? null;

  // Version acceptée en vigueur (le devis courant peut être un avenant en cours)
  const devisAccepte =
    devis?.statut === DEVIS.ACCEPTE
      ? devis
      : await db.devis.findFirst({
          where: { commandeId: id, statut: DEVIS.ACCEPTE },
          orderBy: { version: "desc" },
          select: { id: true, montant: true },
        });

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
    devisAvenant: devis?.avenant ?? false,
    devisAccepteMontant: devisAccepte ? Number(devisAccepte.montant) : null,
    factureNumero: facture?.numero ?? null,
    factureMontantTtc: facture ? Number(facture.montantTtc) : null,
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

  return { commande, devis, devisAccepteId: devisAccepte?.id ?? null, facture, dossier };
}
