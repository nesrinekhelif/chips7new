# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Équipe interne de CHIP7, sur PC (pas d'usage mobile prévu, pas d'accès client) :

- **Administration** : réception des commandes, devis, documents (BL, factures), encaissements.
- **Gérant** : validation des devis, supervision, indicateurs, décisions de paiement.
- **Technique** : préparation et validation des tracés.
- **Production** : fabrication des formes à l'atelier, sur des postes fixes.

Un même utilisateur peut cumuler plusieurs rôles. Chacun ouvre l'application pour savoir ce qu'il a à faire (« Ma file ») et faire avancer les commandes.

## Product Purpose

Piloter le cycle de vie complet d'une commande de forme de découpe, de la réception au solde : réception → devis → service technique → production → récupération → logistique (BL) → livraison → facture/solde.

Le succès se mesure d'abord au **respect de la procédure** : chaque commande passe par les bonnes étapes, dans le bon ordre, avec la bonne personne, et en laisse une trace vérifiable.

## Positioning

Outil métier taillé pour la procédure interne de CHIP7 (fabricant de formes de découpe pour l'emballage et le cartonnage), pas un ERP générique : les étapes, rôles, documents et règles de numérotation sont ceux de l'entreprise.

## Operating Context

- Travail de bureau et d'atelier sur ordinateur, en français.
- Fichiers clients (tracés) et fichiers société stockés par commande.
- Documents imprimés et remis : devis, ordre de production, bon de livraison, facture.
- Montants en dinars algériens (DA) ; commandes avec ou sans facture (TVA seulement si facture).
- Un site vitrine public (`/`) présente l'entreprise et donne accès à l'application (`/app`).

## Capabilities and Constraints

- Commandes avec procédure à étapes et rôles, historique des statuts, file de travail par utilisateur.
- Devis versionnés (brouillon, validation gérant, envoi, acceptation, avenants).
- Finances : versements affectés en FIFO, avoirs, soldes, balance âgée ; les affectations ne sont jamais supprimées, seulement retirées (piste d'audit).
- Numérotation réglementée des pièces (format du type 01545/26).
- Clients, articles et stock, base de tracés, indicateurs, import Excel.
- Stack existante : Next.js 14, PostgreSQL/Prisma, MinIO, NextAuth (sessions de 12 h), Tailwind + composants façon shadcn/ui.
- Interface en français uniquement.
- **Exigence ferme** : les documents imprimables (devis, BL, factures) doivent rester conformes à la réglementation algérienne (montants en DA, TVA, mentions et numérotation obligatoires).

## Brand Commitments

- Nom **CHIP7**, logo existant `public/logo-chip7.png`.
- Identité CMYK à conserver : cyan, magenta, jaune et noir (encre) — l'univers de l'imprimerie et du cartonnage.

## Evidence on Hand

- Logo : `public/logo-chip7.png`.
- Coordonnées de l'entreprise non renseignées (marquées « À compléter » sur le site vitrine) : ne pas en inventer.
- Aucun témoignage, chiffre client ou référence publiable fourni.

## Product Principles

1. **La procédure d'abord** : l'interface guide vers l'étape suivante et empêche de sauter une étape ; une action doit toujours dire qui l'a faite et quand.
2. **Chacun voit son travail** : ce qui est à faire pour mon rôle passe avant tout le reste.
3. **La trace est sacrée** : rien d'important ne s'efface, tout se corrige par un mouvement visible.
4. **Les documents font foi** : ce qui s'imprime (devis, BL, facture) doit être exact et conforme, sans retouche manuelle.

## Accessibility & Inclusion

Aucune exigence particulière établie au-delà des bonnes pratiques (usage sur PC, lisibilité, contraste).
