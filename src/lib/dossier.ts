import { db } from "./db";
import type { Dossier } from "./workflow";

/** Charge une commande et son état évalué par le moteur de procédure (lib/workflow). */
export async function chargerDossier(id: number) {
  const commande = await db.commande.findUnique({
    where: { id },
    include: { _count: { select: { fichiers: true } } },
  });
  if (!commande) return null;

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

  return { commande, dossier };
}
