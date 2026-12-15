import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { chargerDossiers } from "@/lib/dossier";
import { JOURS_CLOTUREES, STATUTS_FINANCE, colonneDe } from "@/lib/encaissement";
import { voitMontants } from "@/lib/rbac";
import { STATUTS } from "@/lib/workflow";

// Finance : commandes remises ou livrées jusqu'à la clôture (et clôturées de la semaine). Montants selon les droits.
export const GET = route(async ({ session, droits }) => {
  const depuis = new Date(Date.now() - JOURS_CLOTUREES * 86_400_000);
  const voit = voitMontants({ ...droits, droits: session.user.droits });
  const dossiers = await chargerDossiers(
    {
      OR: [
        { statut: { in: STATUTS_FINANCE.filter((s) => s !== STATUTS.CLOTUREE) } },
        { statut: STATUTS.CLOTUREE, dateCloture: { gte: depuis } },
      ],
    },
    true
  );

  return NextResponse.json(
    dossiers.flatMap(({ commande: c, dossier: d }) => {
      const colonne = colonneDe(d);
      if (!colonne) return [];
      return [{
        id: c.id,
        numero: c.numeroCommande,
        client: c.client?.nom ?? null,
        colonne,
        statut: c.statut,
        avecFacture: d.avecFacture,
        facture: d.factureNumero ?? null,
        prix: voit ? d.prix : null,
        reste: voit ? d.reste : null,
        date: (c.dateCloture ?? c.dateLivraison ?? c.dateLogistique)?.toISOString() ?? null,
      }];
    })
  );
});
