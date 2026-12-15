import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { ErreurApi, lireCorps, route } from "@/lib/api";
import { DEVIS, calculerDevis, devisModifiable, estAvenantEnCours, numeroDevis, totalLigne } from "@/lib/devis";
import { devisDeLaCommande, whereDevisCourant } from "@/lib/devis-serveur";
import { getParametres } from "@/lib/parametres";
import { prixCompose } from "@/lib/articles-composes";
import { STATUTS, auStadeDevis } from "@/lib/workflow";
import { deleteFile, isConfigured } from "@/lib/storage";

// Devis d'une commande : lecture des versions, enregistrement du brouillon
// (à la réception, ou brouillon d'avenant après confirmation).
// Le statut du devis n'avance que par les actions de la procédure (/api/commandes/[id]/actions).

/** "" → null : champ de formulaire vidé. */
const vide = (v: unknown) => (v === "" ? null : v);

const schemaComposant = z.object({
  articleId: z.preprocess(vide, z.coerce.number().int().positive().nullable().optional()),
  designation: z.string().trim().min(1, "Désignation de composant obligatoire"),
  typeCalcul: z.string().trim().min(1, "Type de calcul obligatoire"),
  quantite: z.coerce.number().finite().min(0, "Quantité de composant invalide"),
  prixUnitaire: z.coerce.number().finite().min(0, "Prix de composant invalide"),
});

const schemaLigne = z
  .object({
    articleId: z.preprocess(vide, z.coerce.number().int().positive().nullable().optional()),
    designation: z.string().trim().min(1, "Désignation obligatoire"),
    typeCalcul: z.string().trim().min(1, "Type de calcul obligatoire"),
    quantite: z.coerce.number().finite().min(0, "Quantité invalide"),
    prixUnitaire: z.coerce.number().finite().min(0, "Prix unitaire invalide"),
    // Article composé : détail interne ; le prix unitaire de la ligne en est la somme
    composants: z.array(schemaComposant).optional(),
  })
  .transform((l) =>
    l.composants && l.composants.length > 0 ? { ...l, prixUnitaire: prixCompose(l.composants) } : { ...l, composants: [] }
  );

const schemaDevis = z.object({
  lignes: z.array(schemaLigne),
  coefficient: z.preprocess(vide, z.coerce.number().finite().positive("Coefficient invalide").nullable().optional()),
  delaiProductionJ: z.preprocess(vide, z.coerce.number().int().min(0, "Délai invalide").nullable().optional()),
  validiteJ: z.preprocess(vide, z.coerce.number().int().min(1, "Validité : 1 à 365 jours").max(365, "Validité : 1 à 365 jours").nullable().optional()),
  acomptePct: z.preprocess(vide, z.coerce.number().min(0, "Acompte : 0 à 100 %").max(100, "Acompte : 0 à 100 %").nullable().optional()),
  conditionsPaiement: z.string().trim().nullable().optional(),
  notes: z.string().trim().nullable().optional(),
});

export const GET = route<{ id: string }>(async ({ id }) => {
  const commande = await db.commande.findUnique({ where: { id }, select: { id: true } });
  if (!commande) throw new ErreurApi(404, "Commande introuvable");
  return NextResponse.json(await devisDeLaCommande(id));
});

export const PUT = route<{ id: string }>(
  async ({ req, id, droits }) => {
    const corps = await lireCorps(req, schemaDevis);

    const commande = await db.commande.findUnique({
      where: { id },
      include: { client: { select: { coefficientMarge: true } } },
    });
    if (!commande) throw new ErreurApi(404, "Commande introuvable");

    try {
      await db.$transaction(async (tx) => {
        const courant = await tx.devis.findFirst({
          where: { commandeId: id, ...whereDevisCourant },
          orderBy: { version: "desc" },
        });
        // Hors réception, seul un brouillon d'avenant se modifie (commande ni clôturée ni annulée)
        const avenant =
          estAvenantEnCours(courant) && commande.statut !== STATUTS.CLOTUREE && commande.statut !== STATUTS.ANNULEE;
        if (commande.statut !== STATUTS.RECUE && !avenant) {
          throw new ErreurApi(409, `Devis non modifiable : la commande est au statut « ${commande.statut} »`);
        }
        // Le gérant corrige directement un devis soumis pendant sa vérification (puis le valide)
        const verificationGerant =
          courant?.statut === DEVIS.SOUMIS && (droits.estAdmin || droits.roles.includes("gerant"));
        if (courant && !devisModifiable(courant.statut) && !verificationGerant) {
          throw new ErreurApi(409, `Devis non modifiable : il est au statut « ${courant.statut} »`);
        }

        const p = await getParametres(tx);
        const coefficient = corps.coefficient ?? courant?.coefficient ?? commande.client?.coefficientMarge ?? 1;
        const calcul = calculerDevis({
          lignes: corps.lignes,
          coefficient,
          avecFacture: commande.avecFacture,
          tauxTva: p.tauxTva,
        });

        const donnees = {
          clientId: commande.clientId,
          coefficient,
          montant: new Prisma.Decimal(calcul.du),
          montantHt: new Prisma.Decimal(calcul.ht),
          tauxTva: calcul.tauxTva,
          montantTva: new Prisma.Decimal(calcul.tva),
          montantTtc: new Prisma.Decimal(calcul.ttc),
          ...(corps.delaiProductionJ !== undefined && { delaiProductionJ: corps.delaiProductionJ }),
          ...(corps.validiteJ != null && { validiteJ: corps.validiteJ }),
          ...(corps.acomptePct != null && { acomptePct: corps.acomptePct }),
          ...(corps.conditionsPaiement !== undefined && { conditionsPaiement: corps.conditionsPaiement || null }),
          ...(corps.notes !== undefined && { notes: corps.notes || null }),
        };
        const lignes = corps.lignes.map((l) => ({
          articleId: l.articleId ?? null,
          designation: l.designation,
          typeCalcul: l.typeCalcul,
          quantite: l.quantite,
          prixUnitaire: new Prisma.Decimal(l.prixUnitaire),
          totalLigne: new Prisma.Decimal(totalLigne(l.quantite, l.prixUnitaire)),
          composants: {
            create: (l.composants ?? []).map((c) => ({
              articleId: c.articleId ?? null,
              designation: c.designation,
              typeCalcul: c.typeCalcul,
              quantite: c.quantite,
              prixUnitaire: new Prisma.Decimal(c.prixUnitaire),
              totalLigne: new Prisma.Decimal(totalLigne(c.quantite, c.prixUnitaire)),
            })),
          },
        }));

        if (courant) {
          await tx.devis.update({ where: { id: courant.id }, data: donnees });
          // Les composants des lignes partent en cascade
          await tx.devisLigne.deleteMany({ where: { devisId: courant.id } });
          for (const l of lignes) await tx.devisLigne.create({ data: { ...l, devisId: courant.id } });
          return;
        }

        // Première version (ou suivante si toutes ont été remplacées)
        const derniere = await tx.devis.aggregate({ where: { commandeId: id }, _max: { version: true } });
        const version = (derniere._max.version ?? 0) + 1;
        await tx.devis.create({
          data: {
            ...donnees,
            commandeId: id,
            version,
            numeroDevis: numeroDevis(commande.numeroCommande, version),
            statut: DEVIS.BROUILLON,
            dateEmission: new Date(),
            validiteJ: corps.validiteJ ?? p.validiteDevisJ,
            acomptePct: corps.acomptePct ?? p.acomptePctDefaut,
            nomFichier: commande.nomFichier,
            typeCarton: commande.typeCarton,
            typeMachine: commande.typeMachine,
            longueurMm: commande.longueurMm,
            largeurMm: commande.largeurMm,
            surfaceM2: commande.surfaceM2,
            lignes: { create: lignes },
          },
        });
      });
    } catch (e) {
      // Deux enregistrements simultanés de la première version
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        throw new ErreurApi(409, "Le devis vient d'être créé par un autre utilisateur : rechargez la page");
      }
      throw e;
    }

    return NextResponse.json(await devisDeLaCommande(id));
  },
  { roles: ["administration", "gerant"] }
);

// Suppression d'un devis = suppression de tout le dossier tant qu'il est au stade devis
// (versions, fichiers, commande non confirmée). Après acceptation, il faut annuler la commande.
export const DELETE = route<{ id: string }>(
  async ({ id }) => {
    const commande = await db.commande.findUnique({
      where: { id },
      include: {
        fichiers: { select: { cleStockage: true } },
        devis: { select: { statut: true } },
        _count: { select: { affectations: true, factures: true } },
      },
    });
    if (!commande) throw new ErreurApi(404, "Dossier introuvable");
    if (!auStadeDevis(commande) || commande.devis.some((d) => d.statut === DEVIS.ACCEPTE)) {
      throw new ErreurApi(409, "Ce devis a été accepté : le dossier est devenu une commande, annulez-la plutôt.");
    }
    // Ne pas perdre l'historique financier
    if (commande._count.affectations > 0 || commande._count.factures > 0) {
      throw new ErreurApi(409, "Ce dossier a des versements ou des factures : il ne peut pas être supprimé.");
    }

    // Les versions de devis ne partent pas en cascade (elles resteraient « Sans commande »)
    await db.$transaction([
      db.devis.deleteMany({ where: { commandeId: id } }),
      db.commande.delete({ where: { id } }),
    ]);
    if (isConfigured()) {
      await Promise.allSettled(commande.fichiers.map((f) => deleteFile(f.cleStockage)));
    }
    return NextResponse.json({ message: "Devis supprimé" });
  },
  { roles: ["gerant"], refus: "Seuls l'administrateur et le gérant peuvent supprimer un devis" }
);
