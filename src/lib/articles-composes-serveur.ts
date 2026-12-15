// CHIP7 — Articles composés, côté serveur : enregistrement de la composition et recalcul des prix.

import { Prisma } from "@/generated/prisma/client";
import { erreursComposition, prixCompose, type ComposantSaisi } from "./articles-composes";

/** Remplace la composition de l'article et fixe son prix ; erreur 400 si la composition est invalide. */
export async function enregistrerComposition(
  tx: Prisma.TransactionClient,
  articleId: number,
  composants: ComposantSaisi[]
): Promise<string[]> {
  const articles = await tx.article.findMany({
    where: { id: { in: composants.map((c) => c.composantId) } },
    select: { id: true, designation: true, compose: true, prixUnitaire: true },
  });
  const erreurs = erreursComposition(articleId, composants, articles);
  if (erreurs.length > 0) return erreurs;

  // Un article déjà utilisé comme composant ne peut pas devenir composé (un seul niveau)
  const utilise = await tx.articleComposant.findFirst({
    where: { composantId: articleId },
    select: { article: { select: { designation: true } } },
  });
  if (utilise) {
    return [`Cet article est un composant de « ${utilise.article.designation} » : il ne peut pas être composé`];
  }

  await tx.articleComposant.deleteMany({ where: { articleId } });
  await tx.articleComposant.createMany({
    data: composants.map((c) => ({ articleId, composantId: c.composantId, quantite: c.quantite })),
  });
  const prix = prixCompose(
    composants.map((c) => ({
      quantite: c.quantite,
      prixUnitaire: Number(articles.find((a) => a.id === c.composantId)!.prixUnitaire),
    }))
  );
  await tx.article.update({
    where: { id: articleId },
    data: { compose: true, prixUnitaire: new Prisma.Decimal(prix) },
  });
  return [];
}

/** Le prix d'un composant a changé : recalcule le prix des articles composés qui l'utilisent. */
export async function recalculerComposesDe(tx: Prisma.TransactionClient, composantId: number) {
  const parents = await tx.articleComposant.findMany({
    where: { composantId },
    select: { articleId: true },
  });
  for (const { articleId } of parents) {
    const lignes = await tx.articleComposant.findMany({
      where: { articleId },
      select: { quantite: true, composant: { select: { prixUnitaire: true } } },
    });
    const prix = prixCompose(lignes.map((l) => ({ quantite: l.quantite, prixUnitaire: Number(l.composant.prixUnitaire) })));
    await tx.article.update({ where: { id: articleId }, data: { prixUnitaire: new Prisma.Decimal(prix) } });
  }
}
