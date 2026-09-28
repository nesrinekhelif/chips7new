import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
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

  const data = await req.json();

  const updated = await db.article.update({
    where: { id },
    data: {
      designation: data.designation ?? undefined,
      typeCalcul: data.typeCalcul ?? undefined,
      prixUnitaire: data.prixUnitaire !== undefined ? new Prisma.Decimal(Number(data.prixUnitaire)) : undefined,
      actif: data.actif !== undefined ? Boolean(data.actif) : undefined,
      suiviStock: data.suiviStock !== undefined ? Boolean(data.suiviStock) : undefined,
      seuilAlerte: data.seuilAlerte !== undefined ? (data.seuilAlerte ? Number(data.seuilAlerte) : null) : undefined,
    },
  });

  // Handle stock adjustment
  if (data.quantiteDisponible !== undefined) {
    const newQty = Number(data.quantiteDisponible);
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
