-- Cas B : demande de conception du tracé transmise par l'administration au service technique

-- AlterTable
ALTER TABLE "commandes" ADD COLUMN     "demande_trace_le" TIMESTAMP(3),
ADD COLUMN     "demande_trace_note" TEXT,
ADD COLUMN     "demande_trace_par" TEXT;

