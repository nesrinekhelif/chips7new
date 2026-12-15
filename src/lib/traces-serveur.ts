// CHIP7 — Traçabilité (11b), accès base et stockage : base de tracés et recommande rapide.
// Règles pures : src/lib/traces.ts.

import { db } from "./db";
import { ErreurApi } from "./api";
import { copyFile, deleteFile, isConfigured } from "./storage";
import { prochainNumero } from "./numerotation";
import { STATUTS } from "./workflow";
import {
  TYPES_TRACE,
  aUnTrace,
  commentaireRecommande,
  copiesPrevues,
  donneesRecommande,
  type TraceCommande,
} from "./traces";

const TYPES = [...TYPES_TRACE] as string[];

/**
 * Commandes ayant au moins un fichier de tracé archivé (une requête groupée, pas de N+1) ;
 * `clientId` limite à un client (onglet Fichiers de la fiche client).
 */
export async function chargerTraces(clientId?: number): Promise<TraceCommande[]> {
  const rows = await db.commande.findMany({
    where: { fichiers: { some: { type: { in: TYPES } } }, ...(clientId ? { clientId } : {}) },
    select: {
      id: true,
      numeroCommande: true,
      clientId: true,
      dateCommande: true,
      nomFichier: true,
      longueurMm: true,
      largeurMm: true,
      typeCarton: true,
      typeMachine: true,
      statut: true,
      client: { select: { nom: true } },
      commandeOrigine: { select: { id: true, numeroCommande: true } },
      _count: { select: { recommandes: true } },
      fichiers: {
        where: { type: { in: TYPES } },
        orderBy: { createdAt: "desc" },
        select: { id: true, nomOriginal: true, type: true, taille: true, createdAt: true },
      },
    },
  });

  return rows.map((r) => ({
    commandeId: r.id,
    numeroCommande: r.numeroCommande,
    clientId: r.clientId,
    clientNom: r.client?.nom ?? null,
    dateCommande: r.dateCommande.toISOString(),
    designation: r.nomFichier,
    longueurMm: r.longueurMm,
    largeurMm: r.largeurMm,
    typeCarton: r.typeCarton,
    typeMachine: r.typeMachine,
    statut: r.statut,
    nbRecommandes: r._count.recommandes,
    origine: r.commandeOrigine,
    recommandable: aUnTrace(r.fichiers),
    fichiers: r.fichiers.map((f) => ({
      id: f.id,
      nom: f.nomOriginal,
      type: f.type,
      taille: Number(f.taille),
      deposeLe: f.createdAt.toISOString(),
    })),
  }));
}

/** Supprime les copies déjà faites (échec d'une copie ou de la transaction). */
async function nettoyer(cles: string[]): Promise<void> {
  await Promise.allSettled(cles.map((k) => deleteFile(k)));
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Recommande rapide (cas A) : nouvelle commande « Reçue » pour le même client, caractéristiques
 * et tracés (TRACE_CLIENT, TRACE_CONVERTI → TRACE_CLIENT, FICHIER_MACHINE) repris de l'origine.
 * Copies MinIO faites dans la transaction (identifiant et code réservés avant les copies pour la clé),
 * supprimées si une copie ou la transaction échoue.
 */
export async function recommander(
  origineId: number,
  opts: { canalReception?: string | null; par?: string | null }
): Promise<{ id: number; numeroCommande: string }> {
  const origine = await db.commande.findUnique({
    where: { id: origineId },
    include: {
      fichiers: { where: { type: { in: TYPES } }, orderBy: { createdAt: "asc" } },
      client: { select: { nom: true, slugStockage: true } },
    },
  });
  if (!origine) throw new ErreurApi(404, "Commande introuvable");
  if (origine.clientId === null) {
    throw new ErreurApi(409, "Cette commande n'a pas de client : rattachez-la à un client avant de la recommander");
  }
  if (!aUnTrace(origine.fichiers)) {
    throw new ErreurApi(
      409,
      "Aucun tracé archivé (tracé client ou converti) : cette commande ne peut pas être recommandée"
    );
  }
  if (!isConfigured()) throw new ErreurApi(503, "Le stockage MinIO n'est pas configuré (MINIO_BUCKET manquant)");

  // Identifiant réservé avant la transaction : les copies vont sous <client>/<date>/<commande>/
  // (une valeur de séquence perdue en cas d'échec ne fait qu'un trou dans les identifiants internes)
  const [{ id: nouvelId }] = await db.$queryRaw<Array<{ id: number }>>`
    SELECT nextval(pg_get_serial_sequence('commandes', 'id'))::int AS id
  `;

  const maintenant = new Date();
  const base = Date.now();
  const par = opts.par || null;
  const faites: string[] = [];

  try {
    return await db.$transaction(
      async (tx) => {
        // Code attribué dans la transaction : il sert au dossier MinIO et n'est pas consommé si la création échoue
        const numeroCommande = await prochainNumero("CMD", tx);
        const copies = copiesPrevues(
          origine.fichiers,
          {
            commandeId: nouvelId,
            numeroCommande,
            dateCommande: maintenant,
            clientId: origine.clientId,
            clientNom: origine.client?.nom ?? null,
            clientSlug: origine.client?.slugStockage ?? null,
          },
          (i) => `${base}-${i}-${Math.random().toString(36).slice(2, 8)}`
        );

        await tx.commande.create({
          data: {
            id: nouvelId,
            numeroCommande,
            ...donneesRecommande(origine, {
              canalReception: opts.canalReception,
              par,
              maintenant,
              avecFichiers: copies.length > 0,
            }),
          },
        });

        try {
          for (const c of copies) {
            await copyFile(c.sourceKey, c.destKey);
            faites.push(c.destKey);
          }
        } catch (e) {
          throw new ErreurApi(502, `Copie des tracés impossible dans le stockage : ${message(e)}`);
        }

        if (copies.length > 0) {
          await tx.commandeFichier.createMany({
            data: copies.map((c) => ({
              commandeId: nouvelId,
              nomOriginal: c.nomOriginal,
              cleStockage: c.destKey,
              taille: c.taille,
              contentType: c.contentType,
              type: c.type,
              deposePar: par,
            })),
          });
        }
        await tx.historiqueStatut.create({
          data: {
            commandeId: nouvelId,
            nouveauStatut: STATUTS.RECUE,
            action: "recommande",
            par,
            commentaire: commentaireRecommande(origine.numeroCommande, opts.canalReception),
          },
        });
        return { id: nouvelId, numeroCommande };
      },
      { timeout: 15000 }
    );
  } catch (e) {
    // Copies faites puis annulées (échec copie ou transaction)
    await nettoyer(faites);
    throw e;
  }
}
