import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { Prisma } from "@prisma/client";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const devis = await db.$queryRaw`
    SELECT d.*, cl.nom as "clientNom", c.numero_commande as "numeroCommande"
    FROM devis d
    LEFT JOIN clients cl ON d.client_id = cl.id
    LEFT JOIN commandes c ON d.commande_id = c.id
    ORDER BY d.created_at DESC, d.id DESC
  `;

  return NextResponse.json(devis);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const data = await req.json();

  // Generate unique numero
  const prefix = `DEV-${new Date().toISOString().slice(0, 7).replace("-", "")}`;
  const lastDev = await db.$queryRaw<Array<{ max: number | null }>>`
    SELECT MAX((regexp_match(numero_devis, '(\\d{4})$'))[1]::INTEGER) as max
    FROM devis WHERE numero_devis LIKE ${prefix + "-%"}
  `;
  const nextNum = `${prefix}-${String((lastDev[0]?.max ?? 0) + 1).padStart(4, "0")}`;

  const devis = await db.devis.create({
    data: {
      numeroDevis: nextNum,
      clientId: data.clientId ? Number(data.clientId) : null,
      montant: new Prisma.Decimal(Number(data.montant ?? 0)),
      statut: data.statut ?? "En attente",
      dateEmission: data.dateEmission ? new Date(data.dateEmission) : new Date(),
      notes: data.notes || null,
      nomFichier: data.nomFichier || null,
      typeCarton: data.typeCarton || null,
      typeMachine: data.typeMachine || null,
      longueurMm: data.longueurMm ? Number(data.longueurMm) : null,
      largeurMm: data.largeurMm ? Number(data.largeurMm) : null,
      surfaceM2: data.surfaceM2 ? Number(data.surfaceM2) : null,
      prixChip7: new Prisma.Decimal(Number(data.prixChip7 ?? 0)),
      coefficient: Number(data.coefficient ?? 1),
      prixVente: new Prisma.Decimal(Number(data.prixVente ?? 0)),
      modePaiement: data.modePaiement || null,
    },
  });

  // Create lignes if provided
  if (Array.isArray(data.lignes) && data.lignes.length > 0) {
    for (const ligne of data.lignes) {
      await db.devisLigne.create({
        data: {
          devisId: devis.id,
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

  return NextResponse.json({ id: devis.id, numero: nextNum, message: "Devis créé" }, { status: 201 });
}
