-- Ligne de devis d'un article composé : quantités de chaque composant saisies dans le devis.
-- Le client ne voit que la ligne (désignation, prix) ; ce détail reste interne.

-- CreateTable
CREATE TABLE "devis_lignes_composants" (
    "id" SERIAL NOT NULL,
    "ligne_id" INTEGER NOT NULL,
    "article_id" INTEGER,
    "designation" TEXT NOT NULL,
    "type_calcul" TEXT NOT NULL,
    "quantite" DOUBLE PRECISION NOT NULL,
    "prix_unitaire" DECIMAL(14,2) NOT NULL,
    "total_ligne" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "devis_lignes_composants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_devis_lignes_composants_ligne" ON "devis_lignes_composants"("ligne_id");

-- AddForeignKey
ALTER TABLE "devis_lignes_composants" ADD CONSTRAINT "devis_lignes_composants_ligne_id_fkey" FOREIGN KEY ("ligne_id") REFERENCES "devis_lignes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devis_lignes_composants" ADD CONSTRAINT "devis_lignes_composants_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
