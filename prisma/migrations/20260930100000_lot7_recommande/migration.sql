-- Lot 7-B — Traçabilité (11b) : une recommande garde le lien vers la commande d'origine
-- (tracé repris de l'archive). Suppression de l'origine : le lien passe à NULL.

-- AlterTable
ALTER TABLE "commandes" ADD COLUMN     "commande_origine_id" INTEGER;

-- CreateIndex
CREATE INDEX "idx_commandes_origine" ON "commandes"("commande_origine_id");

-- AddForeignKey
ALTER TABLE "commandes" ADD CONSTRAINT "commandes_commande_origine_id_fkey" FOREIGN KEY ("commande_origine_id") REFERENCES "commandes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
