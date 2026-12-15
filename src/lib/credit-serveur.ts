// CHIP7 — Crédit client, accès base : position d'un client et contrôle d'une action de la procédure.
// Règles pures : src/lib/credit.ts.

import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { DEVIS } from "./devis";
import { whereDevisCourant } from "./devis-serveur";
import { soldeClient } from "./finances";
import { STATUTS_DUS } from "./workflow";
import { evaluerCredit, type ControleCredit, type PositionCredit } from "./credit";

const arrondi2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v) || 0);

/**
 * Position de crédit d'un client. `exclureCommandeId` : commande ignorée pour l'ancienneté
 * (celle dont on valide l'avenant n'est pas jugée sur son propre retard).
 */
export async function positionCredit(
  clientId: number,
  opts: { exclureCommandeId?: number } = {}
): Promise<PositionCredit> {
  const client = await db.client.findUnique({
    where: { id: clientId },
    select: { plafondCreance: true, delaiPaiementJours: true },
  });
  const exclure = opts.exclureCommandeId ?? null;

  const [reste, age, solde] = await Promise.all([
    // Reste à payer converti en HT : le montant dû est TTC pour une commande avec facture, HT sinon,
    // le rapport HT / dû est celui du devis accepté (1 sans devis : commande importée)
    db.$queryRaw<Array<{ reste_ht: Prisma.Decimal }>>`
      SELECT COALESCE(SUM(
               GREATEST(COALESCE(c.prix_chip7, 0) - COALESCE(c.verse, 0), 0) * COALESCE(r.ratio, 1)
             ), 0) AS reste_ht
      FROM commandes c
      LEFT JOIN LATERAL (
        SELECT CASE WHEN d.montant > 0 AND d.montant_ht > 0 THEN d.montant_ht / d.montant ELSE 1 END AS ratio
        FROM devis d
        WHERE d.commande_id = c.id AND d.statut = ${DEVIS.ACCEPTE}
        ORDER BY d.version DESC
        LIMIT 1
      ) r ON TRUE
      WHERE c.client_id = ${clientId} AND c.statut = ANY(${STATUTS_DUS}::text[])
    `,
    // Même base que la balance âgée (lib/finances) : jours depuis la date de la commande
    db.$queryRaw<Array<{ age: number | null }>>`
      SELECT MAX(CURRENT_DATE - c.date_commande::date)::int AS age
      FROM commandes c
      WHERE c.client_id = ${clientId} AND c.statut = ANY(${STATUTS_DUS}::text[])
        AND COALESCE(c.prix_chip7, 0) - COALESCE(c.verse, 0) > 0.004
        AND (${exclure}::int IS NULL OR c.id <> ${exclure}::int)
    `,
    soldeClient(clientId),
  ]);

  return {
    plafond: client?.plafondCreance != null ? Number(client.plafondCreance) : null,
    encoursHt: arrondi2(num(reste[0]?.reste_ht) - solde.nonAffecte),
    delaiJours: client?.delaiPaiementJours ?? null,
    plusAncienneJours: age[0]?.age ?? null,
  };
}

/** Montant HT d'un devis (repli sur le montant dû pour un ancien devis sans ventilation). */
const montantHt = (d: { montantHt: Prisma.Decimal; montant: Prisma.Decimal } | null) =>
  d ? (Number(d.montantHt) > 0 ? Number(d.montantHt) : Number(d.montant)) : 0;

/** Ce que l'action ajoute à l'encours : le devis courant (confirmation) ou l'écart de l'avenant (en plus seulement). */
export async function ajoutHtAction(nature: "nouvelle" | "avenant", commandeId: number): Promise<number> {
  const courant = await db.devis.findFirst({
    where: { commandeId, ...whereDevisCourant },
    orderBy: { version: "desc" },
    select: { montantHt: true, montant: true },
  });
  if (nature === "nouvelle") return arrondi2(montantHt(courant));

  const accepte = await db.devis.findFirst({
    where: { commandeId, statut: DEVIS.ACCEPTE },
    orderBy: { version: "desc" },
    select: { montantHt: true, montant: true },
  });
  return arrondi2(Math.max(0, montantHt(courant) - montantHt(accepte)));
}

/**
 * Contrôle de crédit d'une action de la procédure (`ActionDef.controleCredit`) pour le client de la commande.
 * `position` : la position du client au moment du contrôle (pour l'affichage de la jauge).
 */
export async function controlerAction(
  nature: "nouvelle" | "avenant",
  commandeId: number,
  clientId: number
): Promise<ControleCredit & { position: PositionCredit; ajoutHt: number }> {
  const [position, ajoutHt] = await Promise.all([
    positionCredit(clientId, { exclureCommandeId: commandeId }),
    ajoutHtAction(nature, commandeId),
  ]);
  const controle = evaluerCredit(position, ajoutHt, nature === "avenant" ? "cet avenant" : "ce devis");
  return { ...controle, position, ajoutHt };
}

/** Contrôle d'une action au format de l'API (GET …/actions) : raisons du blocage et position du client. */
export async function resumeCredit(
  nature: "nouvelle" | "avenant",
  commandeId: number,
  clientId: number,
  peutDeroger: boolean
) {
  const { bloque, raisons, position, ajoutHt } = await controlerAction(nature, commandeId, clientId);
  return { bloque, raisons, peutDeroger, ajoutHt, ...position };
}
