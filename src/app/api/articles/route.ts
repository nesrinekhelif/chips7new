import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lireCorps, route } from "@/lib/api";
import { articleCreationSchema } from "@/lib/validations/article";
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
  // Valeurs par défaut et conversions : lib/validations/article
  const data = await lireCorps(req, articleCreationSchema);

  const article = await db.article.create({
    data: {
      designation: data.designation,
      typeCalcul: data.typeCalcul,
      prixUnitaire: new Prisma.Decimal(data.prixUnitaire),
      actif: data.actif,
      suiviStock: data.suiviStock,
      quantiteDisponible: data.quantiteDisponible,
      seuilAlerte: data.seuilAlerte,
    },
  });

  // Create initial stock movement if quantity > 0
  if (data.quantiteDisponible > 0) {
    await db.articleMouvement.create({
      data: {
        articleId: article.id,
        typeMouvement: "entree",
        quantite: data.quantiteDisponible,
        stockApres: data.quantiteDisponible,
        motif: "Stock initial",
        utilisateur: session.user?.name || undefined,
      },
    });
  }

  return NextResponse.json({ id: article.id, message: "Article créé" }, { status: 201 });
}, { roles: ["gerant"], refus: "Le catalogue (prix unitaires) est réservé au gérant" });
