-- Mise en conformité CHIP7-PROC-CMD-001 — lot 1 (à exécuter après `prisma db push`)
-- Rôles métier des utilisateurs existants et conversion des anciens statuts de commande.

UPDATE utilisateurs SET roles = ARRAY['gerant'] WHERE role = 'admin' AND cardinality(roles) = 0;
UPDATE utilisateurs SET roles = ARRAY['administration'] WHERE role <> 'admin' AND cardinality(roles) = 0;

UPDATE commandes SET statut = CASE statut
    WHEN 'Nouveau' THEN 'Reçue'
    WHEN 'En attente technique' THEN 'Confirmée'
    WHEN 'En attente récupération' THEN 'Prête pour livraison'
    WHEN 'En logistique' THEN 'Prête pour livraison'
    WHEN 'Soldé' THEN 'Clôturée — soldée'
    ELSE statut
  END;

-- Commandes antérieures à la procédure : conditions de clôture assouplies (pas de BL ni tracé)
UPDATE commandes SET origine = 'IMPORT' WHERE saisi_par = 'Import';

UPDATE historique_statuts SET nouveau_statut = CASE nouveau_statut
    WHEN 'Nouveau' THEN 'Reçue'
    WHEN 'En attente technique' THEN 'Confirmée'
    WHEN 'En attente récupération' THEN 'Prête pour livraison'
    WHEN 'En logistique' THEN 'Prête pour livraison'
    WHEN 'Soldé' THEN 'Clôturée — soldée'
    ELSE nouveau_statut
  END;
