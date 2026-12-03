-- Numérotation commande / devis : 01545/26 → C1545/2026, DEV 01545/26 [vN] → D1545/2026 [vN].
-- Les suites FAC, REC et BL groupé gardent leur format ; seuls les OP / BL repris du code de la commande suivent.

CREATE TEMP TABLE _map_codes AS
SELECT id,
       numero_commande AS ancien,
       regexp_replace(numero_commande, '^0*(\d+)/(\d{2})$', 'C\1/20\2') AS nouveau
FROM commandes
WHERE numero_commande ~ '^\d{5,}/\d{2}$';

-- Documents OP, et BL non groupés (un BL groupé porte le numéro de son bon : BL 00001/26).
UPDATE documents_commande d
SET numero = d.type || ' ' || m.nouveau || substr(d.numero, length(d.type || ' ' || m.ancien) + 1)
FROM _map_codes m
WHERE d.commande_id = m.id
  AND d.bon_livraison_id IS NULL
  AND d.numero LIKE d.type || ' ' || m.ancien || '%';

-- Instantanés JSON : valeur exacte du code, numéros de devis (DEV …), OP …, et BL … des BL non groupés.
UPDATE documents_commande d
SET donnees = replace(replace(replace(replace(d.donnees::text,
        'DEV ' || m.ancien, 'D' || substr(m.nouveau, 2)),
        '"' || m.ancien || '"', '"' || m.nouveau || '"'),
        'OP ' || m.ancien, 'OP ' || m.nouveau),
        'BL ' || m.ancien,
        CASE WHEN EXISTS (SELECT 1 FROM documents_commande x WHERE x.commande_id = m.id AND x.type = 'BL' AND x.bon_livraison_id IS NOT NULL)
             THEN 'BL ' || m.ancien ELSE 'BL ' || m.nouveau END)::jsonb
FROM _map_codes m
WHERE d.commande_id = m.id;

UPDATE factures f
SET donnees = replace(replace(replace(replace(f.donnees::text,
        'DEV ' || m.ancien, 'D' || substr(m.nouveau, 2)),
        '"' || m.ancien || '"', '"' || m.nouveau || '"'),
        'OP ' || m.ancien, 'OP ' || m.nouveau),
        'BL ' || m.ancien,
        CASE WHEN EXISTS (SELECT 1 FROM documents_commande x WHERE x.commande_id = m.id AND x.type = 'BL' AND x.bon_livraison_id IS NOT NULL)
             THEN 'BL ' || m.ancien ELSE 'BL ' || m.nouveau END)::jsonb
FROM _map_codes m
WHERE f.commande_id = m.id;

UPDATE factures f
SET bl_numero = replace(f.bl_numero, m.ancien, m.nouveau)
FROM _map_codes m
WHERE f.commande_id = m.id
  AND f.bl_numero LIKE 'BL ' || m.ancien || '%'
  AND NOT EXISTS (SELECT 1 FROM documents_commande x WHERE x.commande_id = m.id AND x.type = 'BL' AND x.bon_livraison_id IS NOT NULL);

UPDATE devis
SET numero_devis = regexp_replace(numero_devis, '^DEV 0*(\d+)/(\d{2})', 'D\1/20\2')
WHERE numero_devis ~ '^DEV \d{5,}/\d{2}( v\d+)?$';

UPDATE commandes c
SET numero_commande = m.nouveau
FROM _map_codes m
WHERE c.id = m.id;

DROP TABLE _map_codes;
