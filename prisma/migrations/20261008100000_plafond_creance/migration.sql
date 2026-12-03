-- Crédit client : plafond d'encours HT et délai de paiement toléré (NULL = pas de limite).
ALTER TABLE "clients" ADD COLUMN "plafond_creance" DECIMAL(14,2);
ALTER TABLE "clients" ADD COLUMN "delai_paiement_jours" INTEGER;
