import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import type { Prisma } from "@/generated/prisma/client";
import { DEVIS, decouperPage, numeroDevisDeCommande } from "@/lib/devis";
import { STATUTS, auStadeDevis } from "@/lib/workflow";

// Liste des devis (lecture seule), paginée et filtrée côté serveur. Un devis naît dans sa commande : /api/commandes/[id]/devis.
// Les dossiers au stade devis sans version enregistrée (« À chiffrer ») passent en tête de liste.

const A_CHIFFRER = "À chiffrer";
const EN_COURS = "en_cours";
const TOUS = "all";
const TAILLE_MAX = 200;

const entier = (v: string | null, defaut: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : defaut;
};

export const GET = route(async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim();
  const statut = sp.get("statut") || EN_COURS;
  const page = entier(sp.get("page"), 1);
  const taille = Math.min(entier(sp.get("taille"), 50), TAILLE_MAX);
  const contient = { contains: q, mode: "insensitive" as const };

  // Dossiers à chiffrer : peu nombreux (stade devis, sans version en cours), filtrés en mémoire
  const dossiers = await db.commande.findMany({
    where: {
      statut: { in: [STATUTS.RECUE, STATUTS.DEVIS_ENVOYE, STATUTS.ANNULEE] },
      devis: { none: { statut: { not: DEVIS.REMPLACE } } },
    },
    orderBy: [{ dateCommande: "desc" }, { id: "desc" }],
    select: {
      id: true,
      numeroCommande: true,
      statut: true,
      dateConfirmation: true,
      origine: true,
      dateCommande: true,
      client: { select: { nom: true } },
    },
  });
  const tousAChiffrer = dossiers.filter(auStadeDevis);
  const qMin = q.toLowerCase();
  const aChiffrer =
    statut === EN_COURS || statut === TOUS || statut === A_CHIFFRER
      ? tousAChiffrer.filter(
          (c) =>
            !qMin ||
            [numeroDevisDeCommande(c.numeroCommande), c.numeroCommande, c.client?.nom ?? ""].some((t) =>
              t.toLowerCase().includes(qMin)
            )
        )
      : [];

  const where: Prisma.DevisWhereInput = {
    ...(statut === EN_COURS ? { statut: { not: DEVIS.REMPLACE } } : statut === TOUS ? {} : { statut }),
    ...(q && {
      OR: [
        { numeroDevis: contient },
        { commande: { is: { numeroCommande: contient } } },
        { commande: { is: { client: { is: { nom: contient } } } } },
        { client: { is: { nom: contient } } },
      ],
    }),
  };
  const sansDevis = statut === A_CHIFFRER;
  const decoupe = decouperPage(aChiffrer.length, page, taille);

  const [nbDevis, devis, parStatut] = await Promise.all([
    sansDevis ? 0 : db.devis.count({ where }),
    sansDevis || decoupe.devisTake === 0
      ? []
      : db.devis.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: decoupe.devisSkip,
          take: decoupe.devisTake,
          include: {
            client: { select: { nom: true } },
            commande: {
              select: {
                numeroCommande: true,
                statut: true,
                dateConfirmation: true,
                origine: true,
                client: { select: { nom: true } },
              },
            },
          },
        }),
    // Compteurs par statut sur toute la base (hors versions remplacées), indépendants de la recherche
    db.devis.groupBy({
      by: ["statut"],
      where: { statut: { not: DEVIS.REMPLACE } },
      _count: { _all: true },
      _sum: { montant: true },
    }),
  ]);

  const lignes = [
    ...aChiffrer.slice(decoupe.aChiffrer.debut, decoupe.aChiffrer.fin).map((c) => ({
      cle: `c-${c.id}`,
      id: 0,
      numeroDevis: numeroDevisDeCommande(c.numeroCommande),
      version: 1,
      statut: A_CHIFFRER,
      montant: 0,
      commandeId: c.id,
      numeroCommande: c.numeroCommande,
      clientNom: c.client?.nom ?? null,
      dateCreation: c.dateCommande,
      dateValidationGerant: null,
      dateEnvoi: null,
      dateValidationClient: null,
      estimationPreliminaire: false,
      commandeConfirmee: false,
    })),
    ...devis.map((d) => ({
      cle: `d-${d.id}`,
      id: d.id,
      numeroDevis: d.numeroDevis,
      version: d.version,
      statut: d.statut,
      montant: Number(d.montant),
      commandeId: d.commandeId,
      numeroCommande: d.commande?.numeroCommande ?? null,
      clientNom: d.commande?.client?.nom ?? d.client?.nom ?? null,
      dateCreation: d.createdAt,
      dateValidationGerant: d.dateValidationGerant,
      dateEnvoi: d.dateReceptionClient,
      dateValidationClient: d.dateValidationClient,
      estimationPreliminaire: d.estimationPreliminaire,
      // Le dossier n'est une commande qu'une fois le devis accepté
      commandeConfirmee: !!d.commande && !auStadeDevis(d.commande),
    })),
  ];

  return NextResponse.json({
    lignes,
    total: aChiffrer.length + nbDevis,
    page,
    taille,
    compteurs: [
      { statut: A_CHIFFRER, count: tousAChiffrer.length, total: 0 },
      ...parStatut.map((s) => ({ statut: s.statut, count: s._count._all, total: Number(s._sum.montant ?? 0) })),
    ],
  });
});
