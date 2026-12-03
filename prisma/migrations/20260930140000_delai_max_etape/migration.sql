-- « Ma file » : délai maximal d'une étape sans délai propre (jours) ; au-delà, la commande est signalée en retard

-- AlterTable
ALTER TABLE "parametres" ADD COLUMN     "delai_max_etape_j" INTEGER NOT NULL DEFAULT 2;
