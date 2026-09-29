import { Prisma } from "@prisma/client";
import { db } from "./db";
import { ErreurApi } from "./api";
import { DEVIS } from "./devis";
import { instantaneFacture, versFactureDTO, type SourceFacture } from "./factures";
import { acompte, rapprochement, statutFinancier } from "./finance-statut";
import { prochainNumero } from "./numerotation";
import { getParametres } from "./parametres";
import type { Contexte } from "./workflow";

// Factures côté serveur : émission / annulation dans la transaction des actions,
// et lecture du suivi financier d'une commande (GET /api/commandes/[id]/finance).

/**
 * Émet la facture de la commande : numéro FAC (suite sans trou, dans la transaction),
 * instantané depuis la version de devis acceptée, le BL actif et les paramètres de l'entreprise.
 */
export async function emettreFacture(tx: Prisma.TransactionClient, commandeId: number, ctx: Contexte) {
  const c = await tx.commande.findUniqueOrThrow({
    where: { id: commandeId },
    include: {
      client: { select: { nom: true, adresse: true, telephone: true, email: true } },
      documents: { where: { type: "BL", annuleLe: null }, orderBy: { version: "desc" }, take: 1, select: { numero: true } },
      factures: { where: { annuleeLe: null }, select: { id: true } },
      devis: {
        where: { statut: DEVIS.ACCEPTE },
        orderBy: { version: "desc" },
        take: 1,
        include: { lignes: { orderBy: { id: "asc" } } },
      },
    },
  });
  // Garde-fous (déjà contrôlés par les conditions de l'action)
  if (c.factures.length > 0) throw new ErreurApi(409, "Une facture active existe déjà pour cette commande");
  const devis = c.devis[0];
  if (!devis) throw new ErreurApi(409, "Aucun devis accepté : facture impossible");

  const p = await getParametres(tx);
  const numero = await prochainNumero("FAC", tx, ctx.maintenant);
  const source: SourceFacture = {
    numeroCommande: c.numeroCommande,
    nomFichier: c.nomFichier,
    numeroBL: c.documents[0]?.numero ?? null,
    entreprise: {
      raisonSociale: p.raisonSociale,
      adresse: p.adresse,
      telephone: p.telephone,
      email: p.email,
      identifiantFiscal: p.identifiantFiscal,
    },
    devise: p.devise,
    client: c.client,
    devis: {
      numeroDevis: devis.numeroDevis,
      coefficient: devis.coefficient,
      montantHt: Number(devis.montantHt),
      tauxTva: devis.tauxTva,
      montantTva: Number(devis.montantTva),
      montantTtc: Number(devis.montantTtc),
      conditionsPaiement: devis.conditionsPaiement,
      lignes: devis.lignes.map((l) => ({
        designation: l.designation,
        typeCalcul: l.typeCalcul,
        quantite: l.quantite,
        prixUnitaire: Number(l.prixUnitaire),
      })),
    },
  };
  const donnees = instantaneFacture(source, { numero, le: ctx.maintenant, par: ctx.par || null });

  return tx.facture.create({
    data: {
      commandeId,
      numero,
      dateEmission: ctx.maintenant,
      emisPar: ctx.par || null,
      devisId: devis.id,
      blNumero: source.numeroBL,
      montantHt: new Prisma.Decimal(donnees.montantHt),
      tauxTva: donnees.tauxTva,
      montantTva: new Prisma.Decimal(donnees.montantTva),
      montantTtc: new Prisma.Decimal(donnees.montantTtc),
      donnees: donnees as unknown as Prisma.InputJsonValue,
    },
  });
}

/** Annule la facture active (jamais supprimée) ; renvoie son numéro. */
export async function annulerFacture(tx: Prisma.TransactionClient, commandeId: number, motif: string, ctx: Contexte) {
  const active = await tx.facture.findFirst({ where: { commandeId, annuleeLe: null }, orderBy: { id: "desc" } });
  if (!active) throw new ErreurApi(409, "Aucune facture active à annuler");
  await tx.facture.update({
    where: { id: active.id },
    data: { annuleeLe: ctx.maintenant, annuleePar: ctx.par || null, motifAnnulation: motif.trim() || "Annulation" },
  });
  return active.numero;
}

/** Factures de la commande, récentes d'abord. */
export function facturesDeLaCommande(commandeId: number) {
  return db.facture.findMany({ where: { commandeId }, orderBy: [{ dateEmission: "desc" }, { id: "desc" }] });
}

const jour = (d: Date) => d.toISOString().split("T")[0];

/**
 * Réponse de GET /api/commandes/[id]/finance : statut financier, acompte, rapprochement,
 * factures (active + toutes) et versements affectés à la commande (avec numéro de reçu).
 * null si la commande n'existe pas.
 */
export async function financeDeLaCommande(commandeId: number) {
  const commande = await db.commande.findUnique({
    where: { id: commandeId },
    select: { id: true, statut: true, avecFacture: true, prixChip7: true, verse: true, resteAPayer: true },
  });
  if (!commande) return null;

  const [factures, devisAccepte, affectations] = await Promise.all([
    facturesDeLaCommande(commandeId),
    db.devis.findFirst({
      where: { commandeId, statut: DEVIS.ACCEPTE },
      orderBy: { version: "desc" },
      select: { montant: true, acomptePct: true },
    }),
    db.versementAffectation.findMany({
      where: { commandeId, retireLe: null, versement: { annule: false } },
      include: { versement: true },
      orderBy: [{ versement: { dateVersement: "desc" } }, { versementId: "desc" }],
    }),
  ]);

  const prix = Number(commande.prixChip7);
  const verse = Number(commande.verse);
  const reste = Number(commande.resteAPayer);
  const dtos = factures.map(versFactureDTO);
  const facture = dtos.find((f) => f.actif) ?? null;

  // Un versement peut avoir plusieurs affectations sur la même commande : cumul
  const parVersement = new Map<
    number,
    { id: number; numeroRecu: string | null; date: string; montant: number; mode: string | null; type: string; montantAffecte: number }
  >();
  for (const a of affectations) {
    const v = a.versement;
    const ligne = parVersement.get(v.id);
    if (ligne) ligne.montantAffecte += Number(a.montant);
    else
      parVersement.set(v.id, {
        id: v.id,
        numeroRecu: v.numeroRecu,
        date: jour(v.dateVersement),
        montant: Number(v.montant),
        mode: v.mode,
        type: v.type,
        montantAffecte: Number(a.montant),
      });
  }
  const versements = [...parVersement.values()].map((v) => ({
    ...v,
    montantAffecte: Math.round(v.montantAffecte * 100) / 100,
  }));

  return {
    statutFinancier: statutFinancier({
      statut: commande.statut,
      prix,
      verse,
      reste,
      avecFacture: commande.avecFacture,
      factureActive: facture !== null,
    }),
    acompte: acompte({ montant: prix, acomptePct: devisAccepte?.acomptePct ?? 0, verse }),
    rapprochement: rapprochement({
      montantDevis: devisAccepte ? Number(devisAccepte.montant) : null,
      prix,
      montantFacture: facture ? facture.montantTtc : null,
      encaisse: verse,
    }),
    facture,
    factures: dtos,
    versements,
    // Compléments pour l'affichage du bloc Finance
    prix,
    verse,
    reste,
    avecFacture: commande.avecFacture,
    acomptePct: devisAccepte?.acomptePct ?? 0,
  };
}
