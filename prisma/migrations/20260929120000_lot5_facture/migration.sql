-- Lot 5 — Facturation, encaissement, avenant et clôture :
-- factures (FAC, jamais supprimées : annulées), numéro de reçu des versements (REC ; existants : NULL),
-- avenant de devis (version marquée, motif). Aucune reprise de données.

-- AlterTable
ALTER TABLE "devis" ADD COLUMN     "avenant" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "motif_avenant" TEXT;

-- AlterTable
ALTER TABLE "versements" ADD COLUMN     "numero_recu" TEXT;

-- CreateTable
CREATE TABLE "factures" (
    "id" SERIAL NOT NULL,
    "commande_id" INTEGER NOT NULL,
    "numero" TEXT NOT NULL,
    "date_emission" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "emis_par" TEXT,
    "devis_id" INTEGER,
    "bl_numero" TEXT,
    "montant_ht" DECIMAL(14,2) NOT NULL,
    "taux_tva" DOUBLE PRECISION NOT NULL,
    "montant_tva" DECIMAL(14,2) NOT NULL,
    "montant_ttc" DECIMAL(14,2) NOT NULL,
    "donnees" JSONB NOT NULL,
    "annulee_le" TIMESTAMP(3),
    "annulee_par" TEXT,
    "motif_annulation" TEXT,

    CONSTRAINT "factures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "factures_numero_key" ON "factures"("numero");

-- CreateIndex
CREATE INDEX "factures_commande_id_idx" ON "factures"("commande_id");

-- CreateIndex
CREATE UNIQUE INDEX "versements_numero_recu_key" ON "versements"("numero_recu");

-- AddForeignKey
ALTER TABLE "factures" ADD CONSTRAINT "factures_commande_id_fkey" FOREIGN KEY ("commande_id") REFERENCES "commandes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "factures" ADD CONSTRAINT "factures_devis_id_fkey" FOREIGN KEY ("devis_id") REFERENCES "devis"("id") ON DELETE SET NULL ON UPDATE CASCADE;

