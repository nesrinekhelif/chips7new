-- CreateTable
CREATE TABLE "clients" (
    "id" SERIAL NOT NULL,
    "nom" TEXT NOT NULL,
    "personnel" TEXT,
    "localisation" TEXT,
    "telephone" TEXT,
    "email" TEXT,
    "adresse" TEXT,
    "type_machine" TEXT,
    "contour" TEXT,
    "mode_paiement" TEXT NOT NULL DEFAULT 'Espece',
    "coefficient_marge" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "date_creation" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commandes" (
    "id" SERIAL NOT NULL,
    "client_id" INTEGER,
    "numero_commande" TEXT NOT NULL,
    "code_fichier" TEXT,
    "nom_fichier" TEXT NOT NULL,
    "date_commande" TIMESTAMP(3) NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'Reçue',
    "fichier_recu" BOOLEAN NOT NULL DEFAULT false,
    "saisi_par" TEXT NOT NULL DEFAULT 'Gerant',
    "effet_miroir" BOOLEAN NOT NULL DEFAULT false,
    "largeur_contour_mm" INTEGER NOT NULL DEFAULT 0,
    "type_carton" TEXT,
    "type_machine" TEXT,
    "longueur_mm" DOUBLE PRECISION,
    "largeur_mm" DOUBLE PRECISION,
    "surface_m2" DOUBLE PRECISION,
    "metrage_coupant_mm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "metrage_rainant_mm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "metrage_perforant_mm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "metrage_mousse_noire_mm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "metrage_mousse_mm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "prix_chip7" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "prix_public" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "verse" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "reste_a_payer" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "date_reception_technique" TIMESTAMP(3),
    "date_production" TIMESTAMP(3),
    "date_recuperation" TIMESTAMP(3),
    "date_logistique" TIMESTAMP(3),
    "date_livraison" TIMESTAMP(3),
    "observation" TEXT,
    "delai_enlevement_j" INTEGER NOT NULL DEFAULT 0,
    "origine" TEXT NOT NULL DEFAULT 'APP',
    "canal_reception" TEXT,
    "type_entree" TEXT NOT NULL DEFAULT 'TRACE_FOURNI',
    "avec_facture" BOOLEAN NOT NULL DEFAULT false,
    "quantite" INTEGER NOT NULL DEFAULT 1,
    "recu_par" TEXT,
    "accuse_envoye_le" TIMESTAMP(3),
    "accuse_canal" TEXT,
    "devis_valide_le" TIMESTAMP(3),
    "devis_valide_par" TEXT,
    "delai_production_j" INTEGER,
    "date_devis_envoye" TIMESTAMP(3),
    "canal_devis" TEXT,
    "date_confirmation" TIMESTAMP(3),
    "preuve_confirmation" TEXT,
    "trace_valide_le" TIMESTAMP(3),
    "trace_valide_par" TEXT,
    "trace_valide_client_le" TIMESTAMP(3),
    "trace_valide_client_preuve" TEXT,
    "date_fin_production" TIMESTAMP(3),
    "controle_qualite_le" TIMESTAMP(3),
    "controle_qualite_par" TEXT,
    "mode_reception" TEXT,
    "adresse_livraison" TEXT,
    "livreur_nom" TEXT,
    "creneau_livraison" TEXT,
    "date_expedition" TIMESTAMP(3),
    "recu_par_nom" TEXT,
    "bl_signe_le" TIMESTAMP(3),
    "preuve_livraison" TEXT,
    "date_cloture" TIMESTAMP(3),
    "date_annulation" TIMESTAMP(3),
    "motif_annulation" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commandes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devis" (
    "id" SERIAL NOT NULL,
    "commande_id" INTEGER,
    "numero_devis" TEXT NOT NULL,
    "montant" DECIMAL(14,2) NOT NULL,
    "statut" TEXT NOT NULL DEFAULT 'En attente',
    "date_emission" TIMESTAMP(3),
    "date_validation_gerant" TIMESTAMP(3),
    "date_reception_client" TIMESTAMP(3),
    "date_validation_client" TIMESTAMP(3),
    "date_paiement" TIMESTAMP(3),
    "mode_paiement" TEXT,
    "montant_paye" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "client_id" INTEGER,
    "nom_fichier" TEXT,
    "type_carton" TEXT,
    "type_machine" TEXT,
    "longueur_mm" DOUBLE PRECISION,
    "largeur_mm" DOUBLE PRECISION,
    "surface_m2" DOUBLE PRECISION,
    "prix_chip7" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "coefficient" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "prix_vente" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "date_conversion" TIMESTAMP(3),
    "date_refus" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "devis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devis_lignes" (
    "id" SERIAL NOT NULL,
    "devis_id" INTEGER NOT NULL,
    "article_id" INTEGER,
    "designation" TEXT NOT NULL,
    "type_calcul" TEXT NOT NULL,
    "quantite" DOUBLE PRECISION NOT NULL,
    "prix_unitaire" DECIMAL(14,2) NOT NULL,
    "total_ligne" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "devis_lignes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "articles" (
    "id" SERIAL NOT NULL,
    "designation" TEXT NOT NULL,
    "type_calcul" TEXT NOT NULL,
    "prix_unitaire" DECIMAL(14,2) NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "suivi_stock" BOOLEAN NOT NULL DEFAULT false,
    "quantite_disponible" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "seuil_alerte" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "articles_mouvements" (
    "id" SERIAL NOT NULL,
    "article_id" INTEGER NOT NULL,
    "date_mouvement" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "type_mouvement" TEXT NOT NULL,
    "quantite" DOUBLE PRECISION NOT NULL,
    "stock_apres" DOUBLE PRECISION NOT NULL,
    "motif" TEXT,
    "devis_id" INTEGER,
    "utilisateur" TEXT,

    CONSTRAINT "articles_mouvements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "versements" (
    "id" SERIAL NOT NULL,
    "client_id" INTEGER NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'versement',
    "date_versement" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "montant" DECIMAL(14,2) NOT NULL,
    "mode" TEXT,
    "reference" TEXT,
    "note" TEXT,
    "source" TEXT NOT NULL DEFAULT 'saisie',
    "saisi_par" TEXT,
    "annule" BOOLEAN NOT NULL DEFAULT false,
    "annule_motif" TEXT,
    "annule_par" TEXT,
    "annule_le" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "versements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "versement_affectations" (
    "id" SERIAL NOT NULL,
    "versement_id" INTEGER NOT NULL,
    "commande_id" INTEGER NOT NULL,
    "montant" DECIMAL(14,2) NOT NULL,
    "retire_le" TIMESTAMP(3),
    "retire_par" TEXT,
    "retire_motif" TEXT,

    CONSTRAINT "versement_affectations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "historique_statuts" (
    "id" SERIAL NOT NULL,
    "commande_id" INTEGER NOT NULL,
    "ancien_statut" TEXT,
    "nouveau_statut" TEXT,
    "date_changement" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "commentaire" TEXT,
    "action" TEXT,
    "par" TEXT,

    CONSTRAINT "historique_statuts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taches_suivi" (
    "id" SERIAL NOT NULL,
    "commande_id" INTEGER NOT NULL,
    "type_tache" TEXT NOT NULL,
    "description" TEXT,
    "date_echeance" TIMESTAMP(3),
    "date_realisation" TIMESTAMP(3),
    "statut" TEXT NOT NULL DEFAULT 'En attente',
    "priorite" TEXT NOT NULL DEFAULT 'Moyenne',
    "assigne_a" TEXT,

    CONSTRAINT "taches_suivi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_interactions" (
    "id" SERIAL NOT NULL,
    "client_id" INTEGER NOT NULL,
    "type_interaction" TEXT NOT NULL DEFAULT 'Appel',
    "objet" TEXT,
    "contenu" TEXT,
    "date_interaction" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "collaborateur" TEXT NOT NULL DEFAULT 'Gerant',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_interactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_log" (
    "id" SERIAL NOT NULL,
    "nom_fichier" TEXT,
    "date_import" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nb_cree" INTEGER NOT NULL DEFAULT 0,
    "nb_maj" INTEGER NOT NULL DEFAULT 0,
    "nb_ignore" INTEGER NOT NULL DEFAULT 0,
    "annee_reference" INTEGER,
    "detail" TEXT,

    CONSTRAINT "import_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matieres_conso" (
    "id" SERIAL NOT NULL,
    "mois" INTEGER NOT NULL,
    "mois_label" TEXT NOT NULL DEFAULT '',
    "bois18" INTEGER NOT NULL DEFAULT 0,
    "bois15" INTEGER NOT NULL DEFAULT 0,
    "bois12" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "matieres_conso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matieres_mouvements" (
    "id" SERIAL NOT NULL,
    "date_mouvement" TIMESTAMP(3),
    "type_bois" TEXT,
    "total" INTEGER NOT NULL DEFAULT 0,
    "entree" INTEGER NOT NULL DEFAULT 0,
    "pret" INTEGER NOT NULL DEFAULT 0,
    "sortie" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "matieres_mouvements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matieres_meta" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "restant" INTEGER NOT NULL DEFAULT 0,
    "remarque" TEXT NOT NULL DEFAULT '',
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "matieres_meta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parametres" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "devise" TEXT NOT NULL DEFAULT 'DA',
    "taux_tva" DOUBLE PRECISION NOT NULL DEFAULT 19,
    "validite_devis_j" INTEGER NOT NULL DEFAULT 30,
    "delai_envoi_devis_h" INTEGER NOT NULL DEFAULT 24,
    "raison_sociale" TEXT NOT NULL DEFAULT 'CHIP7 SYSTEMS',
    "adresse" TEXT,
    "telephone" TEXT,
    "email" TEXT,
    "identifiant_fiscal" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parametres_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compteurs" (
    "prefixe" TEXT NOT NULL,
    "annee" INTEGER NOT NULL,
    "dernier" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "compteurs_pkey" PRIMARY KEY ("prefixe","annee")
);

-- CreateTable
CREATE TABLE "utilisateurs" (
    "id" SERIAL NOT NULL,
    "username" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "nom" TEXT,
    "role" TEXT NOT NULL DEFAULT 'user',
    "roles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "dernier_login" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "utilisateurs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commande_fichiers" (
    "id" SERIAL NOT NULL,
    "commande_id" INTEGER NOT NULL,
    "nom_original" TEXT NOT NULL,
    "cle_stockage" TEXT NOT NULL,
    "taille" BIGINT NOT NULL DEFAULT 0,
    "content_type" TEXT,
    "depose_par" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commande_fichiers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "commandes_numero_commande_key" ON "commandes"("numero_commande");

-- CreateIndex
CREATE INDEX "idx_commandes_date" ON "commandes"("date_commande");

-- CreateIndex
CREATE INDEX "idx_commandes_statut" ON "commandes"("statut");

-- CreateIndex
CREATE INDEX "idx_commandes_client" ON "commandes"("client_id");

-- CreateIndex
CREATE UNIQUE INDEX "devis_commande_id_key" ON "devis"("commande_id");

-- CreateIndex
CREATE UNIQUE INDEX "devis_numero_devis_key" ON "devis"("numero_devis");

-- CreateIndex
CREATE INDEX "idx_devis_lignes_devis" ON "devis_lignes"("devis_id");

-- CreateIndex
CREATE UNIQUE INDEX "articles_designation_key" ON "articles"("designation");

-- CreateIndex
CREATE INDEX "idx_articles_mouvements_article" ON "articles_mouvements"("article_id");

-- CreateIndex
CREATE INDEX "idx_versements_client" ON "versements"("client_id", "date_versement");

-- CreateIndex
CREATE INDEX "idx_affectations_versement" ON "versement_affectations"("versement_id");

-- CreateIndex
CREATE INDEX "idx_affectations_commande" ON "versement_affectations"("commande_id");

-- CreateIndex
CREATE INDEX "idx_interactions_client" ON "client_interactions"("client_id");

-- CreateIndex
CREATE UNIQUE INDEX "matieres_conso_mois_key" ON "matieres_conso"("mois");

-- CreateIndex
CREATE UNIQUE INDEX "utilisateurs_username_key" ON "utilisateurs"("username");

-- CreateIndex
CREATE UNIQUE INDEX "commande_fichiers_cle_stockage_key" ON "commande_fichiers"("cle_stockage");

-- CreateIndex
CREATE INDEX "idx_commande_fichiers_commande" ON "commande_fichiers"("commande_id");

-- AddForeignKey
ALTER TABLE "commandes" ADD CONSTRAINT "commandes_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devis" ADD CONSTRAINT "devis_commande_id_fkey" FOREIGN KEY ("commande_id") REFERENCES "commandes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devis" ADD CONSTRAINT "devis_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devis_lignes" ADD CONSTRAINT "devis_lignes_devis_id_fkey" FOREIGN KEY ("devis_id") REFERENCES "devis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devis_lignes" ADD CONSTRAINT "devis_lignes_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles_mouvements" ADD CONSTRAINT "articles_mouvements_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles_mouvements" ADD CONSTRAINT "articles_mouvements_devis_id_fkey" FOREIGN KEY ("devis_id") REFERENCES "devis"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "versements" ADD CONSTRAINT "versements_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "versement_affectations" ADD CONSTRAINT "versement_affectations_versement_id_fkey" FOREIGN KEY ("versement_id") REFERENCES "versements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "versement_affectations" ADD CONSTRAINT "versement_affectations_commande_id_fkey" FOREIGN KEY ("commande_id") REFERENCES "commandes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "historique_statuts" ADD CONSTRAINT "historique_statuts_commande_id_fkey" FOREIGN KEY ("commande_id") REFERENCES "commandes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taches_suivi" ADD CONSTRAINT "taches_suivi_commande_id_fkey" FOREIGN KEY ("commande_id") REFERENCES "commandes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_interactions" ADD CONSTRAINT "client_interactions_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commande_fichiers" ADD CONSTRAINT "commande_fichiers_commande_id_fkey" FOREIGN KEY ("commande_id") REFERENCES "commandes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

