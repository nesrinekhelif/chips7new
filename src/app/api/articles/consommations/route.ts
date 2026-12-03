import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ErreurApi, route } from "@/lib/api";

// Consommations d'articles : quantités portées par les lignes de devis (articles simples
// et composants des articles composés ; la ligne d'un article composé n'est pas comptée,
// ses composants le sont). Filtres : période, article, client, statut du devis.

const LIMITE = 5000;

function lireDate(valeur: string | null, finDeJournee: boolean): Date | undefined {
  if (!valeur) return undefined;
  const d = new Date(`${valeur}T${finDeJournee ? "23:59:59.999" : "00:00:00.000"}`);
  if (isNaN(d.getTime())) throw new ErreurApi(400, "Date invalide");
  return d;
}

function entier(valeur: string | null): number | undefined {
  if (!valeur) return undefined;
  const n = parseInt(valeur, 10);
  if (isNaN(n)) throw new ErreurApi(400, "Filtre invalide");
  return n;
}

export const GET = route(async ({ req }) => {
  const p = req.nextUrl.searchParams;
  const du = lireDate(p.get("du"), false);
  const au = lireDate(p.get("au"), true);
  const articleId = entier(p.get("articleId"));
  const clientId = entier(p.get("clientId"));
  const statut = p.get("statut");

  const devis = {
    // Par défaut : devis acceptés (consommation réelle) ; « tous » : hors refusés et remplacés
    statut: statut && statut !== "tous" ? statut : statut === "tous" ? { notIn: ["Refusé", "Remplacé"] } : "Accepté",
    ...(clientId ? { clientId } : {}),
    ...(du || au ? { createdAt: { ...(du ? { gte: du } : {}), ...(au ? { lte: au } : {}) } } : {}),
  };

  const [directes, composants] = await Promise.all([
    db.devisLigne.findMany({
      where: { devis, article: { is: { compose: false } }, ...(articleId ? { articleId } : {}) },
      orderBy: { devis: { createdAt: "desc" } },
      take: LIMITE,
      select: {
        id: true,
        articleId: true,
        designation: true,
        typeCalcul: true,
        quantite: true,
        totalLigne: true,
        devis: {
          select: {
            numeroDevis: true,
            statut: true,
            createdAt: true,
            client: { select: { id: true, nom: true } },
            commande: { select: { id: true, numeroCommande: true } },
          },
        },
      },
    }),
    db.devisLigneComposant.findMany({
      where: { ligne: { devis }, ...(articleId ? { articleId } : {}) },
      orderBy: { ligne: { devis: { createdAt: "desc" } } },
      take: LIMITE,
      select: {
        id: true,
        articleId: true,
        designation: true,
        typeCalcul: true,
        quantite: true,
        totalLigne: true,
        ligne: {
          select: {
            quantite: true,
            designation: true,
            devis: {
              select: {
                numeroDevis: true,
                statut: true,
                createdAt: true,
                client: { select: { id: true, nom: true } },
                commande: { select: { id: true, numeroCommande: true } },
              },
            },
          },
        },
      },
    }),
  ]);

  const lignes = [
    ...directes.map((l) => ({
      id: `l${l.id}`,
      articleId: l.articleId,
      designation: l.designation,
      typeCalcul: l.typeCalcul,
      quantite: l.quantite,
      total: Number(l.totalLigne),
      composeDe: null as string | null,
      date: l.devis.createdAt,
      numeroDevis: l.devis.numeroDevis,
      statut: l.devis.statut,
      client: l.devis.client,
      commande: l.devis.commande,
    })),
    ...composants.map((c) => ({
      id: `c${c.id}`,
      articleId: c.articleId,
      designation: c.designation,
      typeCalcul: c.typeCalcul,
      // Quantité du composant × quantité de la ligne composée
      quantite: c.quantite * (c.ligne.quantite || 1),
      total: Number(c.totalLigne) * (c.ligne.quantite || 1),
      composeDe: c.ligne.designation,
      date: c.ligne.devis.createdAt,
      numeroDevis: c.ligne.devis.numeroDevis,
      statut: c.ligne.devis.statut,
      client: c.ligne.devis.client,
      commande: c.ligne.devis.commande,
    })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime());

  return NextResponse.json({ lignes, tronque: directes.length >= LIMITE || composants.length >= LIMITE });
});
