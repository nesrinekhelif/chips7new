# CHIP7 — Gestion des formes de decoupe

Application Next.js 14 (App Router) pour la gestion du cycle de vie des commandes de formes de decoupe:

**Reception -> Service technique -> Production -> Recuperation -> Logistique -> Livraison -> Solde**

+ Devis, CRM, Finances (versements/avoirs FIFO), Business Analyse, Import Excel, Stock articles.

## Stack technique

| Domaine | Technologie |
|--------|-------------|
| Framework | Next.js 14 (App Router, Turbopack) |
| Langage | TypeScript 5.6 |
| Base de donnees | PostgreSQL 16 (via Prisma ORM) |
| Stockage fichiers | MinIO (S3-compatible via AWS SDK v3) |
| Auth | NextAuth.js (Credentials, JWT, 12h) |
| UI | Tailwind CSS 3.4, Radix UI, shadcn/ui patterns |
| Charts | Recharts |
| Design | CMYK design system (Cyan #00A4E4, Magenta #E4007F, Yellow #FFD700, Ink #121212) |
| Fonts | Plus Jakarta Sans + JetBrains Mono |
| Excel | SheetJS (xlsx) |

## Demarrage rapide

### 1. Prerequis

- Node.js 18+ (recommande 22)
- Docker & Docker Compose (pour PostgreSQL + MinIO)

### 2. Installation

```bash
cd chip7new
npm install
```

### 3. Configuration

```bash
cp .env.example .env
```

Editez `.env` avec vos identifiants. Les valeurs par defaut fonctionnent pour un dev local avec Docker.

### 4. Demarrer les services (PostgreSQL + MinIO)

```bash
docker compose up -d db minio
```

Sur macOS, Next tourne en natif (etape 6) : c'est nettement plus rapide que dans un conteneur
(pas de dossier partage ni de scrutation de fichiers). Pour tout lancer dans Docker a la place :
`docker compose up -d`, en pensant a arreter le serveur natif (les deux utilisent le port 3000).

### 5. Base de donnees

```bash
# Generer le client Prisma
npm run db:generate

# Appliquer les migrations (prisma/migrations) en base
npm run db:deploy

# Creer l'utilisateur admin par defaut
npm run db:seed
```

Identifiants par defaut: `admin` / `admin123` (modifiables via .env)

### 6. Lancer l'application

```bash
npm run dev
```

L'application est disponible sur http://localhost:3000

## Structure du projet

```
chip7new/
├── prisma/
│   ├── schema.prisma     # Schema complet
│   ├── migrations/       # Migrations SQL versionnees (prisma migrate)
│   ├── donnees/          # Scripts de reprise de donnees, a lancer apres les migrations
│   └── seed.ts           # Bootstrap admin user
├── src/
│   ├── app/
│   │   ├── (auth)/login/ # Page de connexion
│   │   ├── (dashboard)/  # Toutes les pages protegees
│   │   │   ├── page.tsx          # Tableau de bord
│   │   │   ├── commandes/        # Liste + detail commandes
│   │   │   ├── kanban/           # Vue pipeline (drag & drop)
│   │   │   ├── devis/            # Devis (workflow 5 etapes)
│   │   │   ├── articles/         # Catalogue + stock
│   │   │   ├── clients/          # Liste clients
│   │   │   ├── crm/              # Segmentation + interactions
│   │   │   ├── finances/         # Balance agee + export CSV
│   │   │   ├── analyse/          # Business intelligence
│   │   │   ├── import/           # Import Excel (UPSERT)
│   │   │   ├── processus/        # Guide d'organisation
│   │   │   └── utilisateurs/     # Gestion users (admin)
│   │   └── api/                  # 18+ routes API REST
│   ├── components/
│   │   ├── layout/               # Sidebar + Header
│   │   └── ui/                   # 15 composants shadcn/ui
│   ├── lib/
│   │   ├── db.ts                 # Prisma client singleton
│   │   ├── auth.ts               # NextAuth config
│   │   ├── storage.ts            # MinIO/S3 wrapper
│   │   ├── finances.ts           # Logique financiere (FIFO)
│   │   ├── analysis.ts           # KPIs + prevision CA
│   │   └── utils.ts              # Helpers (format, statuts)
│   ├── types/index.ts            # Interfaces TypeScript
│   ├── styles/globals.css        # Design system CMYK
│   └── middleware.ts             # Protection des routes
├── docker-compose.yml            # PostgreSQL + MinIO
├── Dockerfile                    # Image production multi-stage
├── tailwind.config.ts            # Theme CMYK
└── package.json
```

## Fonctionnalites

### Cycle de production
- Creation de commandes avec generation automatique du numero (CMD-YYYYMM-NNNN)
- 7 statuts: Nouveau -> En attente technique -> En production -> En attente recuperation -> En logistique -> Livree -> Solde
- Historique complet des changements de statut
- Dates d'etape remplies automatiquement
- Vue Kanban drag & drop

### Finances
- Versements FIFO (affectation automatique aux plus anciennes commandes ouvertes)
- Avoirs et remboursements
- Affectations jamais supprimees, seulement "retirees" (audit trail)
- Solder / Detacher une commande
- Liberation du trop-percu
- Balance agee (0-30j, 31-60j, 61-90j, >90j)
- Export CSV de la balance agee
- Changement de client avec suivi des versements

### Devis
- Workflow: En attente -> valide par gerant -> transmis au client -> converti en commande / refuse
- Transitions avec controle d'etat (machine a etats)
- Conversion automatique en commande avec generation de numero

### CRM
- Segmentation automatique: Prospect, Nouveau, Actif, Dormant, Inactif
- Interactions clients (appels, visites, emails)
- Vue detaillee avec onglets (infos, finances, interactions)

### Business Analyse
- KPIs: CA, panier moyen, taux de recouvrement, nombre de clients
- Evolution mensuelle (bars) avec MoM
- Prevision CA (regression lineaire avec intervalle de confiance)
- Top 12 clients + concentration
- Performance operationnelle (a chiffrer, fichiers manquants, devis a emettre)
- Durees des cycles de production
- Etats de paiement + debiteurs

### Import Excel
- Fichier "Situation" (.xlsx) avec feuilles mensuelles
- Mode UPSERT (cree ou met a jour)
- Cle de dedoublonnage: date + nom de fichier
- Versements jamais ecrases, seulement completes
- Clients crees automatiquement
- Journal d'import (import_log)

### Stock articles
- Catalogue avec types de calcul (surface, lineaire, mm)
- Suivi de stock optionnel avec seuil d'alerte
- Mouvements de stock traces

### Autres
- Upload de fichiers vers MinIO (presigned URLs)
- Auth NextAuth (credentials + JWT, 12h)
- Middleware de protection (admin-only pour /utilisateurs)
- Loading states, error boundaries, 404 page
- Design system CMYK complet (light theme)

## Scripts disponibles

```bash
npm run dev          # Dev server (Turbopack)
npm run build        # Build production
npm run start        # Serveur production
npm run lint         # ESLint
npm run typecheck    # Verification TypeScript
npm run db:generate  # Generer le client Prisma
npm run db:migrate   # Creer une migration apres modification du schema (dev)
npm run db:deploy    # Appliquer les migrations en attente (dev et production)
npm run db:push      # Synchroniser sans migration (prototypage uniquement)
npm run db:studio    # Prisma Studio (GUI)
npm run db:seed      # Creer l'utilisateur admin
```

En developpement, `npm run dev` utilise Turbopack. Si une page parait lente a s'afficher,
`npx next dev -p 3000` (webpack) est plus rapide sur ce projet.

## Migrations de la base

Le schema evolue par migrations versionnees dans `prisma/migrations/` (une migration = un dossier date + `migration.sql`).
La migration `20260928000000_init` est le point de depart : elle reproduit la base telle qu'elle etait au passage aux migrations.

```bash
# Apres une modification de prisma/schema.prisma : creer la migration (dev)
docker exec -it chip7new-app npx prisma migrate dev --name description_courte

# Appliquer les migrations en attente (dev, recette, production)
docker exec chip7new-app npx prisma migrate deploy

# Verifier l'etat
docker exec chip7new-app npx prisma migrate status
```

Base existante creee avant les migrations (avec `db push`) : la marquer une seule fois comme a jour
avec `npx prisma migrate resolve --applied 20260928000000_init`, puis utiliser `migrate deploy`.
Les scripts de `prisma/donnees/` (reprise de donnees) se lancent apres les migrations, dans l'ordre des dates.

## Deploiement (Docker)

```bash
docker compose -f docker-compose.yml up -d --build
```

L'application sera disponible sur le port 3000, PostgreSQL sur 5433, MinIO sur 9000.
