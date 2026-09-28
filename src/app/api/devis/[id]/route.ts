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

  const devis = await db.devis.findUnique({
    where: { id },
    include: {
      client: true,
      lignes: { include: { article: true } },
      commande: true,
    },
  });

  if (!devis) return NextResponse.json({ error: "Devis introuvable" }, { status: 404 });

  return NextResponse.json({
    ...devis,
    montant: Number(devis.montant),
    montantPaye: Number(devis.montantPaye),
    prixChip7: Number(devis.prixChip7),
    prixVente: Number(devis.prixVente),
    lignes: devis.lignes.map((l) => ({
      ...l,
      prixUnitaire: Number(l.prixUnitaire),
      totalLigne: Number(l.totalLigne),
    })),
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

  const existing = await db.devis.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Devis introuvable" }, { status: 404 });

  const data = await req.json();

  const updated = await db.devis.update({
    where: { id },
    data: {
      clientId: data.clientId !== undefined ? (data.clientId ? Number(data.clientId) : null) : undefined,
      montant: data.montant !== undefined ? new Prisma.Decimal(Number(data.montant)) : undefined,
      statut: data.statut ?? undefined,
      dateEmission: data.dateEmission !== undefined ? (data.dateEmission ? new Date(data.dateEmission) : null) : undefined,
      notes: data.notes !== undefined ? (data.notes || null) : undefined,
      typeCarton: data.typeCarton !== undefined ? (data.typeCarton || null) : undefined,
      typeMachine: data.typeMachine !== undefined ? (data.typeMachine || null) : undefined,
      longueurMm: data.longueurMm !== undefined ? (data.longueurMm ? Number(data.longueurMm) : null) : undefined,
      largeurMm: data.largeurMm !== undefined ? (data.largeurMm ? Number(data.largeurMm) : null) : undefined,
      surfaceM2: data.surfaceM2 !== undefined ? (data.surfaceM2 ? Number(data.surfaceM2) : null) : undefined,
      prixChip7: data.prixChip7 !== undefined ? new Prisma.Decimal(Number(data.prixChip7)) : undefined,
      coefficient: data.coefficient !== undefined ? Number(data.coefficient) : undefined,
      prixVente: data.prixVente !== undefined ? new Prisma.Decimal(Number(data.prixVente)) : undefined,
      modePaiement: data.modePaiement !== undefined ? (data.modePaiement || null) : undefined,
      montantPaye: data.montantPaye !== undefined ? new Prisma.Decimal(Number(data.montantPaye)) : undefined,
    },
  });

  // Update lignes if provided
  if (Array.isArray(data.lignes)) {
    await db.devisLigne.deleteMany({ where: { devisId: id } });
    for (const ligne of data.lignes) {
      await db.devisLigne.create({
        data: {
          devisId: id,
          articleId: ligne.articleId ? Number(ligne.articleId) : null,
          designation: ligne.designation,
          typeCalcul: ligne.typeCalcul || "surface",
          quantite: Number(ligne.quantite ?? 0),
          prixUnitaire: new Prisma.Decimal(Number(ligne.prixUnitaire ?? 0)),
          totalLigne: new Prisma.Decimal(Number(ligne.totalLigne ?? 0)),
        },
      });
    }
  }

  return NextResponse.json({ id: updated.id, message: "Devis mis à jour" });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const role = (session.user as any).role;
  if (role !== "admin") {
    return NextResponse.json({ error: "Réservé aux administrateurs" }, { status: 403 });
  }

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const existing = await db.devis.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Devis introuvable" }, { status: 404 });

  if (existing.statut === "Converti en commande") {
    return NextResponse.json(
      { error: "Impossible de supprimer un devis déjà converti en commande" },
      { status: 400 }
    );
  }

  await db.devis.delete({ where: { id } });
  return NextResponse.json({ message: "Devis supprimé" });
}
