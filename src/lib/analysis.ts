// CHIP7 — Service d'analyse business expert
// Produit un contexte complet pour la page /analyse :
// 1. Résumé exécutif & santé financière
// 2. Performance commerciale (évolution, structure)
// 3. Portefeuille clients (concentration, fidélité, nouveaux)
// 4. Performance opérationnelle (flux, cycle, délais)
// 5. Alertes & prévision du CA

import { db } from "./db";
import { Prisma } from "@/generated/prisma/client";
import { encours } from "./finances";
import type { AnalyseContext } from "@/types";
import { STATUTS, STATUTS_DUS, STATUTS_NON_CLOTURES, STATUTS_SORTIS } from "./workflow";

const STATUTS_LIVREES = [STATUTS.LIVREE, STATUTS.CLOTUREE];

// CA et indicateurs financiers : commandes dues seulement (devis confirmé, non annulées).
// Les compteurs d'activité (commandes reçues, clients actifs, délais) portent sur toutes les commandes.
const DUE = Prisma.sql`statut = ANY(${STATUTS_DUS}::text[])`;
const DUE_C = Prisma.sql`c.statut = ANY(${STATUTS_DUS}::text[])`;

function num(v: unknown, def = 0): number {
  if (v === null || v === undefined) return def;
  const n = typeof v === "number" ? v : Number(v);
  return isNaN(n) || !isFinite(n) ? def : n;
}

const MOIS_LABELS = [
  "Jan", "Fév", "Mar", "Avr", "Mai", "Juin",
  "Juil", "Août", "Sep", "Oct", "Nov", "Déc",
];

// ── Prévision du CA (régression linéaire) ──

function previsionSimple(
  mensuel: { mois: string; ca: number }[]
): AnalyseContext["prevision"] {
  const pts = mensuel
    .map((m, i) => ({ x: i, y: m.ca }))
    .filter((p) => p.y > 0);

  if (pts.length < 2 || mensuel.length === 0) return null;

  const n = pts.length;
  const sx = pts.reduce((s, p) => s + p.x, 0);
  const sy = pts.reduce((s, p) => s + p.y, 0);
  const sxx = pts.reduce((s, p) => s + p.x * p.x, 0);
  const sxy = pts.reduce((s, p) => s + p.x * p.y, 0);
  const den = n * sxx - sx * sx;
  if (den === 0) return null;

  const pente = (n * sxy - sx * sy) / den;
  const bary = sx / n;
  const centre = sy / n + pente * (mensuel.length - bary);
  const ecarts = pts.map((p) => (p.y - (sy / n + pente * (p.x - bary))) ** 2);
  const sigma = Math.sqrt(ecarts.reduce((s, e) => s + e, 0) / n);

  const [anStr, moisStr] = mensuel[mensuel.length - 1].mois.split("-");
  let an = parseInt(anStr);
  let mois = parseInt(moisStr);
  if (mois === 12) {
    an += 1;
    mois = 1;
  } else {
    mois += 1;
  }
  const moisSuiv = `${String(an).padStart(4, "0")}-${String(mois).padStart(2, "0")}`;

  return {
    mois: moisSuiv,
    label: `${MOIS_LABELS[mois - 1]} ${an}`,
    prevu: Math.round(centre),
    bas: Math.round(Math.max(0, centre - sigma)),
    haut: Math.round(centre + sigma),
    methode: `régression linéaire sur ${pts.length} mois de CA`,
  };
}

// ── Contexte complet ──

export async function buildContext(): Promise<AnalyseContext> {
  // 1. Agrégats généraux
  const row = await db.$queryRaw<
    Array<{
      nb_total: bigint;
      ca_total: Prisma.Decimal;
      ca_pos: Prisma.Decimal;
      nb_pos: bigint;
      date_debut: Date;
      date_fin: Date;
    }>
  >`
    SELECT COUNT(*) AS nb_total,
           COALESCE(SUM(prix_chip7) FILTER (WHERE ${DUE}), 0) AS ca_total,
           COALESCE(SUM(prix_chip7) FILTER (WHERE ${DUE} AND prix_chip7 > 0), 0) AS ca_pos,
           COUNT(*) FILTER (WHERE ${DUE} AND prix_chip7 > 0) AS nb_pos,
           MIN(date_commande) AS date_debut,
           MAX(date_commande) AS date_fin
    FROM commandes WHERE date_commande IS NOT NULL
  `;
  const r = row[0];
  const nbTotal = Number(r.nb_total);
  const caTotal = num(r.ca_total);
  const caPos = num(r.ca_pos);
  const nbPos = Number(r.nb_pos);
  const panierGlobal = nbPos > 0 ? caPos / nbPos : 0;

  const enc = await encours();
  const verseTotal = enc.verse;
  const avoirsTotal = enc.avoirs;
  const attenteTotal = enc.creances;
  const tropPercuTotal = enc.tropPercu;
  const tauxRecouvrement =
    caTotal > 0
      ? Math.round(Math.max(0, Math.min(100, (100 * (caTotal - attenteTotal)) / caTotal)) * 10) / 10
      : 100;

  const nbClients = await db.client.count();
  const [{ nb: clientsAvecNaissance }] = await db.$queryRaw<Array<{ nb: bigint }>>`
    SELECT COUNT(*) AS nb FROM (
      SELECT client_id FROM commandes
      WHERE client_id IS NOT NULL GROUP BY client_id
    ) t
  `;
  const [{ nb: clientsActifs90j }] = await db.$queryRaw<Array<{ nb: bigint }>>`
    WITH m AS (SELECT MAX(date_commande) AS mx FROM commandes)
    SELECT COUNT(DISTINCT client_id) AS nb FROM commandes, m
    WHERE client_id IS NOT NULL AND date_commande >= m.mx - INTERVAL '90 days'
  `;

  const dateFin = r.date_fin ? r.date_fin.toISOString().split("T")[0] : new Date().toISOString().split("T")[0];
  const anneeRef = dateFin ? parseInt(dateFin.split("-")[0]) : new Date().getFullYear();

  const caAnneeRow = await db.$queryRaw<
    Array<{ ca: Prisma.Decimal; nb: bigint; panier: Prisma.Decimal }>
  >`
    SELECT COALESCE(SUM(prix_chip7), 0) AS ca,
           COUNT(*) AS nb,
           COALESCE(SUM(prix_chip7), 0) / NULLIF(COUNT(*) FILTER (WHERE prix_chip7 > 0), 0) AS panier
    FROM commandes WHERE EXTRACT(YEAR FROM date_commande) = ${anneeRef} AND ${DUE}
  `;
  const caR = caAnneeRow[0];

  const kpis = {
    annee: anneeRef,
    nbTotal,
    caTotal,
    caAnnee: num(caR.ca),
    nbAnnee: Number(caR.nb),
    panierAnnee: num(caR.panier),
    panierGlobal: Math.round(panierGlobal * 10) / 10,
    verse: verseTotal,
    attente: attenteTotal,
    avoirs: avoirsTotal,
    credits: Math.abs(enc.credits),
    tropPercu: tropPercuTotal,
    nbTropPercu: enc.nbTropPercu,
    tauxRecouvrement,
    nbClients,
    clientsAvecNaissance: Number(clientsAvecNaissance),
    clientsActifs90j: Number(clientsActifs90j),
    dateDebut: r.date_debut ? r.date_debut.toISOString().split("T")[0] : "",
    dateFin,
  };

  // 2. Évolution mensuelle
  const rows = await db.$queryRaw<
    Array<{
      mois: string;
      annee: number;
      m_no: number;
      nb: bigint;
      ca: Prisma.Decimal;
      verse: Prisma.Decimal;
      reste: Prisma.Decimal;
      ca_pos: Prisma.Decimal;
      nb_pos: bigint;
    }>
  >`
    SELECT to_char(date_commande, 'YYYY-MM') AS mois,
           EXTRACT(YEAR FROM date_commande)::int AS annee,
           EXTRACT(MONTH FROM date_commande)::int AS m_no,
           COUNT(*) AS nb,
           COALESCE(SUM(prix_chip7) FILTER (WHERE ${DUE}), 0) AS ca,
           COALESCE(SUM(verse), 0) AS verse,
           COALESCE(SUM(reste_a_payer) FILTER (WHERE ${DUE}), 0) AS reste,
           COALESCE(SUM(prix_chip7) FILTER (WHERE ${DUE} AND prix_chip7 > 0), 0) AS ca_pos,
           COUNT(*) FILTER (WHERE ${DUE} AND prix_chip7 > 0) AS nb_pos
    FROM commandes WHERE date_commande IS NOT NULL
    GROUP BY mois, annee, m_no
    ORDER BY mois
  `;

  const mensuel = [];
  let cumul = 0;
  let cumulVerse = 0;
  for (const r of rows) {
    const mNo = Number(r.m_no);
    const ca = num(r.ca);
    const nb = Number(r.nb);
    const verse = num(r.verse);
    const reste = num(r.reste);
    const panier = Number(r.nb_pos) > 0 ? num(r.ca_pos) / Number(r.nb_pos) : 0;
    cumul += ca;
    cumulVerse += verse;
    mensuel.push({
      mois: r.mois,
      annee: r.mois.slice(0, 4),
      label: `${MOIS_LABELS[mNo - 1]} ${r.mois.slice(0, 4)}`,
      nb,
      ca: Math.round(ca * 10) / 10,
      verse: Math.round(verse * 10) / 10,
      reste: Math.round(reste * 10) / 10,
      panier: Math.round(panier * 10) / 10,
      cumul: Math.round(cumul * 10) / 10,
      cumulVerse: Math.round(cumulVerse * 10) / 10,
      momCa: null as number | null,
    });
  }

  for (let i = 1; i < mensuel.length; i++) {
    if (mensuel[i - 1].ca > 0) {
      mensuel[i].momCa = Math.round((100 * (mensuel[i].ca - mensuel[i - 1].ca)) / mensuel[i - 1].ca * 10) / 10;
    }
  }

  const dernierMois = mensuel.length > 0
    ? {
        label: mensuel[mensuel.length - 1].label,
        ca: mensuel[mensuel.length - 1].ca,
        nb: mensuel[mensuel.length - 1].nb,
        panier: mensuel[mensuel.length - 1].panier,
        momCa: mensuel[mensuel.length - 1].momCa,
      }
    : null;

  // 4. Santé financière
  const debiteurs = enc.clients
    .filter((l) => l.balance > 0.004)
    .sort((a, b) => b.balance - a.balance)
    .slice(0, 12)
    .map((l) => ({
      nom: l.nom,
      telephone: l.telephone ?? "",
      nb: l.nbOuvertes,
      reste: l.balance,
    }));

  const etatsPaiementRows = await db.$queryRaw<
    Array<{ etat: string; nb: bigint; reste: Prisma.Decimal }>
  >`
    SELECT CASE
             WHEN reste_a_payer < -0.004 THEN 'Trop-perçu'
             WHEN reste_a_payer <= 0.004 AND verse > 0 THEN 'Payé'
             WHEN verse > 0 AND prix_chip7 > 0 AND reste_a_payer < prix_chip7 THEN 'Partiel'
             ELSE 'Impayé'
           END AS etat, COUNT(*) AS nb, COALESCE(SUM(reste_a_payer), 0) AS reste
    FROM commandes WHERE ${DUE} GROUP BY etat ORDER BY nb DESC
  `;
  const etatsPaiement = etatsPaiementRows.map((r) => ({
    etat: r.etat,
    nb: Number(r.nb),
    reste: num(r.reste),
  }));

  // 5. Portefeuille clients
  const top = await db.$queryRaw<
    Array<{
      id: number;
      nom: string;
      nb: bigint;
      mois_actifs: bigint;
      ca: Prisma.Decimal;
      verse: Prisma.Decimal;
      reste: Prisma.Decimal;
      premiere: Date;
      derniere: Date;
      ca_pos: Prisma.Decimal;
      nb_pos: bigint;
    }>
  >`
    SELECT cl.id, cl.nom,
           COUNT(c.id) FILTER (WHERE ${DUE_C}) AS nb,
           COUNT(DISTINCT to_char(date_commande, 'YYYY-MM')) AS mois_actifs,
           COALESCE(SUM(c.prix_chip7) FILTER (WHERE ${DUE_C}), 0) AS ca,
           COALESCE(SUM(c.verse), 0) AS verse,
           COALESCE(SUM(c.reste_a_payer) FILTER (WHERE ${DUE_C}), 0) AS reste,
           MIN(c.date_commande) AS premiere,
           MAX(c.date_commande) AS derniere,
           COALESCE(SUM(c.prix_chip7) FILTER (WHERE ${DUE_C} AND c.prix_chip7 > 0), 0) AS ca_pos,
           COUNT(*) FILTER (WHERE ${DUE_C} AND c.prix_chip7 > 0) AS nb_pos
    FROM commandes c JOIN clients cl ON c.client_id = cl.id
    GROUP BY cl.id, cl.nom
    HAVING COALESCE(SUM(c.prix_chip7) FILTER (WHERE ${DUE_C}), 0) > 0
    ORDER BY ca DESC LIMIT 12
  `;

  const baseTop = caTotal || top.reduce((s, c) => s + num(c.ca), 0) || 1;
  const topClients = top.map((r) => {
    const ca = num(r.ca);
    const balance = enc.clients.find((c) => c.id === r.id)?.balance ?? num(r.reste);
    return {
      id: r.id,
      nom: r.nom,
      nb: Number(r.nb),
      ca,
      verse: num(r.verse),
      reste: balance,
      part: Math.round((100 * ca) / baseTop * 10) / 10,
      panier: Number(r.nb_pos) > 0 ? num(r.ca_pos) / Number(r.nb_pos) : 0,
      moisActifs: Number(r.mois_actifs),
      premiere: r.premiere ? r.premiere.toISOString().split("T")[0] : "",
      derniere: r.derniere ? r.derniere.toISOString().split("T")[0] : "",
    };
  });

  const concentration = topClients.length > 0
    ? {
        top1Nom: topClients[0].nom,
        top1Ca: topClients[0].ca,
        top1Part: topClients[0].part,
        top3Part: Math.round((100 * topClients.slice(0, 3).reduce((s, c) => s + c.ca, 0)) / baseTop * 10) / 10,
        top5Part: Math.round((100 * topClients.slice(0, 5).reduce((s, c) => s + c.ca, 0)) / baseTop * 10) / 10,
      }
    : null;

  // 6. Performance opérationnelle
  async function duree(expr: string): Promise<number | null> {
    const result = await db.$queryRaw<Array<{ val: number | null }>>`
      SELECT AVG(${Prisma.raw(expr)}) AS val FROM commandes
      WHERE ${Prisma.raw(expr)} IS NOT NULL AND ${Prisma.raw(expr)} >= 0
    `;
    const val = result[0]?.val;
    return val !== null && val !== undefined ? Math.round(num(val) * 10) / 10 : null;
  }

  const cycles = {
    // ::date pour obtenir un nombre de jours (timestamp - timestamp donne un interval)
    saisieReception: await duree("date_reception_technique::date - date_commande::date"),
    receptionProduction: await duree("date_production::date - date_reception_technique::date"),
    productionRecuperation: await duree("date_recuperation::date - date_production::date"),
    recuperationLogistique: await duree("date_logistique::date - date_recuperation::date"),
    logistiqueLivraison: await duree("date_livraison::date - date_logistique::date"),
    cycleTotal: await duree("COALESCE(date_livraison, date_logistique, date_recuperation, date_production)::date - date_commande::date"),
  };

  const delaisRow = await db.$queryRaw<
    Array<{ respect: bigint; depasse: bigint; sans_fin: bigint }>
  >`
    WITH base AS (
      SELECT date_commande, delai_enlevement_j,
             COALESCE(date_livraison, date_logistique, date_recuperation, date_production)::date AS fin
      FROM commandes
      WHERE statut = ANY(${STATUTS_LIVREES}::text[]) AND date_commande IS NOT NULL
        AND delai_enlevement_j > 0
    )
    SELECT COUNT(*) FILTER (WHERE fin IS NOT NULL AND (fin - date_commande::date) <= delai_enlevement_j) AS respect,
           COUNT(*) FILTER (WHERE fin IS NOT NULL AND (fin - date_commande::date) > delai_enlevement_j) AS depasse,
           COUNT(*) FILTER (WHERE fin IS NULL) AS sans_fin
    FROM base
  `;
  const delaisR = delaisRow[0];
  const respect = Number(delaisR?.respect ?? 0);
  const depasse = Number(delaisR?.depasse ?? 0);
  const sansFin = Number(delaisR?.sans_fin ?? 0);
  const totalDelai = respect + depasse;

  const delais = {
    respect,
    depasse,
    sansDonnee: sansFin,
    taux: totalDelai > 0 ? Math.round((100 * respect) / totalDelai * 10) / 10 : null,
  };

  const operational = {
    aChiffrer: await db.commande.count({
      where: { statut: { notIn: STATUTS_SORTIS }, prixChip7: { lte: 0 } },
    }),
    fichiersManquants: await db.commande.count({
      where: { statut: { notIn: STATUTS_SORTIS }, fichierRecu: false },
    }),
    devisAEmettre: await db.commande.count({
      where: {
        statut: { notIn: STATUTS_SORTIS },
        prixChip7: { gt: 0 },
        devis: { none: {} },
      },
    }),
    enCours: await db.commande.count({
      where: { statut: { in: STATUTS_NON_CLOTURES } },
    }),
  };

  return {
    kpis,
    periode: { debut: kpis.dateDebut, fin: kpis.dateFin },
    mensuel,
    dernierMois,
    prevision: previsionSimple(mensuel),
    debiteurs,
    etatsPaiement,
    topClients,
    concentration,
    cycles,
    delais,
    operational,
  };
}
