-- Dossier MinIO stable du client : slug du nom figé à la création (l'id est ajouté par lib/fichiers).
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "slug_stockage" TEXT;

-- Reprise des clients existants : même règle que lib/fichiers (accents retirés, minuscules, tirets).
UPDATE "clients"
SET "slug_stockage" = COALESCE(
  NULLIF(
    TRIM(
      BOTH '-'
      FROM REGEXP_REPLACE(
        LOWER(TRANSLATE("nom", 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿœæ', 'aaaaaaceeeeiiiinooooouuuuyyoa')),
        '[^a-z0-9]+',
        '-',
        'g'
      )
    ),
    ''
  ),
  'client'
);

ALTER TABLE "clients" ALTER COLUMN "slug_stockage" SET NOT NULL;
