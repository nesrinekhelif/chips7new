import { NextResponse } from "next/server";
import { type Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { ErreurApi, lireCorps, route } from "@/lib/api";
import { DEVIS, STATUTS_DEVIS_LIBRES } from "@/lib/devis";
import { includeLignes, versDevisDTO, whereDevisCourant } from "@/lib/devis-serveur";
import { libererTropPercu, recalculerCommandes } from "@/lib/finances";
import { STATUTS } from "@/lib/workflow";

// Lecture d'un devis (avec lignes et commande). Ses lignes se modifient depuis sa commande : /api/commandes/[id]/devis.
// PATCH : changement de statut direct (liste des devis), sans passer par les actions de la procédure.

export const GET = route<{ id: string }>(async ({ id }) => {
  const devis = await db.devis.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, nom: true } },
      ...includeLignes,
      commande: {
        select: { id: true, numeroCommande: true, statut: true, nomFichier: true, avecFacture: true, codeFichier: true },
      },
    },
  });

  if (!devis) return NextResponse.json({ error: "Devis introuvable" }, { status: 404 });

  const { client, commande, ...reste } = devis;
  return NextResponse.json({ ...versDevisDTO(reste), client, commande });
});

/** Statuts de commande où le statut du devis peut encore changer librement (au plus : acceptée, pas plus loin). */
const COMMANDE_MODIFIABLE: string[] = [STATUTS.RECUE, STATUTS.DEVIS_ENVOYE, STATUTS.CONFIRMEE, STATUTS.ANNULEE];

const schemaStatut = z.object({ statut: z.enum(STATUTS_DEVIS_LIBRES) });

export const PATCH = route<{ id: string }>(
  async ({ req, id, droits }) => {
    const { statut } = await lireCorps(req, schemaStatut);

    const devis = await db.devis.findUnique({ where: { id }, include: { commande: true } });
    if (!devis) throw new ErreurApi(404, "Devis introuvable");
    const commande = devis.commande;
    if (!commande) throw new ErreurApi(409, "Devis sans commande");
    if (devis.avenant) throw new ErreurApi(409, "Avenant : son statut se gère depuis la fiche commande");
    // Annulée après confirmation (abandon en cours de production) : ce n'est plus une affaire de devis
    if (!COMMANDE_MODIFIABLE.includes(commande.statut) || (commande.statut === STATUTS.ANNULEE && devis.statut !== DEVIS.REFUSE)) {
      throw new ErreurApi(409, `Statut non modifiable : la commande est déjà « ${commande.statut} »`);
    }
    const courant = await db.devis.findFirst({
      where: { commandeId: commande.id, ...whereDevisCourant },
      orderBy: { version: "desc" },
      select: { id: true },
    });
    if (courant?.id !== devis.id) throw new ErreurApi(409, "Seule la version en cours du devis change de statut");
    if (devis.statut === statut) return NextResponse.json({ statut });

    const maintenant = new Date();
    const par = droits.nom;
    const rang = STATUTS_DEVIS_LIBRES.indexOf(statut);
    const atteint = (s: (typeof STATUTS_DEVIS_LIBRES)[number]) => statut !== DEVIS.REFUSE && rang >= STATUTS_DEVIS_LIBRES.indexOf(s);
    // Refusé : on garde la trace de l'envoi (le client a répondu à un devis envoyé)
    const envoye = atteint(DEVIS.ENVOYE) || statut === DEVIS.REFUSE;
    const valide = atteint(DEVIS.VALIDE) || statut === DEVIS.REFUSE;

    // Statut de la commande qui correspond au statut du devis
    const statutCommande =
      statut === DEVIS.ACCEPTE
        ? STATUTS.CONFIRMEE
        : statut === DEVIS.REFUSE
          ? STATUTS.ANNULEE
          : statut === DEVIS.ENVOYE
            ? STATUTS.DEVIS_ENVOYE
            : STATUTS.RECUE;

    const garder = <T,>(v: T | null, actif: boolean, defaut: T) => (actif ? (v ?? defaut) : null);

    const donneesDevis: Prisma.DevisUpdateInput = {
      statut,
      proposeLe: garder(devis.proposeLe, atteint(DEVIS.SOUMIS) || valide, maintenant),
      proposePar: garder(devis.proposePar, atteint(DEVIS.SOUMIS) || valide, par),
      dateValidationGerant: garder(devis.dateValidationGerant, valide, maintenant),
      validePar: garder(devis.validePar, valide, par),
      dateReceptionClient: garder(devis.dateReceptionClient, envoye, maintenant),
      dateValidationClient: garder(devis.dateValidationClient, statut === DEVIS.ACCEPTE, maintenant),
      dateRefus: garder(devis.dateRefus, statut === DEVIS.REFUSE, maintenant),
    };

    const donneesCommande: Prisma.CommandeUpdateInput = {
      statut: statutCommande,
      devisValideLe: garder(commande.devisValideLe, valide, maintenant),
      devisValidePar: garder(commande.devisValidePar, valide, par),
      dateDevisEnvoye: garder(commande.dateDevisEnvoye, envoye, maintenant),
      dateConfirmation: garder(commande.dateConfirmation, statut === DEVIS.ACCEPTE, maintenant),
      dateReceptionTechnique: garder(commande.dateReceptionTechnique, statut === DEVIS.ACCEPTE, maintenant),
      dateAnnulation: garder(commande.dateAnnulation, statut === DEVIS.REFUSE, maintenant),
      motifAnnulation: statut === DEVIS.REFUSE ? (commande.motifAnnulation ?? "Non confirmée — devis refusé") : null,
      // Validé : le montant et le délai du devis deviennent ceux de la commande
      ...(valide && { prixChip7: devis.montant, delaiProductionJ: devis.delaiProductionJ ?? null }),
      ...(statutCommande !== commande.statut && { ordreKanban: null }),
    };

    await db.$transaction(async (tx) => {
      await tx.devis.update({ where: { id }, data: donneesDevis });
      await tx.commande.update({ where: { id: commande.id }, data: donneesCommande });
      await tx.historiqueStatut.create({
        data: {
          commandeId: commande.id,
          ancienStatut: commande.statut,
          nouveauStatut: statutCommande,
          action: "statut_devis",
          par,
          commentaire: `Statut du devis changé : ${devis.statut} → ${statut}`,
        },
      });
    });

    if (valide) await recalculerCommandes([commande.id]);
    // Commande annulée : ce qui a été versé redevient un crédit du client (cf. actions de la procédure)
    if (statutCommande === STATUTS.ANNULEE && commande.statut !== STATUTS.ANNULEE) {
      await libererTropPercu(commande.id, "Commande annulée", par);
    }

    return NextResponse.json({ statut, statutCommande });
  },
  { roles: ["administration", "gerant"] }
);
