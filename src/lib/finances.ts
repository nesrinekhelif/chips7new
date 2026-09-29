// CHIP7 — Logique financière : versements, avoirs, balance client
//
// Règle unique :
//   balance client = Σ prix commandes dues − Σ versements actifs − Σ avoirs actifs
//                    + Σ remboursements actifs
//   (> 0 : le client doit ; < 0 : le client est créditeur)
//
// Commande due = devis confirmé et non annulée (STATUTS_DUS). Un versement sur une
// commande non due (acompte avant confirmation, commande annulée) reste compté :
// il apparaît comme crédit du client.
//
// Les tables versements / versement_affectations sont la source de vérité.
// commandes.verse et commandes.resteAPayer en sont le reflet (recalculé ici).
// Une affectation n'est jamais supprimée : elle est « retirée » (retireLe).

import { db } from "./db";
import { Prisma } from "@prisma/client";
import type {
  SoldeClient,
  CreanceRow,
  Encours,
  VersementRow,
} from "@/types";

export class FinanceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FinanceError";
  }
}

export const TYPES = ["versement", "avoir", "remboursement"] as const;
export { MODES } from "./modes";
import { MODES } from "./modes";
import { STATUTS, STATUTS_DUS } from "./workflow";
import { prochainNumero } from "./numerotation";

function D(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  if (isNaN(n) || !isFinite(n)) throw new FinanceError("Montant invalide");
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function num(value: unknown): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return isNaN(n) || !isFinite(n) ? 0 : n;
}

function parseDate(value: string | Date | null | undefined): Date {
  if (!value) return new Date();
  if (value instanceof Date) return value;
  const d = new Date(value);
  if (isNaN(d.getTime())) throw new FinanceError("Date invalide (format AAAA-MM-JJ)");
  return d;
}

// ── Recalculer verse / resteAPayer des commandes ──

export async function recalculerCommandes(commandeIds: number[]) {
  const ids = [...new Set(commandeIds.map(Number))];
  if (ids.length === 0) return;

  await db.$executeRaw`
    UPDATE commandes c SET
      verse = s.total,
      reste_a_payer = COALESCE(c.prix_chip7, 0) - s.total,
      updated_at = CURRENT_TIMESTAMP
    FROM (
      SELECT c2.id, COALESCE(SUM(a.montant) FILTER (WHERE NOT v.annule), 0) AS total
      FROM commandes c2
      LEFT JOIN versement_affectations a ON a.commande_id = c2.id AND a.retire_le IS NULL
      LEFT JOIN versements v ON v.id = a.versement_id
      WHERE c2.id = ANY(${ids}::int[])
      GROUP BY c2.id
    ) s
    WHERE c.id = s.id
  `;
}

// ── Commandes ouvertes (dues, reste > 0) ──
// inclureNonDues : pour une commande désignée explicitement (bouton « Payée »).

export async function commandesOuvertes(clientId: number, inclureNonDues = false) {
  const filtreDues = inclureNonDues ? Prisma.empty : Prisma.sql`AND statut = ANY(${STATUTS_DUS}::text[])`;
  const rows = await db.$queryRaw<Array<{
    id: number;
    numero_commande: string;
    nom_fichier: string;
    date_commande: Date;
    prix: Prisma.Decimal;
    verse: Prisma.Decimal;
    reste: Prisma.Decimal;
  }>>`
    SELECT id, numero_commande, nom_fichier, date_commande,
           ROUND(COALESCE(prix_chip7, 0)::numeric, 2) AS prix,
           ROUND(COALESCE(verse, 0)::numeric, 2) AS verse,
           ROUND((COALESCE(prix_chip7, 0) - COALESCE(verse, 0))::numeric, 2) AS reste
    FROM commandes
    WHERE client_id = ${clientId} ${filtreDues}
      AND COALESCE(prix_chip7, 0) - COALESCE(verse, 0) > 0.004
    ORDER BY date_commande, id
  `;
  return rows.map((r) => ({
    id: r.id,
    numeroCommande: r.numero_commande,
    nomFichier: r.nom_fichier,
    dateCommande: r.date_commande,
    prix: num(r.prix),
    verse: num(r.verse),
    reste: num(r.reste),
  }));
}

// ── Affectation FIFO ──

export async function affecterFIFO(
  clientId: number,
  montant: number
): Promise<{ commandeId: number; montant: number }[]> {
  let reste = D(montant);
  const result: { commandeId: number; montant: number }[] = [];
  const ouvertes = await commandesOuvertes(clientId);
  for (const cmd of ouvertes) {
    if (reste <= 0) break;
    const part = Math.min(reste, D(cmd.reste));
    if (part > 0) {
      result.push({ commandeId: cmd.id, montant: part });
      reste -= part;
    }
  }
  return result;
}

// ── Enregistrer un versement / avoir / remboursement ──

export async function enregistrer(
  clientId: number,
  montant: number,
  opts: {
    type?: (typeof TYPES)[number];
    dateVersement?: string;
    mode?: string;
    reference?: string;
    note?: string;
    source?: string;
    saisiPar?: string;
    affectations?: { commandeId: number; montant: number }[];
    autoriserTropPercu?: boolean;
  } = {}
): Promise<number> {
  const type = opts.type ?? "versement";
  if (!TYPES.includes(type)) throw new FinanceError("Type inconnu");

  const client = await db.client.findUnique({ where: { id: clientId } });
  if (!client) throw new FinanceError("Client introuvable");

  const mt = D(montant);
  if (mt <= 0) throw new FinanceError("Le montant doit être supérieur à 0");

  const jour = parseDate(opts.dateVersement);
  if (type !== "avoir" && opts.mode && !MODES.includes(opts.mode as any)) {
    throw new FinanceError(`Mode de paiement inconnu : ${opts.mode}`);
  }
  if (type === "avoir" && !(opts.note ?? "").trim()) {
    throw new FinanceError("Le motif de l'avoir est obligatoire");
  }

  let parts: { commandeId: number; montant: number }[];
  if (opts.affectations === undefined) {
    parts = await affecterFIFO(clientId, mt);
  } else {
    parts = await validerAffectations(clientId, mt, opts.affectations, opts.autoriserTropPercu);
  }

  // Versement, reçu (REC, suite sans trou : numéro non consommé en cas d'échec) et affectations ensemble
  const versement = await db.$transaction(async (tx) => {
    const numeroRecu = type === "avoir" ? null : await prochainNumero("REC", tx);
    const v = await tx.versement.create({
      data: {
        clientId,
        type,
        dateVersement: jour,
        montant: new Prisma.Decimal(mt),
        mode: opts.mode ?? null,
        reference: (opts.reference ?? "").trim() || null,
        note: (opts.note ?? "").trim() || null,
        source: opts.source ?? "saisie",
        saisiPar: opts.saisiPar ?? null,
        numeroRecu,
      },
    });
    for (const p of parts) {
      await tx.versementAffectation.create({
        data: {
          versementId: v.id,
          commandeId: p.commandeId,
          montant: new Prisma.Decimal(p.montant),
        },
      });
    }
    return v;
  });

  await recalculerCommandes(parts.map((p) => p.commandeId));
  return versement.id;
}

// ── Valider des affectations manuelles ──

async function validerAffectations(
  clientId: number,
  montant: number,
  affectations: { commandeId: number; montant: number }[],
  autoriserTropPercu = false
): Promise<{ commandeId: number; montant: number }[]> {
  let total = 0;
  const parCommande: Record<number, number> = {};
  const propres: { commandeId: number; montant: number }[] = [];

  for (const item of affectations) {
    const cmdId = parseInt(String(item.commandeId));
    const part = D(item.montant);
    if (part <= 0) throw new FinanceError("Chaque montant affecté doit être supérieur à 0");

    const cmd = await db.commande.findUnique({
      where: { id: cmdId },
      select: { clientId: true, numeroCommande: true, prixChip7: true, verse: true },
    });
    if (!cmd || cmd.clientId !== clientId) {
      throw new FinanceError(`La commande ${cmdId} n'appartient pas à ce client`);
    }

    parCommande[cmdId] = (parCommande[cmdId] ?? 0) + part;
    const reste = D(cmd.prixChip7) - D(cmd.verse);
    if (parCommande[cmdId] > reste && !autoriserTropPercu) {
      throw new FinanceError(
        `Le montant affecté à la commande ${cmd.numeroCommande} dépasse son reste à payer (${reste.toFixed(2)} DA)`
      );
    }
    propres.push({ commandeId: cmdId, montant: part });
    total += part;
  }

  if (total > montant) {
    throw new FinanceError("Le total affecté dépasse le montant du versement");
  }
  return propres;
}

// ── Annuler un versement ──

export async function annuler(versementId: number, motif: string, par?: string): Promise<boolean> {
  const m = (motif ?? "").trim();
  if (!m) throw new FinanceError("Un motif d'annulation est obligatoire");

  const v = await db.versement.findUnique({ where: { id: versementId } });
  if (!v) return false;
  if (v.annule) throw new FinanceError("Ce versement est déjà annulé");

  await db.versement.update({
    where: { id: versementId },
    data: { annule: true, annuleMotif: m, annulePar: par, annuleLe: new Date() },
  });

  const affectations = await db.versementAffectation.findMany({
    where: { versementId, retireLe: null },
    select: { commandeId: true },
  });
  await recalculerCommandes(affectations.map((a) => a.commandeId));
  return true;
}

// ── Solde d'un client ──

export async function soldeClient(clientId: number): Promise<SoldeClient> {
  const row = await db.$queryRaw<
    Array<{
      facture: Prisma.Decimal;
      verse: Prisma.Decimal;
      avoirs: Prisma.Decimal;
      rembourse: Prisma.Decimal;
      affecte: Prisma.Decimal;
    }>
  >`
    SELECT
      (SELECT COALESCE(ROUND(SUM(prix_chip7)::numeric, 2), 0) FROM commandes
        WHERE client_id = ${clientId} AND statut = ANY(${STATUTS_DUS}::text[])) AS facture,
      (SELECT COALESCE(SUM(montant), 0) FROM versements WHERE client_id = ${clientId} AND type = 'versement' AND NOT annule) AS verse,
      (SELECT COALESCE(SUM(montant), 0) FROM versements WHERE client_id = ${clientId} AND type = 'avoir' AND NOT annule) AS avoirs,
      (SELECT COALESCE(SUM(montant), 0) FROM versements WHERE client_id = ${clientId} AND type = 'remboursement' AND NOT annule) AS rembourse,
      -- Seules les affectations à des commandes dues « consomment » l'argent du client
      (SELECT COALESCE(SUM(a.montant), 0) FROM versement_affectations a
        JOIN versements v ON v.id = a.versement_id
        JOIN commandes c ON c.id = a.commande_id
        WHERE v.client_id = ${clientId} AND NOT v.annule AND a.retire_le IS NULL
          AND c.statut = ANY(${STATUTS_DUS}::text[])) AS affecte
  `;
  const r = row[0];
  const facture = num(r.facture);
  const verse = num(r.verse);
  const avoirs = num(r.avoirs);
  const rembourse = num(r.rembourse);
  const affecte = num(r.affecte);

  return {
    totalFacture: facture,
    totalVerse: verse,
    totalAvoirs: avoirs,
    totalRembourse: rembourse,
    balance: D(facture - verse - avoirs + rembourse),
    nonAffecte: D(verse + avoirs - affecte - rembourse),
  };
}

// ── Créances (vieillissement par client) ──

export async function creances(): Promise<CreanceRow[]> {
  const rows = await db.$queryRaw<
    Array<{
      id: number;
      nom: string;
      telephone: string | null;
      facture: Prisma.Decimal;
      verse: Prisma.Decimal;
      avoirs: Prisma.Decimal;
      balance: Prisma.Decimal;
      t1: Prisma.Decimal;
      t2: Prisma.Decimal;
      t3: Prisma.Decimal;
      t4: Prisma.Decimal;
      nb_ouvertes: bigint;
      plus_ancienne: number | null;
      dernier: Date | null;
    }>
  >`
    WITH cmd AS (
      SELECT client_id,
             ROUND(COALESCE(prix_chip7, 0)::numeric, 2) AS prix,
             GREATEST(ROUND((COALESCE(prix_chip7, 0) - COALESCE(verse, 0))::numeric, 2), 0) AS reste,
             (CURRENT_DATE - date_commande::date) AS age
      FROM commandes
      WHERE client_id IS NOT NULL AND statut = ANY(${STATUTS_DUS}::text[])
    ), agg AS (
      SELECT client_id,
             SUM(prix) AS facture,
             SUM(reste) FILTER (WHERE age <= 30) AS t1,
             SUM(reste) FILTER (WHERE age > 30 AND age <= 60) AS t2,
             SUM(reste) FILTER (WHERE age > 60 AND age <= 90) AS t3,
             SUM(reste) FILTER (WHERE age > 90) AS t4,
             COUNT(*) FILTER (WHERE reste > 0) AS nb_ouvertes,
             MAX(age) FILTER (WHERE reste > 0) AS plus_ancienne
      FROM cmd GROUP BY client_id
    ), vs AS (
      SELECT client_id,
             SUM(montant) FILTER (WHERE type = 'versement') AS verse,
             SUM(montant) FILTER (WHERE type = 'avoir') AS avoirs,
             SUM(montant) FILTER (WHERE type = 'remboursement') AS rembourse,
             MAX(date_versement) FILTER (WHERE type = 'versement') AS dernier
      FROM versements WHERE NOT annule GROUP BY client_id
    )
    SELECT cl.id, cl.nom, cl.telephone,
           COALESCE(agg.facture, 0) AS facture,
           COALESCE(vs.verse, 0) AS verse,
           COALESCE(vs.avoirs, 0) AS avoirs,
           COALESCE(agg.facture, 0) - COALESCE(vs.verse, 0) - COALESCE(vs.avoirs, 0)
             + COALESCE(vs.rembourse, 0) AS balance,
           COALESCE(agg.t1, 0) AS t1, COALESCE(agg.t2, 0) AS t2,
           COALESCE(agg.t3, 0) AS t3, COALESCE(agg.t4, 0) AS t4,
           COALESCE(agg.nb_ouvertes, 0) AS nb_ouvertes,
           agg.plus_ancienne, vs.dernier
    FROM clients cl
    LEFT JOIN agg ON agg.client_id = cl.id
    LEFT JOIN vs ON vs.client_id = cl.id
    WHERE agg.client_id IS NOT NULL OR vs.client_id IS NOT NULL
    ORDER BY balance DESC, cl.nom
  `;

  return rows.map((r) => ({
    id: r.id,
    nom: r.nom,
    telephone: r.telephone,
    facture: num(r.facture),
    verse: num(r.verse),
    avoirs: num(r.avoirs),
    balance: num(r.balance),
    t1: num(r.t1),
    t2: num(r.t2),
    t3: num(r.t3),
    t4: num(r.t4),
    nbOuvertes: Number(r.nb_ouvertes),
    plusAncienne: r.plus_ancienne,
    dernier: r.dernier ? r.dernier.toISOString().split("T")[0] : null,
  }));
}

// ── Encours global ──

export async function encours(): Promise<Encours> {
  const lignes = await creances();
  const sansClient = await db.$queryRaw<Array<{ total: Prisma.Decimal }>>`
    SELECT COALESCE(SUM(GREATEST(COALESCE(prix_chip7, 0) - COALESCE(verse, 0), 0)), 0) AS total
    FROM commandes WHERE client_id IS NULL AND statut = ANY(${STATUTS_DUS}::text[])
  `;
  // Trop-perçu par commande : versé au-delà du dû (0 pour une commande non due)
  const reg = await db.$queryRaw<
    Array<{
      verse: Prisma.Decimal;
      avoirs: Prisma.Decimal;
      trop: Prisma.Decimal;
      nb_trop: bigint;
    }>
  >`
    WITH du AS (
      SELECT COALESCE(verse, 0) AS verse,
             CASE WHEN statut = ANY(${STATUTS_DUS}::text[]) THEN COALESCE(prix_chip7, 0) ELSE 0 END AS montant_du
      FROM commandes
    )
    SELECT
      (SELECT COALESCE(SUM(montant), 0) FROM versements WHERE type = 'versement' AND NOT annule) AS verse,
      (SELECT COALESCE(SUM(montant), 0) FROM versements WHERE type = 'avoir' AND NOT annule) AS avoirs,
      (SELECT COALESCE(SUM(verse - montant_du), 0) FROM du WHERE verse > montant_du + 0.004) AS trop,
      (SELECT COUNT(*) FROM du WHERE verse > montant_du + 0.004) AS nb_trop
  `;
  const r = reg[0];

  const creancesTotal =
    lignes.filter((l) => l.balance > 0.004).reduce((s, l) => s + l.balance, 0) +
    num(sansClient[0].total);

  return {
    creances: D(creancesTotal),
    credits: D(lignes.filter((l) => l.balance < -0.004).reduce((s, l) => s + l.balance, 0)),
    tropPercu: num(r.trop),
    nbTropPercu: Number(r.nb_trop),
    verse: num(r.verse),
    avoirs: num(r.avoirs),
    clients: lignes,
  };
}

// ── Solder une commande (bouton « Payée ») ──

export async function solderCommande(
  commandeId: number,
  par?: string,
  mode = "Espèces",
  reference?: string,
  utiliserCredit = true
): Promise<{ credit: number; verse: number }> {
  const cmd = await db.commande.findUnique({
    where: { id: commandeId },
    select: { id: true, clientId: true, prixChip7: true, verse: true },
  });
  if (!cmd) throw new FinanceError("Commande introuvable");

  const resultat = { credit: 0, verse: 0 };
  const reste = D(D(cmd.prixChip7) - D(cmd.verse));
  if (reste <= 0) return resultat;

  if (!cmd.clientId) {
    await db.commande.update({
      where: { id: commandeId },
      data: { verse: cmd.prixChip7, resteAPayer: new Prisma.Decimal(0) },
    });
    resultat.verse = reste;
    return resultat;
  }

  if (utiliserCredit) {
    resultat.credit = await affecterCredit(cmd.clientId, [commandeId]);
    const nouveauReste = reste - resultat.credit;
    if (nouveauReste > 0) {
      const vid = await enregistrer(cmd.clientId, nouveauReste, {
        mode: mode || "Espèces",
        reference,
        source: "saisie",
        saisiPar: par,
        note: "Commande marquée payée",
        affectations: [{ commandeId, montant: nouveauReste }],
      });
      resultat.verse = nouveauReste;
    }
  } else {
    const vid = await enregistrer(cmd.clientId, reste, {
      mode: mode || "Espèces",
      reference,
      source: "saisie",
      saisiPar: par,
      note: "Commande marquée payée",
      affectations: [{ commandeId, montant: reste }],
    });
    resultat.verse = reste;
  }

  return resultat;
}

// ── Détacher une commande (bouton « Non payée ») ──

export async function detacherCommande(commandeId: number, motif: string, par?: string) {
  const m = (motif ?? "").trim();
  if (!m) {
    throw new FinanceError("Un motif est obligatoire pour remettre la commande en « non payée »");
  }

  const cmd = await db.commande.findUnique({
    where: { id: commandeId },
    select: { clientId: true },
  });
  if (!cmd) throw new FinanceError("Commande introuvable");

  if (!cmd.clientId) {
    await db.commande.update({
      where: { id: commandeId },
      data: { verse: new Prisma.Decimal(0), resteAPayer: undefined },
    });
    return;
  }

  const affectations = await db.$queryRaw<
    Array<{
      id: number;
      versement_id: number;
      autres: bigint;
    }>
  >`
    SELECT a.id, a.versement_id,
           (SELECT COUNT(*) FROM versement_affectations b
            WHERE b.versement_id = a.versement_id AND b.commande_id <> ${commandeId}
              AND b.retire_le IS NULL) AS autres
    FROM versement_affectations a JOIN versements v ON v.id = a.versement_id
    WHERE a.commande_id = ${commandeId} AND NOT v.annule AND a.retire_le IS NULL
  `;

  for (const ligne of affectations) {
    if (Number(ligne.autres) === 0) {
      await annuler(ligne.versement_id, `Commande remise en « non payée » : ${m}`, par);
    } else {
      await db.versementAffectation.update({
        where: { id: ligne.id },
        data: { retireLe: new Date(), retirePar: par, retireMotif: m },
      });
    }
  }
  await recalculerCommandes([commandeId]);
}

// ── Affecter crédit disponible ──

export async function affecterCredit(
  clientId: number,
  commandeIds?: number[]
): Promise<number> {
  const ouvertes = await commandesOuvertes(clientId, commandeIds !== undefined);
  const cible = commandeIds
    ? ouvertes.filter((c) => commandeIds.includes(c.id))
    : ouvertes;

  const restes = cible.map((c) => ({ id: c.id, reste: D(c.reste) }));
  let total = 0;
  const touchees = new Set<number>();

  const credits = await creditDisponible(clientId);
  for (const credit of credits) {
    let dispo = D(credit.dispo);
    for (const ligne of restes) {
      if (dispo <= 0) break;
      const part = Math.min(dispo, ligne.reste);
      if (part <= 0) continue;
      await db.versementAffectation.create({
        data: {
          versementId: credit.id,
          commandeId: ligne.id,
          montant: new Prisma.Decimal(part),
        },
      });
      ligne.reste -= part;
      dispo -= part;
      total += part;
      touchees.add(ligne.id);
    }
  }
  await recalculerCommandes([...touchees]);
  return D(total);
}

// ── Crédit disponible d'un client ──

async function creditDisponible(
  clientId: number
): Promise<{ id: number; dispo: number }[]> {
  const lignes = await db.$queryRaw<
    Array<{ id: number; dispo: Prisma.Decimal }>
  >`
    SELECT v.id, v.montant - COALESCE(SUM(a.montant), 0) AS dispo
    FROM versements v
    LEFT JOIN versement_affectations a ON a.versement_id = v.id AND a.retire_le IS NULL
    WHERE v.client_id = ${clientId} AND NOT v.annule AND v.type IN ('versement', 'avoir')
    GROUP BY v.id
    HAVING v.montant - COALESCE(SUM(a.montant), 0) > 0
    ORDER BY v.date_versement, v.id
  `;

  const rembRow = await db.$queryRaw<Array<{ total: Prisma.Decimal }>>`
    SELECT COALESCE(SUM(montant), 0) FROM versements
    WHERE client_id = ${clientId} AND type = 'remboursement' AND NOT annule
  `;
  let rembourse = D(rembRow[0].total);

  const resultat: { id: number; dispo: number }[] = [];
  for (const l of lignes) {
    const dispo = D(l.dispo);
    const pris = Math.min(dispo, rembourse);
    rembourse -= pris;
    if (dispo - pris > 0) {
      resultat.push({ id: l.id, dispo: D(dispo - pris) });
    }
  }
  return resultat;
}

// ── Libérer trop-perçu ──

export async function libererTropPercu(
  commandeId: number,
  motif = "Prix de la commande revu à la baisse",
  par?: string
): Promise<number> {
  const cmd = await db.commande.findUnique({
    where: { id: commandeId },
    select: { prixChip7: true, verse: true, statut: true },
  });
  if (!cmd) return 0;

  // Commande annulée : rien n'est dû, tout le versé redevient crédit client.
  // Un acompte avant confirmation reste attaché à sa commande.
  const du = cmd.statut === STATUTS.ANNULEE ? 0 : Math.max(D(cmd.prixChip7), 0);
  const exces = D(D(cmd.verse) - du);
  if (exces <= 0) return 0;

  const lignes = await db.$queryRaw<
    Array<{ id: number; versement_id: number; montant: Prisma.Decimal }>
  >`
    SELECT a.id, a.versement_id, a.montant
    FROM versement_affectations a JOIN versements v ON v.id = a.versement_id
    WHERE a.commande_id = ${commandeId} AND NOT v.annule AND a.retire_le IS NULL
    ORDER BY v.date_versement DESC, v.id DESC, a.id DESC
  `;

  let libere = 0;
  let resteExces = exces;
  for (const ligne of lignes) {
    if (resteExces <= 0) break;
    const montant = D(ligne.montant);
    const retrait = Math.min(resteExces, montant);

    await db.versementAffectation.update({
      where: { id: ligne.id },
      data: { retireLe: new Date(), retirePar: par, retireMotif: motif },
    });

    if (montant - retrait > 0) {
      await db.versementAffectation.create({
        data: {
          versementId: ligne.versement_id,
          commandeId,
          montant: new Prisma.Decimal(montant - retrait),
        },
      });
    }
    resteExces -= retrait;
    libere += retrait;
  }
  await recalculerCommandes([commandeId]);
  return D(libere);
}

// ── Liste des versements d'un client ──

export async function listeVersements(clientId: number, inclureAnnules = true) {
  const where = inclureAnnules ? { clientId } : { clientId, annule: false };
  const versements = await db.versement.findMany({
    where,
    orderBy: [{ dateVersement: "desc" }, { id: "desc" }],
  });

  const withAffecte = await Promise.all(
    versements.map(async (v) => {
      const result = await db.versementAffectation.aggregate({
        where: { versementId: v.id, retireLe: null },
        _sum: { montant: true },
      });
      return {
        ...v,
        affecte: num(result._sum.montant),
      };
    })
  );

  return withAffecte.map((v) => ({
    id: v.id,
    clientId: v.clientId,
    type: v.type,
    dateVersement: v.dateVersement.toISOString().split("T")[0],
    montant: num(v.montant),
    mode: v.mode,
    reference: v.reference,
    note: v.note,
    source: v.source,
    saisiPar: v.saisiPar,
    annule: v.annule,
    annuleMotif: v.annuleMotif,
    annulePar: v.annulePar,
    annuleLe: v.annuleLe?.toISOString() ?? null,
    numeroRecu: v.numeroRecu,
    affecte: v.affecte,
  })) as VersementRow[];
}

// ── Changer le client d'une commande ──

export async function changerClient(commandeId: number, nouveauClientId: number | null) {
  const cmd = await db.commande.findUnique({
    where: { id: commandeId },
    select: { clientId: true },
  });
  if (!cmd || cmd.clientId === nouveauClientId) return;

  const versements = await db.$queryRaw<
    Array<{
      id: number;
      montant: Prisma.Decimal;
      affecte: Prisma.Decimal;
      autres: bigint;
    }>
  >`
    SELECT v.id, v.montant,
           (SELECT COALESCE(SUM(b.montant), 0) FROM versement_affectations b
            WHERE b.versement_id = v.id AND b.retire_le IS NULL) AS affecte,
           (SELECT COUNT(*) FROM versement_affectations b
            WHERE b.versement_id = v.id AND b.retire_le IS NULL
              AND b.commande_id <> ${commandeId}) AS autres
    FROM versements v
    WHERE NOT v.annule AND v.id IN (
      SELECT versement_id FROM versement_affectations
      WHERE commande_id = ${commandeId} AND retire_le IS NULL
    )
  `;

  if (nouveauClientId === null && versements.length > 0) {
    throw new FinanceError("Impossible de retirer le client : la commande a des versements");
  }

  for (const v of versements) {
    if (Number(v.autres) > 0 || D(v.montant) !== D(v.affecte)) {
      throw new FinanceError(
        "Changement de client impossible : un versement de cette commande couvre aussi d'autres commandes ou contient du crédit. Annulez ou réaffectez-le d'abord."
      );
    }
  }

  for (const v of versements) {
    await db.versement.update({
      where: { id: v.id },
      data: { clientId: nouveauClientId! },
    });
  }
  await db.commande.update({
    where: { id: commandeId },
    data: { clientId: nouveauClientId },
  });
}
