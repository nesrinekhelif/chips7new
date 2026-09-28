-- Lots 3 et 4 — Ordre de production, bon de livraison et logistique :
-- fichiers typés (existants : AUTRE), documents figés OP / BL (versions), tentatives de livraison,
-- champs de production (lame, matière, reprises, stockage) et de logistique (créneau retrait, consignes).

-- AlterTable
ALTER TABLE "commandes" ADD COLUMN     "client_informe_anomalie_le" TIMESTAMP(3),
ADD COLUMN     "consignes_livraison" TEXT,
ADD COLUMN     "creneau_retrait" TEXT,
ADD COLUMN     "emplacement_stockage" TEXT,
ADD COLUMN     "matiere_support" TEXT,
ADD COLUMN     "nb_reprises" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "type_lame" TEXT;

-- AlterTable
ALTER TABLE "commande_fichiers" ADD COLUMN     "type" TEXT NOT NULL DEFAULT 'AUTRE';

-- CreateTable
CREATE TABLE "documents_commande" (
    "id" SERIAL NOT NULL,
    "commande_id" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "donnees" JSONB NOT NULL,
    "emis_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "emis_par" TEXT,
    "annule_le" TIMESTAMP(3),
    "motif_annulation" TEXT,

    CONSTRAINT "documents_commande_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tentatives_livraison" (
    "id" SERIAL NOT NULL,
    "commande_id" INTEGER NOT NULL,
    "livreur_nom" TEXT NOT NULL,
    "creneau" TEXT,
    "consignes" TEXT,
    "prise_en_charge_le" TIMESTAMP(3) NOT NULL,
    "resultat" TEXT,
    "resultat_le" TIMESTAMP(3),
    "motif" TEXT,
    "recu_par_nom" TEXT,
    "saisi_par" TEXT,

    CONSTRAINT "tentatives_livraison_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "documents_commande_numero_key" ON "documents_commande"("numero");

-- CreateIndex
CREATE INDEX "documents_commande_commande_id_idx" ON "documents_commande"("commande_id");

-- CreateIndex
CREATE UNIQUE INDEX "documents_commande_commande_id_type_version_key" ON "documents_commande"("commande_id", "type", "version");

-- CreateIndex
CREATE INDEX "tentatives_livraison_commande_id_idx" ON "tentatives_livraison"("commande_id");

-- AddForeignKey
ALTER TABLE "documents_commande" ADD CONSTRAINT "documents_commande_commande_id_fkey" FOREIGN KEY ("commande_id") REFERENCES "commandes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tentatives_livraison" ADD CONSTRAINT "tentatives_livraison_commande_id_fkey" FOREIGN KEY ("commande_id") REFERENCES "commandes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

