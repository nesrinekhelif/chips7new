import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { db } from "@/lib/db";
import { JOURS_LIVREES, STATUTS_LOGISTIQUE, colonneDe } from "@/lib/logistique";
import { STATUTS } from "@/lib/workflow";

// Logistique : de la forme prête à la livraison, avec le BL en vigueur. Pas de montant.
export const GET = route(async () => {
  const depuis = new Date(Date.now() - JOURS_LIVREES * 86_400_000);
  const commandes = await db.commande.findMany({
    where: {
      statut: { in: STATUTS_LOGISTIQUE },
      NOT: { statut: STATUTS.LIVREE, OR: [{ dateLivraison: null }, { dateLivraison: { lt: depuis } }] },
    },
    orderBy: [{ dateLogistique: "asc" }, { id: "asc" }],
    select: {
      id: true,
      numeroCommande: true,
      statut: true,
      modeReception: true,
      adresseLivraison: true,
      creneauRetrait: true,
      creneauLivraison: true,
      livreurNom: true,
      recuParNom: true,
      emplacementStockage: true,
      dateLogistique: true,
      dateExpedition: true,
      dateLivraison: true,
      client: { select: { nom: true, adresse: true, telephone: true } },
      documents: {
        where: { type: "BL", annuleLe: null },
        orderBy: { version: "desc" },
        take: 1,
        select: { id: true, numero: true },
      },
    },
  });

  return NextResponse.json(
    commandes.flatMap((c) => {
      const colonne = colonneDe(c.statut);
      if (!colonne) return [];
      return [{
        id: c.id,
        numero: c.numeroCommande,
        client: c.client?.nom ?? null,
        telephone: c.client?.telephone ?? null,
        colonne,
        mode: c.modeReception,
        adresse: c.adresseLivraison ?? c.client?.adresse ?? null,
        creneau: c.modeReception === "RETRAIT" ? c.creneauRetrait : c.creneauLivraison,
        livreur: c.livreurNom,
        recuPar: c.recuParNom,
        emplacement: c.emplacementStockage,
        date: (c.dateLivraison ?? c.dateExpedition ?? c.dateLogistique)?.toISOString() ?? null,
        bl: c.documents[0] ?? null,
      }];
    })
  );
});
