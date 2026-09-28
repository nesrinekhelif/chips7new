-- Numérotation CHIP7 : 5 chiffres / année (01545/26) — à exécuter après `prisma migrate deploy`
-- Aligne la table `compteurs` sur les codes déjà attribués :
--   CMD : numéros de commande et codes fichier au format 01545/26 ;
--   DEV : numéros de devis au format DEV 00001/26.
-- Les anciens numéros (CMD-202609-0001, DEV-202609-0001) restent inchangés.
-- Idempotent : ne fait jamais reculer un compteur.

INSERT INTO compteurs (prefixe, annee, dernier)
SELECT 'CMD', 2000 + (m[2])::int, MAX((m[1])::int)
FROM (
  SELECT regexp_match(trim(numero_commande), '^(\d{5,})/(\d{2})$') AS m FROM commandes
  UNION ALL
  SELECT regexp_match(trim(code_fichier), '^(\d{5,})/(\d{2})$') FROM commandes WHERE code_fichier IS NOT NULL
) t
WHERE m IS NOT NULL
GROUP BY 2
ON CONFLICT (prefixe, annee) DO UPDATE SET dernier = GREATEST(compteurs.dernier, EXCLUDED.dernier);

INSERT INTO compteurs (prefixe, annee, dernier)
SELECT 'DEV', 2000 + (m[2])::int, MAX((m[1])::int)
FROM (SELECT regexp_match(trim(numero_devis), '^DEV (\d{5,})/(\d{2})$') AS m FROM devis) t
WHERE m IS NOT NULL
GROUP BY 2
ON CONFLICT (prefixe, annee) DO UPDATE SET dernier = GREATEST(compteurs.dernier, EXCLUDED.dernier);

-- Point de départ manuel (dernier code attribué hors application) : décommenter et ajuster.
-- La prochaine commande de 2026 recevra alors 01546/26.
-- INSERT INTO compteurs (prefixe, annee, dernier) VALUES ('CMD', 2026, 1545)
-- ON CONFLICT (prefixe, annee) DO UPDATE SET dernier = GREATEST(compteurs.dernier, EXCLUDED.dernier);
