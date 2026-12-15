import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { db } from "@/lib/db";
import { colonneDe, echeance, trierAtelier } from "@/lib/atelier";
import type { DonneesOP } from "@/lib/documents";
import { CAS_B, STATUTS } from "@/lib/workflow";

// Atelier et production : les commandes du tracé (service technique) à « Prête pour livraison », avec leur OP en vigueur.
// Pas de montant : l'atelier n'a pas accès aux finances.
export const GET = route(async () => {
  const commandes = await db.commande.findMany({
    where: {
      OR: [
        { statut: { in: [STATUTS.CONFIRMEE, STATUTS.EN_PRODUCTION, STATUTS.PRETE_LIVRAISON] } },
        // Cas B : conception du tracé demandée avant le devis (même règle que colonneDe)
        { statut: STATUTS.RECUE, typeEntree: CAS_B, demandeTraceLe: { not: null }, traceValideLe: null },
      ],
    },
    select: {
      id: true,
      numeroCommande: true,
      statut: true,
      typeEntree: true,
      demandeTraceLe: true,
      demandeTraceNote: true,
      traceValideLe: true,
      traceValideClientLe: true,
      emplacementStockage: true,
      dateProduction: true,
      delaiProductionJ: true,
      dateFinProduction: true,
      nbReprises: true,
      typeLame: true,
      matiereSupport: true,
      typeMachine: true,
      typeCarton: true,
      longueurMm: true,
      largeurMm: true,
      client: { select: { nom: true } },
      fichiers: { where: { type: "FICHIER_MACHINE" }, select: { id: true }, take: 1 },
      documents: {
        where: { type: "OP", annuleLe: null },
        orderBy: { version: "desc" },
        take: 1,
        select: { id: true, numero: true, donnees: true },
      },
    },
  });

  const formes = commandes.flatMap((c) => {
    const colonne = colonneDe(c);
    if (!colonne) return [];
    const op = c.documents[0];
    const d = (op?.donnees ?? {}) as Partial<DonneesOP>;
    return [{
      id: c.id,
      numero: c.numeroCommande,
      client: c.client?.nom ?? null,
      lancement: c.dateProduction?.toISOString() ?? null,
      echeance: echeance(c.dateProduction, c.delaiProductionJ)?.toISOString() ?? null,
      colonne,
      casB: c.typeEntree === CAS_B,
      traceValide: c.traceValideLe !== null,
      fichierMachineDepose: c.fichiers.length > 0,
      consignes: c.demandeTraceNote,
      emplacement: c.emplacementStockage,
      reprises: c.nbReprises,
      lame: c.typeLame,
      matiere: c.matiereSupport,
      machine: c.typeMachine,
      carton: c.typeCarton,
      longueurMm: c.longueurMm,
      largeurMm: c.largeurMm,
      quantite: d.quantite ?? null,
      fichierMachine: d.fichierMachine ?? null,
      observation: d.observation ?? null,
      op: op ? { id: op.id, numero: op.numero } : null,
    }];
  });

  return NextResponse.json(trierAtelier(formes));
});
