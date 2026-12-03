import { NextResponse } from "next/server";
import { z } from "zod";
import { lireCorps, route } from "@/lib/api";
import { emettreFactureGroupee } from "@/lib/factures-serveur";
import { db } from "@/lib/db";
import { chargerDossiers } from "@/lib/dossier";
import { versFactureDTO } from "@/lib/factures";
import { actionsDisponibles, peutAgir } from "@/lib/workflow";

// Page Factures : commandes soldées sans facture active (à facturer) et factures émises.
// L'émission passe par l'action de procédure `emettre_facture` (POST /api/commandes/[id]/actions) :
// `emission` reprend le format de GET /api/commandes/[id]/actions.

const EMETTRE = "emettre_facture";

export const GET = route(async ({ droits }) => {
  const { roles, estAdmin } = droits;

  const [charges, factures] = await Promise.all([
    // Commandes soldées sans facture active (avec ou sans TVA), clôturées comprises ; l'action décide de l'éligibilité
    chargerDossiers(
      { factures: { none: { annuleeLe: null } }, resteAPayer: { lte: 0.004 }, prixChip7: { gt: 0 } },
      true
    ),
    db.facture.findMany({
      include: { commande: { select: { id: true, numeroCommande: true, client: { select: { nom: true } } } } },
      orderBy: [{ dateEmission: "desc" }, { id: "desc" }],
    }),
  ]);

  const aFacturer = charges
    .filter(({ dossier }) => actionsDisponibles(dossier).some((x) => x.id === EMETTRE))
    .map(({ commande, dossier }) => {
    const a = actionsDisponibles(dossier).find((x) => x.id === EMETTRE);
    return {
      id: commande.id,
      numeroCommande: commande.numeroCommande,
      nomFichier: commande.nomFichier,
      clientNom: commande.client?.nom ?? null,
      statut: commande.statut,
      dateCommande: commande.dateCommande.toISOString(),
      prix: dossier.prix,
      reste: dossier.reste,
      blNumero: dossier.docActifs?.BL ?? null,
      emission: a
        ? {
            id: a.id,
            label: a.label,
            description: a.description,
            etape: a.etape,
            vers: a.vers ?? null,
            variante: a.variante ?? "default",
            roles: a.roles,
            champs: a.champs ?? [],
            conditions: a.conditions?.(dossier) ?? [],
            avertissements: a.avertissements?.(dossier) ?? [],
            autorise: peutAgir(a, roles, estAdmin),
          }
        : null,
    };
  });

  // Facture groupée : une seule entrée par numéro (montants cumulés, toutes les commandes listées)
  const groupes = new Map<string, (typeof factures)[number][]>();
  for (const f of factures) groupes.set(f.numero, [...(groupes.get(f.numero) ?? []), f]);
  const somme = (lignes: (typeof factures)[number][], cle: "montantHt" | "montantTva" | "montantTtc") =>
    Math.round(lignes.reduce((s, l) => s + Number(l[cle]), 0) * 100) / 100;

  return NextResponse.json({
    aFacturer,
    factures: [...groupes.values()].map((lignes) => {
      const f = lignes[0];
      return {
        ...versFactureDTO(f),
        montantHt: somme(lignes, "montantHt"),
        montantTva: somme(lignes, "montantTva"),
        montantTtc: somme(lignes, "montantTtc"),
        commandeId: f.commande.id,
        numeroCommande: f.commande.numeroCommande,
        commandes: lignes.map((l) => ({ id: l.commande.id, numeroCommande: l.commande.numeroCommande })),
        clientNom: f.commande.client?.nom ?? null,
      };
    }),
  });
});

const groupeSchema = z.object({
  commandeIds: z.array(z.coerce.number().int().positive()).min(2, "Sélectionnez au moins deux commandes").max(50),
});

// Facture groupée : une facture pour plusieurs commandes soldées d'un même client
export const POST = route(async ({ req, droits }) => {
  const { commandeIds } = await lireCorps(req, groupeSchema);
  const r = await emettreFactureGroupee(commandeIds, droits, { maintenant: new Date(), par: droits.nom });
  return NextResponse.json(r, { status: 201 });
});
