import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { Prisma } from "@prisma/client";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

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
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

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
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  // Soft delete: deactivate instead of deleting
  await db.article.update({
    where: { id },
    data: { actif: false },
  });

  return NextResponse.json({ message: "Article désactivé" });
}
