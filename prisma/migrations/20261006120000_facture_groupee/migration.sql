-- Facture groupée : plusieurs commandes d'un client sur une seule facture.
-- Une ligne `factures` par commande (montants de la commande), toutes avec le même numéro.

-- DropIndex
DROP INDEX "factures_numero_key";

-- CreateIndex
CREATE UNIQUE INDEX "factures_numero_commande_id_key" ON "factures"("numero", "commande_id");

-- CreateIndex
CREATE INDEX "factures_numero_idx" ON "factures"("numero");
