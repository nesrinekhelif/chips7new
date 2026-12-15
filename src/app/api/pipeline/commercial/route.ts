import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { JOURS_CONFIRMEES, colonneDe } from "@/lib/commercial";
import { chargerDossiers } from "@/lib/dossier";
import { voitMontants } from "@/lib/rbac";
import { CAS_B, STATUTS } from "@/lib/workflow";

// Commercial : demandes reçues, devis en cours et confirmées de la semaine. Montant du devis selon les droits.
export const GET = route(async ({ session, droits }) => {
  const depuis = new Date(Date.now() - JOURS_CONFIRMEES * 86_400_000);
  const voit = voitMontants({ ...droits, droits: session.user.droits });
  const dossiers = await chargerDossiers({
    OR: [
      { statut: { in: [STATUTS.RECUE, STATUTS.DEVIS_ENVOYE] } },
      { statut: STATUTS.CONFIRMEE, dateConfirmation: { gte: depuis } },
    ],
  });

  return NextResponse.json(
    dossiers.flatMap(({ commande: c, dossier: d }) => {
      const colonne = colonneDe(d);
      if (!colonne) return [];
      return [{
        id: c.id,
        numero: c.numeroCommande,
        client: c.client?.nom ?? null,
        colonne,
        devis: d.devisStatut,
        montant: voit && d.devisMontant > 0 ? d.devisMontant : null,
        accuse: c.accuseEnvoyeLe !== null,
        casB: d.typeEntree === CAS_B,
        recue: c.dateCommande.toISOString(),
        date: (c.dateConfirmation ?? c.dateDevisEnvoye ?? c.dateCommande).toISOString(),
      }];
    })
  );
});
