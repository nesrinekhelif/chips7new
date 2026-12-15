import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { db } from "@/lib/db";
import { chargerDossiers } from "@/lib/dossier";
import { DELAIS_DEFAUT, fileDeTravail, nombrePretes } from "@/lib/file-travail";
import { getParametres } from "@/lib/parametres";
import { voitMontants } from "@/lib/rbac";

// « Ma file » : ce que l'utilisateur connecté peut faire, commande par commande (lib/file-travail).
// GET /api/file → { elements, total, pretes } ; ?compte=1 → { total } (commandes à traiter, badge du menu) ;
// ?commande=<id> limite à une commande (retour à la file après une action de la fiche).

export const GET = route(async ({ req, session, droits }) => {
  const params = req.nextUrl.searchParams;
  const commandeId = Number(params.get("commande"));
  const charges = await chargerDossiers(Number.isInteger(commandeId) && commandeId > 0 ? { id: commandeId } : {});
  const ids = charges.map((c) => c.commande.id);

  const [p, derniers] = await Promise.all([
    getParametres(),
    // Dernière action de procédure par commande : « depuis quand le dossier attend »
    ids.length > 0
      ? db.historiqueStatut.groupBy({
          by: ["commandeId"],
          where: { commandeId: { in: ids } },
          _max: { dateChangement: true },
        })
      : [],
  ]);
  const depuisDe = new Map(derniers.map((h) => [h.commandeId, h._max.dateChangement]));

  const elements = fileDeTravail(
    charges.map(({ commande, dossier }) => ({
      commande: {
        id: commande.id,
        numeroCommande: commande.numeroCommande,
        clientNom: commande.client?.nom ?? null,
        statut: commande.statut,
        dateCommande: commande.dateCommande,
        depuis: depuisDe.get(commande.id) ?? null,
        dateProduction: commande.dateProduction,
        delaiProductionJ: commande.delaiProductionJ,
        validiteDevisJ: commande.devis[0]?.validiteJ ?? null,
        devis: commande.devis[0]
          ? {
              numero: commande.devis[0].numeroDevis,
              version: commande.devis[0].version,
              montant: Number(commande.devis[0].montant),
              statut: commande.devis[0].statut,
            }
          : null,
      },
      dossier,
    })),
    droits.roles,
    droits.estAdmin,
    {
      delais: {
        // `??` : tant que le client Prisma n'a pas été régénéré après la migration, la colonne est absente
        delaiMaxEtapeJ: p.delaiMaxEtapeJ ?? DELAIS_DEFAUT.delaiMaxEtapeJ,
        delaiEnvoiDevisH: p.delaiEnvoiDevisH,
        validiteDevisJ: p.validiteDevisJ,
      },
    }
  );
  const pretes = nombrePretes(elements);
  if (!voitMontants({ ...droits, droits: session.user.droits })) {
    for (const e of elements) {
      if (e.devis) delete e.devis.montant;
      for (const a of e.actions) delete a.montant;
    }
  }

  if (params.get("compte") === "1") return NextResponse.json({ total: pretes });
  return NextResponse.json({ elements, total: elements.length, pretes });
});
