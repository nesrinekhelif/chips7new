import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { Prisma } from "@prisma/client";
import { recalculerCommandes } from "@/lib/finances";
import { deleteFile, isConfigured } from "@/lib/storage";
import { toPlain } from "@/lib/serialize";
import { DEVIS } from "@/lib/devis";

export const GET = route<{ id: string }>(async ({ id }) => {
  const rows = await db.$queryRaw<Array<Record<string, unknown>>>`
    SELECT c.*, cl.nom AS client_nom, cl.telephone AS client_tel
    FROM commandes c
    LEFT JOIN clients cl ON c.client_id = cl.id
    WHERE c.id = ${id}
  `;
  if (rows.length === 0) {
    return NextResponse.json({ error: "Commande introuvable" }, { status: 404 });
  }

  const historique = await db.$queryRaw<Array<Record<string, unknown>>>`
    SELECT id, ancien_statut, nouveau_statut, date_changement, commentaire, action, par
    FROM historique_statuts WHERE commande_id = ${id}
    ORDER BY date_changement DESC, id DESC
  `;

  return NextResponse.json({ ...toPlain(rows[0]), historique });
});

export const PUT = route<{ id: string }>(async ({ req, id, droits }) => {
  const existing = await db.commande.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Commande introuvable" }, { status: 404 });

  const data = await req.json();
  if (data.nomFichier !== undefined && !String(data.nomFichier).trim()) {
    return NextResponse.json({ error: "Le nom du fichier est obligatoire" }, { status: 400 });
  }

  const nb = (v: unknown) => (v === "" || v === null || v === undefined ? null : Number(v));

  // Le statut n'avance que par les actions de la procédure (/actions)
  if (data.statut !== undefined && data.statut !== existing.statut) {
    return NextResponse.json(
      { error: "Le statut se change depuis la fiche commande (actions de la procédure)" },
      { status: 400 }
    );
  }

  const prixModifie =
    data.prixChip7 !== undefined && Number(data.prixChip7 || 0) !== Number(existing.prixChip7);

  // Devis accepté : le montant vient du devis, toute modification passe par un avenant (§6.3)
  if (prixModifie) {
    const accepte = await db.devis.findFirst({
      where: { commandeId: id, statut: DEVIS.ACCEPTE },
      select: { id: true },
    });
    if (accepte) {
      return NextResponse.json(
        { error: "Le montant vient du devis : établissez un avenant" },
        { status: 409 }
      );
    }
  }

  // Une fois le devis validé, seul le gérant peut modifier le montant
  if (prixModifie && existing.devisValideLe) {
    const { roles, estAdmin } = droits;
    if (!estAdmin && !roles.includes("gerant")) {
      return NextResponse.json(
        { error: "Devis déjà validé : seul le gérant peut modifier le montant" },
        { status: 403 }
      );
    }
  }

  // Le versé n'est pas modifiable ici : il découle des versements (lib/finances)
  await db.commande.update({
    where: { id },
    data: {
      clientId: data.clientId !== undefined ? data.clientId ?? null : undefined,
      nomFichier: data.nomFichier !== undefined ? String(data.nomFichier).trim() : undefined,
      dateCommande: data.dateCommande ? new Date(data.dateCommande) : undefined,
      canalReception: data.canalReception !== undefined ? data.canalReception || null : undefined,
      typeEntree: data.typeEntree ? String(data.typeEntree) : undefined,
      avecFacture: data.avecFacture !== undefined ? Boolean(data.avecFacture) : undefined,
      quantite: data.quantite !== undefined ? Math.max(1, Number(data.quantite) || 1) : undefined,
      fichierRecu: data.fichierRecu !== undefined ? Boolean(data.fichierRecu) : undefined,
      typeCarton: data.typeCarton !== undefined ? data.typeCarton || null : undefined,
      typeMachine: data.typeMachine !== undefined ? data.typeMachine || null : undefined,
      longueurMm: data.longueurMm !== undefined ? nb(data.longueurMm) : undefined,
      largeurMm: data.largeurMm !== undefined ? nb(data.largeurMm) : undefined,
      prixChip7:
        data.prixChip7 !== undefined ? new Prisma.Decimal(Number(data.prixChip7 || 0)) : undefined,
      observation: data.observation !== undefined ? data.observation || null : undefined,
      delaiEnlevementJ:
        data.delaiEnlevementJ !== undefined ? Number(data.delaiEnlevementJ || 0) : undefined,
    },
  });

  // Le prix a pu changer : recalculer verse / reste à payer
  await recalculerCommandes([id]);

  return NextResponse.json({ message: "Commande mise à jour" });
});

export const DELETE = route<{ id: string }>(
  async ({ id }) => {
    const existing = await db.commande.findUnique({
      where: { id },
      include: { fichiers: true, _count: { select: { affectations: true, factures: true } } },
    });
    if (!existing) return NextResponse.json({ error: "Commande introuvable" }, { status: 404 });

    // Ne pas perdre l'historique financier
    if (existing._count.affectations > 0) {
      return NextResponse.json(
        {
          error:
            "Cette commande a des versements affectés. Détachez-les d'abord (page de la commande → paiement).",
        },
        { status: 409 }
      );
    }

    // Une facture n'est jamais supprimée (elle s'annule)
    if (existing._count.factures > 0) {
      return NextResponse.json(
        { error: "Cette commande a des factures : elle ne peut pas être supprimée (annulez-la plutôt)." },
        { status: 409 }
      );
    }

    await db.commande.delete({ where: { id } });

    // Nettoyer les fichiers MinIO (les lignes commande_fichiers partent en cascade)
    if (isConfigured()) {
      await Promise.allSettled(existing.fichiers.map((f) => deleteFile(f.cleStockage)));
    }

    return NextResponse.json({ message: "Commande supprimée" });
  },
  { admin: true, refus: "Seul un administrateur peut supprimer une commande" }
);
