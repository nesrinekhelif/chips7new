import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { DEVIS } from "./devis";
import { whereDevisCourant } from "./devis-serveur";
import { estTypeDocument, type TypeDocument } from "./documents";
import { acompte } from "./finance-statut";
import { STATUTS_NON_CLOTURES, type Dossier } from "./workflow";

/** Relations lues pour évaluer une commande (commun à `chargerDossier` et `chargerDossiers`). */
const includeDossier = {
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
} satisfies Prisma.CommandeInclude;

type CommandeDossier = Prisma.CommandeGetPayload<{ include: typeof includeDossier }>;
type DevisAccepte = { id: number; montant: Prisma.Decimal; acomptePct: number };

/** État évalué (lib/workflow) à partir de la commande chargée, de la version acceptée et des fichiers par type. */
function versDossier(
  commande: CommandeDossier,
  devisAccepte: DevisAccepte | null,
  fichiers: Record<string, number>
): Dossier {
  const devis = commande.devis[0] ?? null;
  const facture = commande.factures[0] ?? null;

  const prix = Number(commande.prixChip7);
  const reste = Number(commande.resteAPayer);

  const docActifs: Partial<Record<TypeDocument, string>> = {};
  for (const doc of commande.documents) if (estTypeDocument(doc.type)) docActifs[doc.type] = doc.numero;

  return {
    statut: commande.statut,
    origine: commande.origine,
    typeEntree: commande.typeEntree,
    avecFacture: commande.avecFacture,
    clientId: commande.clientId,
    prix,
    reste,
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
    // Acompte du devis accepté, déduction faite de ce qui est déjà versé
    acompteRestant: acompte({ montant: prix, acomptePct: devisAccepte?.acomptePct ?? 0, verse: prix - reste }).restant,
    accuseEnvoyeLe: commande.accuseEnvoyeLe,
    devisValideLe: commande.devisValideLe,
    dateDevisEnvoye: commande.dateDevisEnvoye,
    dateConfirmation: commande.dateConfirmation,
    demandeTraceLe: commande.demandeTraceLe,
    traceValideLe: commande.traceValideLe,
    traceValideClientLe: commande.traceValideClientLe,
    dateFinProduction: commande.dateFinProduction,
    controleQualiteLe: commande.controleQualiteLe,
    modeReception: commande.modeReception,
    livreurNom: commande.livreurNom,
    recuParNom: commande.recuParNom,
    blSigneLe: commande.blSigneLe,
  };
}

/** Charge une commande, son devis courant et son état évalué par le moteur de procédure (lib/workflow). */
export async function chargerDossier(id: number) {
  const commande = await db.commande.findUnique({ where: { id }, include: includeDossier });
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
          select: { id: true, montant: true, acomptePct: true },
        });

  // Nombre de fichiers par type (TYPES_FICHIER)
  const parType = await db.commandeFichier.groupBy({
    by: ["type"],
    where: { commandeId: id },
    _count: { _all: true },
  });
  const fichiers: Record<string, number> = {};
  for (const g of parType) fichiers[g.type] = g._count._all;

  const dossier = versDossier(commande, devisAccepte, fichiers);
  return { commande, devis, devisAccepteId: devisAccepte?.id ?? null, facture, dossier };
}

/**
 * Charge en lot les dossiers des commandes non clôturées et non annulées (filtre `where` en plus) :
 * trois requêtes groupées (commandes, versions acceptées, fichiers par type), jamais une par commande.
 */
export async function chargerDossiers(where: Prisma.CommandeWhereInput = {}, inclureCloturees = false) {
  const commandes = await db.commande.findMany({
    where: inclureCloturees ? where : { AND: [where, { statut: { in: STATUTS_NON_CLOTURES } }] },
    include: { ...includeDossier, client: { select: { nom: true } } },
    orderBy: { dateCommande: "asc" },
  });
  if (commandes.length === 0) return [];
  const ids = commandes.map((c) => c.id);

  const [acceptes, parType] = await Promise.all([
    // Versions acceptées, plus grande version d'abord : la première rencontrée par commande est en vigueur
    db.devis.findMany({
      where: { commandeId: { in: ids }, statut: DEVIS.ACCEPTE },
      orderBy: { version: "desc" },
      select: { id: true, montant: true, acomptePct: true, commandeId: true },
    }),
    db.commandeFichier.groupBy({
      by: ["commandeId", "type"],
      where: { commandeId: { in: ids } },
      _count: { _all: true },
    }),
  ]);

  const accepteDe = new Map<number, DevisAccepte>();
  for (const d of acceptes) {
    if (d.commandeId !== null && !accepteDe.has(d.commandeId)) accepteDe.set(d.commandeId, d);
  }
  const fichiersDe = new Map<number, Record<string, number>>();
  for (const g of parType) {
    const f = fichiersDe.get(g.commandeId) ?? {};
    f[g.type] = g._count._all;
    fichiersDe.set(g.commandeId, f);
  }

  return commandes.map((commande) => ({
    commande,
    dossier: versDossier(commande, accepteDe.get(commande.id) ?? null, fichiersDe.get(commande.id) ?? {}),
  }));
}
