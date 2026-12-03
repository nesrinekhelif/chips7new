-- DropIndex
DROP INDEX "documents_commande_numero_key";

-- AlterTable
ALTER TABLE "documents_commande" ADD COLUMN     "bon_livraison_id" INTEGER;

-- CreateTable
CREATE TABLE "bons_livraison" (
    "id" SERIAL NOT NULL,
    "numero" TEXT NOT NULL,
    "client_id" INTEGER,
    "mode_reception" TEXT NOT NULL,
    "adresse_livraison" TEXT,
    "observation" TEXT,
    "emis_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "emis_par" TEXT,
    "livreur_nom" TEXT,
    "creneau" TEXT,
    "expedie_le" TIMESTAMP(3),
    "livre_le" TIMESTAMP(3),
    "recu_par_nom" TEXT,
    "annule_le" TIMESTAMP(3),
    "motif_annulation" TEXT,

    CONSTRAINT "bons_livraison_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bons_livraison_numero_key" ON "bons_livraison"("numero");

-- CreateIndex
CREATE INDEX "bons_livraison_client_id_idx" ON "bons_livraison"("client_id");

-- CreateIndex
CREATE INDEX "documents_commande_numero_idx" ON "documents_commande"("numero");

-- CreateIndex
CREATE INDEX "documents_commande_bon_livraison_id_idx" ON "documents_commande"("bon_livraison_id");

-- AddForeignKey
ALTER TABLE "documents_commande" ADD CONSTRAINT "documents_commande_bon_livraison_id_fkey" FOREIGN KEY ("bon_livraison_id") REFERENCES "bons_livraison"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bons_livraison" ADD CONSTRAINT "bons_livraison_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

