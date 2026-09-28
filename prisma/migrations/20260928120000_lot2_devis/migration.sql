-- Lot 2 — Réception et devis unifiés : un devis = une version rattachée à une commande.

-- DropIndex
DROP INDEX "devis_commande_id_key";

-- AlterTable
ALTER TABLE "devis" ADD COLUMN     "acompte_pct" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "conditions_paiement" TEXT,
ADD COLUMN     "delai_production_j" INTEGER,
ADD COLUMN     "estimation_preliminaire" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "montant_ht" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "montant_ttc" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "montant_tva" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "motif_ajustement" TEXT,
ADD COLUMN     "propose_le" TIMESTAMP(3),
ADD COLUMN     "propose_par" TEXT,
ADD COLUMN     "taux_tva" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "valide_par" TEXT,
ADD COLUMN     "validite_j" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1,
ALTER COLUMN "statut" SET DEFAULT 'Brouillon';

-- AlterTable
ALTER TABLE "parametres" ADD COLUMN     "acompte_pct_defaut" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- CreateIndex
CREATE UNIQUE INDEX "devis_commande_id_version_key" ON "devis"("commande_id", "version");

-- ─────────────────────────── Reprise des données ───────────────────────────
-- Idempotent : ne traite que les anciens statuts de devis (En attente, Validé par gérant,
-- Transmis au client, Converti en commande), les anciens devis refusés sans commande non encore
-- archivés et les commandes au devis validé qui n'ont pas encore de devis. Sans données : ne fait rien.
-- Montant dû : avec facture, montant = TTC et HT = TTC / (1 + TVA) ; sans facture, HT = TTC = montant.

DO $$
DECLARE
  v_tva        NUMERIC;
  d            RECORD;
  v_origine    TEXT;
  v_du         NUMERIC(14,2);
  v_annee      INT;
  v_n          INT;
  v_code       TEXT;
  v_cmd_id     INT;
  v_statut_cmd TEXT;
  v_statut_dev TEXT;
  v_facture    BOOLEAN;
BEGIN
  SELECT COALESCE((SELECT taux_tva FROM parametres WHERE id = 1), 19) INTO v_tva;

  -- 1. Anciens devis sans commande refusés ou déjà convertis (commande supprimée) : archivés tels quels.
  --    Suffixe « (archive) » : leur numéro (ancienne suite DEV) ne doit pas bloquer « DEV <code commande> ».
  UPDATE devis
     SET statut = CASE WHEN statut = 'Converti en commande' THEN 'Accepté' ELSE 'Refusé' END,
         numero_devis = numero_devis || ' (archive)'
   WHERE commande_id IS NULL
     AND statut IN ('Refusé', 'Converti en commande')
     AND numero_devis NOT LIKE '% (archive)';

  -- 2. Autres anciens devis : nom provisoire (libère les numéros avant renommage en DEV <code commande>).
  UPDATE devis
     SET numero_devis = 'REPRISE-' || id || '|' || numero_devis
   WHERE statut IN ('En attente', 'Validé par gérant', 'Transmis au client', 'Converti en commande')
     AND numero_devis NOT LIKE 'REPRISE-%';

  FOR d IN
    SELECT * FROM devis WHERE numero_devis LIKE 'REPRISE-%' ORDER BY created_at, id
  LOOP
    v_origine := substr(d.numero_devis, strpos(d.numero_devis, '|') + 1);
    v_du := CASE WHEN d.prix_vente > 0 THEN d.prix_vente ELSE d.montant END;

    IF d.commande_id IS NOT NULL THEN
      -- 2a. Devis déjà converti en commande : devient la v1 acceptée de sa commande
      SELECT numero_commande, avec_facture INTO v_code, v_facture FROM commandes WHERE id = d.commande_id;
      v_cmd_id := d.commande_id;
      v_statut_dev := CASE d.statut
        WHEN 'En attente' THEN 'Brouillon'
        WHEN 'Validé par gérant' THEN 'Validé'
        WHEN 'Transmis au client' THEN 'Envoyé'
        ELSE 'Accepté'
      END;
    ELSE
      -- 2b. Devis sans commande en cours : nouvelle commande (code pris dans la suite CMD de l'année du devis)
      v_annee := EXTRACT(YEAR FROM d.created_at)::INT;
      LOOP
        INSERT INTO compteurs (prefixe, annee, dernier) VALUES ('CMD', v_annee, 1)
        ON CONFLICT (prefixe, annee) DO UPDATE SET dernier = compteurs.dernier + 1
        RETURNING dernier INTO v_n;
        v_code := CASE WHEN length(v_n::TEXT) >= 5 THEN v_n::TEXT ELSE lpad(v_n::TEXT, 5, '0') END
                  || '/' || lpad((v_annee % 100)::TEXT, 2, '0');
        EXIT WHEN NOT EXISTS (SELECT 1 FROM commandes WHERE numero_commande = v_code);
      END LOOP;

      v_facture := false;
      v_statut_cmd := CASE d.statut WHEN 'Transmis au client' THEN 'Devis envoyé' ELSE 'Reçue' END;
      v_statut_dev := CASE d.statut
        WHEN 'Validé par gérant' THEN 'Validé'
        WHEN 'Transmis au client' THEN 'Envoyé'
        ELSE 'Brouillon'
      END;

      INSERT INTO commandes (
        client_id, numero_commande, nom_fichier, date_commande, statut, origine,
        type_carton, type_machine, longueur_mm, largeur_mm, surface_m2,
        prix_chip7, reste_a_payer, devis_valide_le, devis_valide_par, date_devis_envoye,
        created_at, updated_at
      ) VALUES (
        d.client_id, v_code, COALESCE(NULLIF(trim(d.nom_fichier), ''), 'Devis ' || v_origine), d.created_at,
        v_statut_cmd, 'APP',
        d.type_carton, d.type_machine, d.longueur_mm, d.largeur_mm, d.surface_m2,
        CASE WHEN v_statut_dev = 'Brouillon' THEN 0 ELSE v_du END,
        CASE WHEN v_statut_dev = 'Brouillon' THEN 0 ELSE v_du END,
        CASE WHEN v_statut_dev = 'Brouillon' THEN NULL ELSE COALESCE(d.date_validation_gerant, d.created_at) END,
        CASE WHEN v_statut_dev = 'Brouillon' THEN NULL ELSE 'Reprise' END,
        CASE WHEN v_statut_dev = 'Envoyé' THEN COALESCE(d.date_reception_client, d.created_at) END,
        d.created_at, CURRENT_TIMESTAMP
      )
      RETURNING id INTO v_cmd_id;

      INSERT INTO historique_statuts (commande_id, ancien_statut, nouveau_statut, action, par, commentaire)
      VALUES (v_cmd_id, NULL, v_statut_cmd, 'reprise', 'Reprise lot 2',
              'Reprise du devis ' || v_origine || ' (' || d.statut || ')');
    END IF;

    UPDATE devis SET
      commande_id = v_cmd_id,
      version = 1,
      numero_devis = 'DEV ' || v_code,
      statut = v_statut_dev,
      montant = v_du,
      montant_ht = CASE WHEN v_facture THEN ROUND(v_du / (1 + v_tva / 100), 2) ELSE v_du END,
      taux_tva = CASE WHEN v_facture THEN v_tva ELSE 0 END,
      montant_tva = CASE WHEN v_facture THEN v_du - ROUND(v_du / (1 + v_tva / 100), 2) ELSE 0 END,
      montant_ttc = v_du,
      date_validation_gerant = CASE WHEN v_statut_dev = 'Brouillon' THEN date_validation_gerant
                                    ELSE COALESCE(date_validation_gerant, created_at) END,
      date_reception_client = CASE WHEN v_statut_dev IN ('Envoyé', 'Accepté')
                                   THEN COALESCE(date_reception_client, date_conversion, created_at)
                                   ELSE date_reception_client END,
      date_validation_client = CASE WHEN v_statut_dev = 'Accepté'
                                    THEN COALESCE(date_validation_client, date_conversion, created_at)
                                    ELSE date_validation_client END
    WHERE id = d.id;
  END LOOP;

  -- 3. Commandes au devis validé sans devis : devis v1 reconstitué depuis le prix validé
  FOR d IN
    SELECT c.* FROM commandes c
     WHERE c.devis_valide_le IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM devis x WHERE x.commande_id = c.id)
       AND NOT EXISTS (SELECT 1 FROM devis x WHERE x.numero_devis = 'DEV ' || c.numero_commande)
     ORDER BY c.id
  LOOP
    v_du := COALESCE(d.prix_chip7, 0);
    v_statut_dev := CASE
      WHEN d.statut = 'Reçue' THEN 'Validé'
      WHEN d.statut = 'Devis envoyé' THEN 'Envoyé'
      WHEN d.statut = 'Annulée' THEN 'Refusé'
      ELSE 'Accepté'
    END;

    INSERT INTO devis (
      commande_id, version, numero_devis, statut, client_id, nom_fichier,
      type_carton, type_machine, longueur_mm, largeur_mm, surface_m2,
      montant, montant_ht, taux_tva, montant_tva, montant_ttc, delai_production_j,
      date_emission, date_validation_gerant, valide_par, date_reception_client, date_validation_client,
      date_refus, created_at
    ) VALUES (
      d.id, 1, 'DEV ' || d.numero_commande, v_statut_dev, d.client_id, d.nom_fichier,
      d.type_carton, d.type_machine, d.longueur_mm, d.largeur_mm, d.surface_m2,
      v_du,
      CASE WHEN d.avec_facture THEN ROUND(v_du / (1 + v_tva / 100), 2) ELSE v_du END,
      CASE WHEN d.avec_facture THEN v_tva ELSE 0 END,
      CASE WHEN d.avec_facture THEN v_du - ROUND(v_du / (1 + v_tva / 100), 2) ELSE 0 END,
      v_du, d.delai_production_j,
      d.devis_valide_le, d.devis_valide_le, d.devis_valide_par, d.date_devis_envoye, d.date_confirmation,
      CASE WHEN d.statut = 'Annulée' THEN d.date_annulation END,
      d.devis_valide_le
    );

    INSERT INTO historique_statuts (commande_id, ancien_statut, nouveau_statut, action, par, commentaire)
    VALUES (d.id, d.statut, d.statut, 'reprise', 'Reprise lot 2',
            'Reprise du devis validé : DEV ' || d.numero_commande || ' (' || v_statut_dev || ')');
  END LOOP;
END $$;
