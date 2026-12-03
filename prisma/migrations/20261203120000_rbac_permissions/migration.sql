-- RBAC : droits par rôle métier et par module (page « Rôles et permissions »)
CREATE TABLE "role_permissions" (
    "role" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "lecture" BOOLEAN NOT NULL DEFAULT false,
    "ecriture" BOOLEAN NOT NULL DEFAULT false,
    "suppression" BOOLEAN NOT NULL DEFAULT false,
    "modifie_par" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role","module")
);
