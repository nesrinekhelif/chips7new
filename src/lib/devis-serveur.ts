import type { Devis, DevisLigne, DevisLigneComposant, Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { DEVIS, devisModifiable, echeances, estDevisCourant, numeroDevis } from "./devis";
import { getParametres } from "./parametres";

// Devis côté serveur : lecture au format API (versDevisDTO), nouvelle version (négociation, avenant).

/** Filtre Prisma du devis courant (cf. estDevisCourant) : à trier par version décroissante. */
export const whereDevisCourant = {
  statut: { not: DEVIS.REMPLACE },
  NOT: { avenant: true, statut: DEVIS.REFUSE },
} satisfies Prisma.DevisWhereInput;

/** Lignes avec le détail des articles composés (à inclure dans toute lecture destinée au devis). */
export const includeLignes = {
  lignes: { orderBy: { id: "asc" }, include: { composants: { orderBy: { id: "asc" } } } },
} satisfies Prisma.DevisInclude;

type DevisAvecLignes = Devis & { lignes: (DevisLigne & { composants?: DevisLigneComposant[] })[] };

/** Devis au format API : camelCase, décimaux en nombres, lignes, `modifiable`. */
export function versDevisDTO(d: DevisAvecLignes) {
  return {
    ...d,
    montant: Number(d.montant),
    montantHt: Number(d.montantHt),
    montantTva: Number(d.montantTva),
    montantTtc: Number(d.montantTtc),
    montantPaye: Number(d.montantPaye),
    prixChip7: Number(d.prixChip7),
    prixVente: Number(d.prixVente),
    lignes: d.lignes.map((l) => ({
      id: l.id,
      articleId: l.articleId,
      designation: l.designation,
      typeCalcul: l.typeCalcul,
      quantite: l.quantite,
      prixUnitaire: Number(l.prixUnitaire),
      totalLigne: Number(l.totalLigne),
      composants: (l.composants ?? []).map((c) => ({
        id: c.id,
        articleId: c.articleId,
        designation: c.designation,
        typeCalcul: c.typeCalcul,
        quantite: c.quantite,
        prixUnitaire: Number(c.prixUnitaire),
        totalLigne: Number(c.totalLigne),
      })),
    })),
    modifiable: devisModifiable(d.statut),
  };
}

/** Réponse de GET / PUT /api/commandes/[id]/devis : versions, devis courant, paramètres, échéances. */
export async function devisDeLaCommande(commandeId: number) {
  const [versions, p, commande] = await Promise.all([
    db.devis.findMany({
      where: { commandeId },
      orderBy: { version: "desc" },
      include: includeLignes,
    }),
    getParametres(),
    db.commande.findUnique({
      where: { id: commandeId },
      select: { verse: true, client: { select: { nom: true, coefficientMarge: true } } },
    }),
  ]);
  const courant = versions.find(estDevisCourant) ?? null;

  return {
    courant: courant ? versDevisDTO(courant) : null,
    versions: versions.map(versDevisDTO),
    // Pré-remplissage d'un nouveau devis : coefficient de marge du client, avance déjà encaissée sur la commande
    commande: {
      clientNom: commande?.client?.nom ?? null,
      coefficientClient: commande?.client?.coefficientMarge ?? null,
      avance: Number(commande?.verse ?? 0),
    },
    parametres: {
      tauxTva: p.tauxTva,
      validiteDevisJ: p.validiteDevisJ,
      delaiEnvoiDevisH: p.delaiEnvoiDevisH,
      acomptePctDefaut: p.acomptePctDefaut,
    },
    echeances: echeances({
      dateValidationGerant: courant?.dateValidationGerant,
      dateEnvoi: courant?.dateReceptionClient,
      validiteJ: courant?.validiteJ ?? p.validiteDevisJ,
      delaiEnvoiDevisH: p.delaiEnvoiDevisH,
      statut: courant?.statut,
    }),
  };
}

/**
 * Copie du devis (lignes et paramètres) en version suivante, au statut Brouillon.
 * Négociation : le devis d'origine doit déjà être passé « Remplacé » dans la même transaction.
 * Avenant (`avenant`) : la version acceptée reste en vigueur jusqu'à la validation de l'avenant.
 */
export async function creerNouvelleVersion(
  tx: Prisma.TransactionClient,
  devisId: number,
  codeCommande: string,
  avenant?: { motif: string }
) {
  const source = await tx.devis.findUniqueOrThrow({
    where: { id: devisId },
    include: { lignes: { orderBy: { id: "asc" }, include: { composants: { orderBy: { id: "asc" } } } } },
  });
  const derniere = await tx.devis.aggregate({ where: { commandeId: source.commandeId }, _max: { version: true } });
  const version = (derniere._max.version ?? source.version) + 1;

  return tx.devis.create({
    data: {
      commandeId: source.commandeId,
      version,
      numeroDevis: numeroDevis(codeCommande, version),
      statut: DEVIS.BROUILLON,
      dateEmission: new Date(),
      clientId: source.clientId,
      nomFichier: source.nomFichier,
      typeCarton: source.typeCarton,
      typeMachine: source.typeMachine,
      longueurMm: source.longueurMm,
      largeurMm: source.largeurMm,
      surfaceM2: source.surfaceM2,
      coefficient: source.coefficient,
      montant: source.montant,
      montantHt: source.montantHt,
      tauxTva: source.tauxTva,
      montantTva: source.montantTva,
      montantTtc: source.montantTtc,
      delaiProductionJ: source.delaiProductionJ,
      validiteJ: source.validiteJ,
      acomptePct: source.acomptePct,
      conditionsPaiement: source.conditionsPaiement,
      notes: source.notes,
      ...(avenant && { avenant: true, motifAvenant: avenant.motif }),
      lignes: {
        create: source.lignes.map((l) => ({
          articleId: l.articleId,
          designation: l.designation,
          typeCalcul: l.typeCalcul,
          quantite: l.quantite,
          prixUnitaire: l.prixUnitaire,
          totalLigne: l.totalLigne,
          composants: {
            create: l.composants.map((c) => ({
              articleId: c.articleId,
              designation: c.designation,
              typeCalcul: c.typeCalcul,
              quantite: c.quantite,
              prixUnitaire: c.prixUnitaire,
              totalLigne: c.totalLigne,
            })),
          },
        })),
      },
    },
  });
}
