import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ErreurApi, lireCorps, route } from "@/lib/api";
import { articleUpdateSchema } from "@/lib/validations/article";
import { enregistrerComposition, recalculerComposesDe } from "@/lib/articles-composes-serveur";
import { Prisma } from "@/generated/prisma/client";

export const GET = route<{ id: string }>(async ({ id }) => {
  const article = await db.article.findUnique({
    where: { id },
    include: {
      mouvements: {
        orderBy: { dateMouvement: "desc" },
        take: 50,
      },
      composants: { include: { composant: { select: { designation: true, prixUnitaire: true } } } },
    },
  });

  if (!article) return NextResponse.json({ error: "Article introuvable" }, { status: 404 });

  return NextResponse.json({
    ...article,
    prixUnitaire: Number(article.prixUnitaire),
    seuilAlerte: article.seuilAlerte ? Number(article.seuilAlerte) : null,
  });
});

export const PUT = route<{ id: string }>(async ({ req, id, session }) => {
  const existing = await db.article.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Article introuvable" }, { status: 404 });

  // Champs absents : inchangés (lib/validations/article)
  const data = await lireCorps(req, articleUpdateSchema);

  const compose = data.compose ?? existing.compose;
  const updated = await db.$transaction(async (tx) => {
    const updated = await tx.article.update({
      where: { id },
      data: {
        designation: data.designation,
        typeCalcul: data.typeCalcul,
        // Article composé : le prix vient des composants, le prix saisi est ignoré
        prixUnitaire:
          !compose && data.prixUnitaire !== undefined ? new Prisma.Decimal(data.prixUnitaire) : undefined,
        actif: data.actif,
        suiviStock: data.suiviStock,
        seuilAlerte: data.seuilAlerte,
      },
    });

    if (compose) {
      // Composition envoyée, ou composition actuelle (prix recalculé)
      const composants =
        data.composants ??
        (await tx.articleComposant.findMany({ where: { articleId: id }, select: { composantId: true, quantite: true } }));
      const erreurs = await enregistrerComposition(tx, id, composants);
      if (erreurs.length > 0) throw new ErreurApi(400, erreurs.join(" ; "));
    } else if (existing.compose) {
      // Redevient un article simple : il garde son dernier prix calculé
      await tx.articleComposant.deleteMany({ where: { articleId: id } });
      await tx.article.update({ where: { id }, data: { compose: false } });
    }

    // Prix d'un composant modifié : les articles composés qui l'utilisent suivent
    if (!compose && data.prixUnitaire !== undefined && data.prixUnitaire !== Number(existing.prixUnitaire)) {
      await recalculerComposesDe(tx, id);
    }
    return updated;
  });

  // Handle stock adjustment
  if (data.quantiteDisponible !== undefined) {
    const newQty = data.quantiteDisponible;
    const oldQty = existing.quantiteDisponible;
    const diff = newQty - oldQty;

    if (diff !== 0) {
      await db.article.update({
        where: { id },
        data: { quantiteDisponible: newQty },
      });

      await db.articleMouvement.create({
        data: {
          articleId: id,
          typeMouvement: diff > 0 ? "entree" : "sortie",
          quantite: Math.abs(diff),
          stockApres: newQty,
          motif: data.motifMouvement || "Ajustement manuel",
          utilisateur: session.user?.name || undefined,
        },
      });
    }
  }

  return NextResponse.json({ id: updated.id, message: "Article mis à jour" });
}, { roles: ["gerant"], refus: "Le catalogue (prix unitaires) est réservé au gérant" });

export const DELETE = route<{ id: string }>(async ({ id }) => {
  // Soft delete: deactivate instead of deleting
  await db.article.update({
    where: { id },
    data: { actif: false },
  });

  return NextResponse.json({ message: "Article désactivé" });
}, { roles: ["gerant"], refus: "Le catalogue (prix unitaires) est réservé au gérant" });
