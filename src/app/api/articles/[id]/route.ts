import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lireCorps, route } from "@/lib/api";
import { articleUpdateSchema } from "@/lib/validations/article";
import { Prisma } from "@prisma/client";

export const GET = route<{ id: string }>(async ({ id }) => {
  const article = await db.article.findUnique({
    where: { id },
    include: {
      mouvements: {
        orderBy: { dateMouvement: "desc" },
        take: 50,
      },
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

  const updated = await db.article.update({
    where: { id },
    data: {
      designation: data.designation,
      typeCalcul: data.typeCalcul,
      prixUnitaire: data.prixUnitaire !== undefined ? new Prisma.Decimal(data.prixUnitaire) : undefined,
      actif: data.actif,
      suiviStock: data.suiviStock,
      seuilAlerte: data.seuilAlerte,
    },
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
