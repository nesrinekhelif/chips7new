// CHIP7 — Indicateurs (§7) et tableau de bord financier (§6.2) côté serveur.
// Chargement groupé (une requête par famille de lignes, jamais une par commande) sur la fenêtre
// des 12 derniers mois, puis calcul pur (lib/indicateurs).

import { db } from "./db";
import { DEVIS } from "./devis";
import { STATUTS, STATUTS_DUS, STATUTS_NON_CLOTURES } from "./workflow";
import {
  NB_MOIS_TENDANCE,
  bornesMois,
  calculerIndicateurs,
  decalerMois,
  filtrerTableauFinance,
  ligneTableauFinance,
  moisDe,
  totauxTableauFinance,
  type DonneesIndicateurs,
  type FiltresTableauFinance,
  type Mois,
  type ReponseIndicateurs,
  type ReponseTableauFinance,
} from "./indicateurs";

/** Mois courant (heure d'Algérie). */
export const moisCourant = (maintenant = new Date()): Mois => moisDe(maintenant) as Mois;

/**
 * Lignes utiles aux indicateurs entre le début du mois `de` et la fin du mois `a` (inclus).
 * 6 requêtes indépendantes, lancées en parallèle.
 */
export async function chargerDonneesIndicateurs(de: Mois, a: Mois): Promise<DonneesIndicateurs> {
  const periode = { gte: bornesMois(de).debut, lt: bornesMois(a).fin };

  const [commandesEnCours, production, receptions, factures, blSansFacture, devisEnvoyes] = await Promise.all([
    db.commande.count({ where: { statut: { in: STATUTS_NON_CLOTURES } } }),
    db.commande.findMany({
      where: { dateFinProduction: periode },
      select: {
        dateFinProduction: true,
        dateProduction: true,
        documents: { where: { type: "OP", version: 1 }, select: { emisLe: true } },
      },
    }),
    db.commande.findMany({ where: { dateCommande: periode }, select: { dateCommande: true, statut: true } }),
    // Commandes avec facture : facture active émise dans la période
    db.facture.findMany({
      where: { annuleeLe: null, dateEmission: periode, commande: { statut: { not: STATUTS.ANNULEE } } },
      select: {
        commandeId: true,
        dateEmission: true,
        montantHt: true,
        montantTtc: true,
        commande: { select: { prixChip7: true, verse: true } },
      },
    }),
    // Commandes sans facture (dues) : BL v1 émis dans la période
    db.documentCommande.findMany({
      where: {
        type: "BL",
        version: 1,
        emisLe: periode,
        commande: { avecFacture: false, statut: { in: STATUTS_DUS } },
      },
      select: { commandeId: true, emisLe: true, commande: { select: { prixChip7: true, verse: true } } },
    }),
    db.commande.findMany({
      where: { dateDevisEnvoye: periode },
      select: { dateDevisEnvoye: true, statut: true, dateConfirmation: true },
    }),
  ]);

  return {
    commandesEnCours,
    production: production.map((c) => ({
      dateFinProduction: c.dateFinProduction,
      opV1EmisLe: c.documents[0]?.emisLe ?? null,
      dateProduction: c.dateProduction,
    })),
    receptions,
    ca: [
      ...factures.map((f) => ({
        commandeId: f.commandeId,
        source: "FACTURE" as const,
        date: f.dateEmission,
        montantHt: Number(f.montantHt),
        montantTtc: Number(f.montantTtc),
        prix: Number(f.commande.prixChip7),
        verse: Number(f.commande.verse),
      })),
      ...blSansFacture.map((b) => ({
        commandeId: b.commandeId,
        source: "BL" as const,
        date: b.emisLe,
        montantHt: Number(b.commande.prixChip7),
        montantTtc: null,
        prix: Number(b.commande.prixChip7),
        verse: Number(b.commande.verse),
      })),
    ],
    devisEnvoyes,
  };
}

/** GET /api/indicateurs : KPI du mois (et du précédent) + tendance des 12 derniers mois. */
export async function indicateursDuMois(mois: Mois): Promise<ReponseIndicateurs> {
  const donnees = await chargerDonneesIndicateurs(decalerMois(mois, -(NB_MOIS_TENDANCE - 1)), mois);
  return calculerIndicateurs(donnees, mois);
}

/** GET /api/finances/tableau-de-bord : commandes non annulées (§6.2), filtrées, avec totaux. */
export async function tableauDeBordFinancier(filtres: FiltresTableauFinance): Promise<ReponseTableauFinance> {
  const commandes = await db.commande.findMany({
    where: { statut: { not: STATUTS.ANNULEE } },
    orderBy: [{ dateCommande: "desc" }, { id: "desc" }],
    select: {
      id: true,
      numeroCommande: true,
      clientId: true,
      statut: true,
      avecFacture: true,
      dateCommande: true,
      prixChip7: true,
      verse: true,
      client: { select: { nom: true } },
      // Version acceptée en vigueur (la plus récente)
      devis: {
        where: { statut: DEVIS.ACCEPTE },
        orderBy: { version: "desc" },
        take: 1,
        select: { montant: true, acomptePct: true },
      },
      factures: { where: { annuleeLe: null }, orderBy: { id: "desc" }, take: 1, select: { numero: true } },
    },
  });

  const lignes = commandes.map((c) =>
    ligneTableauFinance({
      commandeId: c.id,
      numeroCommande: c.numeroCommande,
      clientId: c.clientId,
      clientNom: c.client?.nom ?? null,
      statut: c.statut,
      avecFacture: c.avecFacture,
      dateCommande: c.dateCommande,
      prix: Number(c.prixChip7),
      verse: Number(c.verse),
      devisMontant: c.devis[0] ? Number(c.devis[0].montant) : null,
      acomptePct: c.devis[0]?.acomptePct ?? 0,
      factureNumero: c.factures[0]?.numero ?? null,
    })
  );

  const clients = new Map<number, string>();
  for (const l of lignes) if (l.clientId !== null) clients.set(l.clientId, l.clientNom ?? `Client #${l.clientId}`);

  const filtrees = filtrerTableauFinance(lignes, filtres);
  return {
    lignes: filtrees,
    totaux: totauxTableauFinance(filtrees),
    clients: [...clients].map(([id, nom]) => ({ id, nom })).sort((a, b) => a.nom.localeCompare(b.nom, "fr")),
  };
}
