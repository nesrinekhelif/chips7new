import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ErreurApi, lireCorps, route } from "@/lib/api";
import { articleCreationSchema } from "@/lib/validations/article";
import { enregistrerComposition } from "@/lib/articles-composes-serveur";
import { Prisma } from "@/generated/prisma/client";

export const GET = route(async () => {
  const [articles, composants] = await Promise.all([
    db.$queryRaw`
      SELECT a.*,
             (SELECT COUNT(*) FROM devis_lignes dl WHERE dl.article_id = a.id) AS "nbDevis"
      FROM articles a
      ORDER BY a.actif DESC, a.designation ASC
    `,
    db.articleComposant.findMany({
      orderBy: { id: "asc" },
      select: {
        articleId: true,
        composantId: true,
        quantite: true,
        composant: { select: { designation: true, prixUnitaire: true, typeCalcul: true } },
      },
    }),
  ]);

  return NextResponse.json(
    (articles as any[]).map((a) => ({
      ...a,
      prixUnitaire: Number(a.prix_unitaire),
      seuilAlerte: a.seuil_alerte ? Number(a.seuil_alerte) : null,
      nbDevis: Number(a.nbDevis),
      composants: composants
        .filter((c) => c.articleId === a.id)
        .map((c) => ({
          composantId: c.composantId,
          quantite: c.quantite,
          designation: c.composant.designation,
          typeCalcul: c.composant.typeCalcul,
          prixUnitaire: Number(c.composant.prixUnitaire),
        })),
    }))
  );
});

export const POST = route(async ({ req, session }) => {
  // Valeurs par défaut et conversions : lib/validations/article
  const data = await lireCorps(req, articleCreationSchema);

  const article = await db.$transaction(async (tx) => {
    const article = await tx.article.create({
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

    // Article composé : composition et prix calculé (le prix saisi est remplacé)
    if (data.compose) {
      const erreurs = await enregistrerComposition(tx, article.id, data.composants ?? []);
      if (erreurs.length > 0) throw new ErreurApi(400, erreurs.join(" ; "));
    }

    // Create initial stock movement if quantity > 0
    if (data.quantiteDisponible > 0) {
      await tx.articleMouvement.create({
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
    return article;
  });

  return NextResponse.json({ id: article.id, message: "Article créé" }, { status: 201 });
}, { roles: ["gerant"], refus: "Le catalogue (prix unitaires) est réservé au gérant" });
