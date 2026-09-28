-- Types de machine gérés dans Paramètres : liste proposée dans les commandes et les fiches client
-- (les commandes et clients gardent le texte du type ; aucune reprise de données).

-- AlterTable
ALTER TABLE "parametres" ADD COLUMN     "types_machine" TEXT[] DEFAULT ARRAY[]::TEXT[];
