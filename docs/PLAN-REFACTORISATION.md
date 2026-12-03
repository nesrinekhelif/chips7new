# CHIP7 — Plan de refactorisation (bonnes pratiques)

Établi le 2026-10-04 à partir d'une lecture du dépôt (≈ 25 000 lignes dans `src/`, 41 routes API, 635 lignes de schéma Prisma, 30 fichiers de tests + 9 scénarios de recette).

## 1. Diagnostic

### Ce qui est déjà solide (à préserver)
- **Domaine bien isolé** : `workflow.ts` (machine d'états déclarative), `devis.ts`, `finance-statut.ts`, `numerotation.ts` sont des modules purs, testés (`*.test.ts`) ; les accès base sont séparés dans les `*-serveur.ts`.
- **Enveloppe de route `route()`** (`src/lib/api.ts`) : session, rôles, id, erreurs zod → un seul chemin d'erreur. 0 `@ts-ignore`, 0 `eslint-disable`, 0 TODO. `tsc --noEmit` passe.
- **Recette de bout en bout** (`tests/recette`, base temporaire) : filet de sécurité précieux pour refactorer.
- Montants en `Decimal` côté base, transactions utilisées (13), `output: "standalone"`.

### Constats (par gravité)

| # | Constat | Preuve | Risque |
|---|---------|--------|--------|
| S1 | **Next 14.2.18** : des failles connues corrigées dans les 14.2.x suivantes (dont le contournement de middleware, 14.2.25). L'auth des pages repose sur le middleware ; l'API est protégée en plus par `route()` (défense en profondeur OK). | `package.json` | Élevé |
| S2 | **`xlsx` 0.18.5** (SheetJS npm, abandonné, vulnérabilités connues) utilisé pour l'import de fichiers fournis par des utilisateurs. | `api/import/route.ts` (325 l.) | Élevé |
| S3 | Pas d'**anti-force-brute** sur la connexion, pas d'**en-têtes de sécurité** (CSP, HSTS, X-Frame…), pas de validation des variables d'environnement au démarrage ; secrets par défaut dans `.env.example` (`admin123`, `chip7-dev-secret-change-me`). | `auth.ts`, `next.config.mjs` | Moyen |
| S4 | **Rôle/permissions** : `route()` contrôle les rôles, mais `src/middleware.ts` ne protège que `/app/utilisateurs` ; le reste est contrôlé côté client (`(session.user as any).role`). | `middleware.ts`, `header.tsx`, `clients/page.tsx` | Moyen |
| Q1 | **Aucune config ESLint** (`next lint` est un script mais pas de `.eslintrc`) → pas de règles automatiques, pas de Prettier, pas de CI (`.github` absent), pas de hooks pré-commit. | racine | Moyen |
| Q2 | **37 `any`** concentrés sur : session NextAuth (`auth.ts`, pas d'augmentation de types), formulaires (`commande-form`, `articles`, `utilisateurs`), tableau de bord, `catch (e: any)`. | grep | Moyen |
| Q3 | **Composants géants** : `devis-panel.tsx` 1164 l., `commandes/[id]/page.tsx` 677 l. (19 `useState`), `articles/page.tsx` 478 l., `(dashboard)/page.tsx` 468 l. | `wc -l` | Moyen |
| Q4 | **`workflow.ts` 1090 l.** (rôles + statuts + étapes + 30 actions + évaluation dans un fichier), `finances.ts` 773 l. mêlant accès base, FIFO, crédit, créances, encours. | `wc -l` | Moyen |
| Q5 | **Récupération de données côté client « à la main »** : 34 fichiers font `fetch()` + `useState/useEffect`, avec 3 façons différentes de gérer erreurs/chargement, aucun cache, aucune annulation systématique. 57 fichiers `"use client"` (les pages liste pourraient être des Server Components). | grep | Moyen |
| Q6 | **Requêtes non bornées** : 38 `findMany` pour 15 `take:` → listes (commandes, clients, devis, kanban) chargées en entier ; pas de pagination côté API. | grep | Moyen (croît avec les données) |
| Q7 | **Contrat API non typé** : les types de réponse sont redéfinis à la main dans chaque page ; `serialize.ts` (`toPlain`) convertit Decimal/BigInt en nombres de façon ad hoc. | `serialize.ts`, pages | Moyen |
| Q8 | **Flottants pour des grandeurs métier** (`tauxTva`, `acomptePct`, `coefficient*`, dimensions) — acceptable pour mm/m², mais `tauxTva` et pourcentages devraient être `Decimal` ; mélange `Number()`/`Decimal` dans `finances.ts`. | `schema.prisma` | Faible→Moyen |
| Q9 | Mise en forme dupliquée (`formatDA` + `impression/format.ts` + `indicateurs/format.ts` + `toLocaleString`), constantes en doublon (`ROLES_EDITION` dans `devis-panel` vs `workflow`). | grep | Faible |
| Q10 | Pages dashboard : un seul `error.tsx`/`loading.tsx` global ; pas de `not-found.tsx`. | `find` | Faible |
| O1 | **Hygiène du dépôt / ops** : 76 fichiers modifiés non commités (dont 6 migrations non suivies), `docker-compose` dev lance `npm install` à chaque démarrage, Dockerfile en `npm install` (pas `npm ci`), pas de healthcheck `/api/health`, pas de logs structurés (2 `console.*`), sauvegardes seulement par script PowerShell manuel. | `git status`, `Dockerfile` | Moyen |
| T1 | **Couverture** : bon sur la logique pure ; presque rien sur les composants React ni sur les routes hors recette ; pas de seuil de couverture. | `tests/` | Moyen |

## 2. Principes directeurs

1. **Pas de big-bang** : chaque lot est livrable seul, vert (`typecheck` + `test` + `test:recette`) et réversible.
2. **Filet d'abord** : on ne déplace pas de code non couvert sans test de caractérisation.
3. **Comportement identique** : refactor ≠ fonctionnalité. Aucun changement de schéma sans migration relue.
4. **Un seul chemin** : une façon de faire (appel API, erreur, format, droit d'accès).
5. **Dépendances dirigées** : `ui → features → lib/domaine`, jamais l'inverse ; domaine pur sans Prisma ni React.

## 3. Plan par lots

Chaque lot : objectif · tâches · critère de sortie · effort (S ≤ ½ j, M ≈ 1-2 j, L ≈ 3-5 j).

### Lot 0 — Stabiliser la base de travail (S) — *prérequis*
- Trier et commiter le travail en cours (76 fichiers, migrations `2026093…` à `2026100…`) **par chemin** (`git add <chemin>`), vérifier l'ordre/horodatage des migrations (sessions parallèles).
- Supprimer `tsconfig.tsbuildinfo` du suivi s'il y est ; vérifier `/sauvegardes` ignoré (OK).
- Étiqueter `git tag avant-refactor`.
- **Sortie** : arbre propre, `npm run typecheck && npm test && npm run test:recette` verts.

### Lot 1 — Garde-fous qualité & CI (M)
- ESLint (`next/core-web-vitals` + `@typescript-eslint/strict-type-checked` progressif) + Prettier ; règles : `no-explicit-any` en *warn* puis *error*, `consistent-type-imports`, `no-floating-promises`, `import/no-cycle`.
- Husky + lint-staged (lint + typecheck rapide au commit).
- Workflow CI (GitHub Actions) : `npm ci` → `lint` → `typecheck` → `test` → `prisma migrate deploy` sur Postgres service → `test:recette` → `build`.
- Couverture Vitest (`@vitest/coverage-v8`) avec seuil sur `src/lib` (≥ 80 %).
- Script `check` unique (`npm run check`).
- **Sortie** : CI verte sur `main`, PR bloquées si rouge.

### Lot 2 — Sécurité & configuration (M) — *prioritaire, à faire en parallèle du lot 1*
- **Next 14.2.x dernier patch** (S1) puis, en lot séparé (voir lot 9), évaluer Next 15.
- **Remplacer `xlsx`** (S2) par `exceljs` ou le paquet SheetJS officiel (CDN) ; limiter taille/lignes/types MIME à l'import, valider chaque ligne avec zod.
- `src/lib/env.ts` : schéma zod des variables (`DATABASE_URL`, `NEXTAUTH_SECRET` ≥ 32 car., MinIO…) ; échec au démarrage si invalide ; refuser les secrets par défaut en `production`.
- Limitation de débit sur `authorize` (compteur en base ou mémoire + verrou temporaire après N échecs, message neutre).
- En-têtes de sécurité dans `next.config.mjs` (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors`).
- Autorisation côté serveur des **pages** : un `requireSession`/`requireRole` appelé dans les layouts serveur, plutôt que (seulement) middleware + test client du rôle.
- Audit `npm audit --omit=dev` dans la CI.
- **Sortie** : `npm audit` sans vulnérabilité haute/critique, test d'intégration « route protégée sans session → 401 » pour toutes les routes (boucle sur `find route.ts`).

### Lot 3 — Typage strict & contrat API (M→L)
- Augmenter les types NextAuth (`src/types/next-auth.d.ts` : `user.id/role/roles`, `JWT`) → supprimer tous les `as any` d'`auth.ts`, `header.tsx`, pages (Q2).
- `catch (e: unknown)` + helper `messageErreur(e)`.
- Activer `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` (par étape, `// @ts-expect-error` interdit).
- **Schémas zod = source de vérité** : pour chaque ressource, `src/lib/validations/<x>.ts` exporte le schéma d'entrée **et** le type de réponse (`z.infer`) ; les pages importent ces types (Q7).
- Remplacer `toPlain` par des *mappers* explicites `versDto(row)` (Decimal → string/number documenté) par ressource ; test unitaire de chaque mapper.
- Envisager `tRPC` ou `next-safe-action` **uniquement** si le coût de maintenance du contrat reste élevé après cette étape (sinon on garde `route()`).
- **Sortie** : 0 `any` explicite dans `src/` hors tests ; types de réponse partagés client/serveur.

### Lot 4 — Découpage du domaine (L)
Cible d'arborescence (déplacement progressif, ré-exports temporaires pour ne rien casser) :

```
src/
  domain/                 # pur : aucune dépendance Prisma/React/Next
    workflow/             # roles.ts, statuts.ts, etapes.ts, dossier.ts, evaluer.ts
      actions/            # une action ou famille par fichier : reception.ts, technique.ts, production.ts, livraison.ts, cloture.ts, avenant.ts…
    devis/ finance/ documents/ numerotation/
  server/                 # Prisma + S3 : dépôts (repositories) et services
    repositories/         # commande.repo.ts, devis.repo.ts, versement.repo.ts…
    services/             # facturation.service.ts, finance.service.ts (FIFO, crédit), dossier.service.ts
    db.ts storage.ts auth.ts env.ts
  features/               # UI par fonctionnalité
    commandes/ devis/ clients/ finances/ livraisons/ …
  components/ui/          # design system (shadcn)
  app/                    # routes minces : valider → appeler un service → répondre
```
- Éclater `workflow.ts` (Q4) : `ACTIONS` en un fichier par étape + registre ; garder l'API publique (`getAction`, `verifier`, `actionsDisponibles`, `peutAgir`).
- Éclater `finances.ts` : FIFO/affectation, crédit, créances/encours (lecture), opérations sur versement ; transactions passées en paramètre (`tx: Prisma.TransactionClient`) pour composer sans imbriquer.
- Remplacer `*-serveur.ts` par services/dépôts ; les routes ne contiennent plus de logique (cible : ≤ 40 lignes par route).
- Règle `import/no-restricted-paths` : `domain` n'importe jamais `server`/`features`.
- **Sortie** : aucune fonction > 80 lignes dans `domain`, tests de caractérisation inchangés et verts.

### Lot 5 — Données & performance (M)
- Pagination par curseur + filtres/tri côté serveur sur `commandes`, `clients`, `devis`, `factures`, `versements`, `traces` (Q6) ; plafond `take` par défaut.
- `select`/`include` minimaux ; vérifier N+1 (journaliser les requêtes en dev, `prisma.$on("query")`).
- Index manquants à partir des `where/orderBy` réels (seulement 19 `@@index`) ; `EXPLAIN` sur kanban, file, créances, indicateurs.
- Pourcentages/TVA en `Decimal(5,2)` (Q8) via migration + backfill ; Float conservé pour mm/m².
- Contraintes d'intégrité (CHECK montants ≥ 0, unicité numéros par année) revues dans une migration dédiée.
- Agrégations lourdes (`indicateurs`, `analyse`, `creances`) : requêtes SQL/`groupBy` plutôt que boucles JS ; mise en cache courte (`unstable_cache` + revalidation par tag).
- **Sortie** : listes < 300 ms avec jeu de test de 50 k commandes (script de seed de charge).

### Lot 6 — Frontend : données, état, composants (L)
- Adopter **TanStack Query** (ou Server Components + Server Actions pour les lectures simples) : un client `api.ts` typé (`fetchJson<T>`), gestion d'erreur/chargement/annulation uniforme, invalidation après mutation (Q5).
- Pages de liste → **Server Components** qui chargent via les services, îlots client pour les filtres/dialogues (réduire les 57 `"use client"`).
- Formulaires : **react-hook-form + zodResolver partout** (déjà en dépendances) ; supprimer les `useState<any>` de `commande-form`, `articles`, `utilisateurs`.
- Découper `devis-panel.tsx` (1164 l.) en : `DevisEntete`, `DevisLignes`, `LigneComposants`, `DevisTotaux`, `DevisActions` + hook `useDevis`; `commandes/[id]/page.tsx` en panneaux + `useCommande` (19 `useState` → reducer/Query).
- Extraire un `src/lib/format.ts` unique (DA, dates, mm/m²) et supprimer les doublons (Q9) ; constantes de rôles importées du domaine, jamais redéfinies.
- `error.tsx`, `loading.tsx`, `not-found.tsx` par segment ; états vides/erreur uniformes.
- Accessibilité : labels, focus des dialogues Radix, contrastes ; tests `@testing-library/react` sur les composants critiques (action-dialog, devis, versements).
- **Sortie** : aucun fichier de composant > 300 lignes ; un seul mécanisme d'appel API.

### Lot 7 — Observabilité & exploitation (M)
- Logger structuré (`pino`) avec id de requête et utilisateur ; supprimer `console.*` ; erreurs 500 journalisées avec contexte.
- `/api/health` (base + S3) + `healthcheck` Docker de l'app.
- Dockerfile : `npm ci`, couche de dépendances mise en cache, `prisma migrate deploy` au démarrage de l'image de production (ou job séparé), utilisateur non-root (déjà OK), `.dockerignore`.
- Séparer clairement `docker-compose.yml` (dev) et `docker-compose.prod.yml` ; secrets par fichiers/variables, pas en clair.
- Sauvegardes : planifier `sauvegarde.ps1` (ou `pg_dump` en conteneur) avec rotation et **test de restauration** documenté.
- Journal d'audit : vérifier que toute mutation sensible (versement, annulation facture, changement de rôle) écrit l'historique avec l'auteur.
- **Sortie** : runbook `docs/EXPLOITATION.md` (déploiement, restauration, rotation des secrets).

### Lot 8 — Tests (M, continu)
- Pyramide cible : unitaires domaine (déjà bons) → **tests de services avec base réelle** (conteneur Postgres) → recette E2E existante → quelques tests UI/Playwright sur les 3 parcours critiques (devis→commande, versement FIFO, livraison).
- Tests de propriétés (`fast-check`) pour FIFO/affectation et calcul de devis (somme des affectations = versement, jamais de reste négatif).
- Seuils de couverture par dossier (`domain` ≥ 90 %, `server` ≥ 70 %).
- Données de test via fabriques (`creerCommande({...})`) plutôt que littéraux.

### Lot 9 — Montées de version (L, en dernier)
- Next 14 → 15 (async `params`/`cookies`, cache), React 19, `eslint` 9 flat config, Tailwind 4, Prisma 6, `recharts` 3, `lucide-react` 1.x : **un outil à la fois**, branche dédiée, recette complète.
- Politique : Renovate/Dependabot hebdomadaire, groupes mineurs/patch auto-mergés si la CI est verte.

## 4. Ordre et dépendances

```
Lot 0 ─┬─ Lot 1 (CI, lint) ──┬─ Lot 3 (types) ── Lot 4 (domaine) ── Lot 5 (données) ── Lot 6 (front) ── Lot 9
       └─ Lot 2 (sécurité) ──┘                                         │
                              Lot 7 (ops) et Lot 8 (tests) : en continu, dès le lot 1
```
Ordre recommandé de livraison : **0 → 2 → 1 → 3 → 4 → 5 → 6 → 7/8 → 9**. Effort total estimé : 5 à 7 semaines à un rythme de 1 lot/semaine, les lots 2 et 1 pouvant être faits en 3-4 jours.

## 5. Quick wins (≤ 1 jour chacun, sans risque)
1. Mettre Next à la dernière 14.2.x (S1).
2. Augmentation des types NextAuth → supprime ~15 des 37 `any`.
3. Config ESLint + Prettier + script `check`.
4. `npm ci` dans le Dockerfile et `.dockerignore`.
5. `src/lib/env.ts` validé par zod.
6. Un `format.ts` unique.
7. `not-found.tsx` + `error.tsx` par segment.
8. Test automatique « toutes les routes API refusent sans session ».

## 6. Définition de « terminé » pour chaque lot
- `npm run typecheck`, `npm test`, `npm run test:recette`, `npm run build` verts en CI.
- Aucun changement de comportement observable (sauf correctif listé dans la PR).
- Documentation mise à jour (`README`, ce plan coché, ADR pour toute décision structurante dans `docs/adr/`).
- Commit par lot, `git add` par chemin (sessions parallèles), migrations relues avant `migrate deploy`.

## 7. Risques & parades
| Risque | Parade |
|--------|--------|
| Régression métier (FIFO, numérotation, TVA) | Tests de caractérisation + recette avant tout déplacement ; propriétés `fast-check` |
| Conflits avec les sessions parallèles | Lots courts, commits fréquents, pas de renommage massif pendant qu'une autre session travaille sur le même dossier |
| Migration Decimal sur données réelles | Sauvegarde + restauration testée avant (`scripts/sauvegarde.ps1`), migration en deux temps (ajout colonne → backfill → bascule) |
| Dérive du serveur de dev Docker partagé | Ne pas redémarrer le serveur :3000 ; valider par `typecheck`/tests en local |
