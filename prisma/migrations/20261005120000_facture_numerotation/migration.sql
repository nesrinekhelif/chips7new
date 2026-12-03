-- Numérotation des factures configurable : modèle du numéro et numéro de départ

-- AlterTable
ALTER TABLE "parametres" ADD COLUMN     "facture_modele" TEXT NOT NULL DEFAULT 'FAC {NNNNN}/{AA}',
ADD COLUMN     "facture_numero_depart" INTEGER NOT NULL DEFAULT 1;
