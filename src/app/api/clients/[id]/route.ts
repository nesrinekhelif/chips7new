import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ErreurApi, lireCorps, route } from "@/lib/api";
import { peutDeroger } from "@/lib/credit";
import { clientUpdateSchema } from "@/lib/validations/client";

export const GET = route<{ id: string }>(async ({ id }) => {
  const client = await db.client.findUnique({
    where: { id },
    include: {
      commandes: {
        orderBy: { dateCommande: "desc" },
        take: 50,
      },
      interactions: {
        orderBy: { dateInteraction: "desc" },
        take: 30,
      },
    },
  });

  if (!client) return NextResponse.json({ error: "Client introuvable" }, { status: 404 });

  return NextResponse.json(client);
});

export const PUT = route<{ id: string }>(async ({ req, id, droits }) => {
  const existing = await db.client.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Client introuvable" }, { status: 404 });

  const body = await lireCorps(req);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }

  // Erreur de validation → 400 { error, fieldErrors } (géré par route())
  const parsed = clientUpdateSchema.parse(body);

  // Les préprocesseurs (mode, coefficient) remplissent des valeurs par défaut :
  // on ne garde que les champs réellement envoyés pour ne rien écraser.
  const sent = new Set(Object.keys(body));
  const data = Object.fromEntries(
    Object.entries(parsed).filter(([key, value]) => sent.has(key) && value !== undefined)
  );

  // Plafond de créance et délai de paiement : réservés au gérant ou à l'administrateur (valeur inchangée tolérée :
  // le formulaire renvoie tous les champs)
  const nombreOuNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const creditModifie =
    ("plafondCreance" in data && nombreOuNull(data.plafondCreance) !== nombreOuNull(existing.plafondCreance)) ||
    ("delaiPaiementJours" in data && nombreOuNull(data.delaiPaiementJours) !== nombreOuNull(existing.delaiPaiementJours));
  if (creditModifie && !peutDeroger(droits.roles, droits.estAdmin)) {
    throw new ErreurApi(403, "Plafond de créance et délai de paiement : réservés au gérant ou à l'administrateur");
  }

  const updated = await db.client.update({ where: { id }, data });

  return NextResponse.json({ id: updated.id, message: "Client mis à jour" });
}, { roles: ["administration", "gerant", "finance"] });

export const DELETE = route<{ id: string }>(
  async ({ id }) => {
    // Verrou sur la ligne client : une commande / un devis / un versement créé en parallèle
    // (clé étrangère → FOR KEY SHARE) attend la fin de la transaction au lieu de passer entre
    // la vérification et la suppression (commandes/devis passeraient sinon à client_id NULL).
    const result = await db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM clients WHERE id = ${id} FOR UPDATE`;
      if (locked.length === 0) return { status: 404 as const };

      const client = await tx.client.findUniqueOrThrow({
        where: { id },
        select: {
          nom: true,
          _count: { select: { commandes: true, devis: true, versements: true } },
        },
      });
      const { commandes, devis, versements } = client._count;
      if (commandes + devis + versements > 0) {
        return { status: 409 as const, nom: client.nom, counts: { commandes, devis, versements } };
      }

      await tx.clientInteraction.deleteMany({ where: { clientId: id } });
      await tx.client.delete({ where: { id } });
      return { status: 200 as const };
    });

    if (result.status === 404) {
      return NextResponse.json({ error: "Client introuvable" }, { status: 404 });
    }
    if (result.status === 409) {
      const { commandes, devis, versements } = result.counts;
      const details = [
        commandes && `${commandes} commande(s)`,
        devis && `${devis} devis`,
        versements && `${versements} versement(s)`,
      ].filter(Boolean).join(", ");
      return NextResponse.json(
        {
          error: `Impossible de supprimer « ${result.nom} » : ce client a un historique (${details}). Ses données financières doivent être conservées.`,
          counts: result.counts,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ message: "Client supprimé" });
  },
  { admin: true, refus: "Suppression réservée aux administrateurs" }
);
