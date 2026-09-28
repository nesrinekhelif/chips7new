-- Types de carton et marges contour gérés dans Paramètres, comme les types de machine
-- (les commandes et clients gardent leur valeur ; aucune reprise de données).

-- AlterTable
ALTER TABLE "parametres" ADD COLUMN     "marges_contour_mm" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "types_carton" TEXT[] DEFAULT ARRAY[]::TEXT[];
