import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { Prisma } from "@prisma/client";

export const GET = route(async () => {
  const articles = await db.$queryRaw`
    SELECT a.*,
           (SELECT COUNT(*) FROM devis_lignes dl WHERE dl.article_id = a.id) AS "nbDevis"
    FROM articles a
    ORDER BY a.actif DESC, a.designation ASC
  `;

  return NextResponse.json(
    (articles as any[]).map((a) => ({
      ...a,
      prixUnitaire: Number(a.prix_unitaire),
      seuilAlerte: a.seuil_alerte ? Number(a.seuil_alerte) : null,
      nbDevis: Number(a.nbDevis),
    }))
  );
});

export const POST = route(async ({ req, session }) => {
  const data = await req.json();

  const article = await db.article.create({
    data: {
      designation: data.designation,
      typeCalcul: data.typeCalcul || "surface",
      prixUnitaire: new Prisma.Decimal(Number(data.prixUnitaire ?? 0)),
      actif: data.actif !== false,
      suiviStock: Boolean(data.suiviStock ?? false),
      quantiteDisponible: Number(data.quantiteDisponible ?? 0),
      seuilAlerte: data.seuilAlerte ? Number(data.seuilAlerte) : null,
    },
  });

  // Create initial stock movement if quantity > 0
  if (data.quantiteDisponible && Number(data.quantiteDisponible) > 0) {
    await db.articleMouvement.create({
      data: {
        articleId: article.id,
        typeMouvement: "entree",
        quantite: Number(data.quantiteDisponible),
        stockApres: Number(data.quantiteDisponible),
        motif: "Stock initial",
        utilisateur: session.user?.name || undefined,
      },
    });
  }

  return NextResponse.json({ id: article.id, message: "Article créé" }, { status: 201 });
}, { roles: ["gerant"], refus: "Le catalogue (prix unitaires) est réservé au gérant" });
