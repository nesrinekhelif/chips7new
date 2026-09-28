import { db } from "./db";
import { DEVIS } from "./devis";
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
    },
  });
  if (!commande) return null;
  const devis = commande.devis[0] ?? null;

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
