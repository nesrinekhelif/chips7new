-- Articles composés : un article peut regrouper des articles simples (composants × quantités).
-- Son prix unitaire est la somme des composants, recalculée par l'application (lib/articles-composes).

-- AlterTable
ALTER TABLE "articles" ADD COLUMN     "compose" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "articles_composants" (
    "id" SERIAL NOT NULL,
    "article_id" INTEGER NOT NULL,
    "composant_id" INTEGER NOT NULL,
    "quantite" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "articles_composants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_articles_composants_composant" ON "articles_composants"("composant_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_articles_composants" ON "articles_composants"("article_id", "composant_id");

-- AddForeignKey
ALTER TABLE "articles_composants" ADD CONSTRAINT "articles_composants_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles_composants" ADD CONSTRAINT "articles_composants_composant_id_fkey" FOREIGN KEY ("composant_id") REFERENCES "articles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
