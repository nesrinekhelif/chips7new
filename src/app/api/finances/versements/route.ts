import { NextResponse } from "next/server";
import { type Prisma } from "@/generated/prisma/client";
import { ErreurApi, route } from "@/lib/api";
import { db } from "@/lib/db";
import { TYPES_VERSEMENT } from "@/lib/validations/versement";

// GET /api/finances/versements : tous les encaissements (versements, avoirs, remboursements), filtrés.
//   q        : n° reçu, client, téléphone, référence ou note (contient, sans casse)
//   type     : versement | avoir | remboursement
//   mode     : mode de paiement
//   statut   : actif | annule
//   clientId : un client
//   du / au  : dates de versement (AAAA-MM-JJ, bornes incluses)
//   page     : pagination (TAILLE_PAGE lignes)
// Réponse : { versements, total, page, pages, totaux: { versement, avoir, remboursement, net } } —
// les totaux portent sur toutes les lignes filtrées, hors annulées.

const TAILLE_PAGE = 50;

function lireDate(valeur: string | null, finDeJournee = false): Date | undefined {
  if (!valeur) return undefined;
  const d = new Date(`${valeur}T${finDeJournee ? "23:59:59.999" : "00:00:00"}`);
  if (isNaN(d.getTime())) throw new ErreurApi(400, "Date invalide (format AAAA-MM-JJ)");
  return d;
}

export const GET = route(async ({ req }) => {
  const p = new URL(req.url).searchParams;
  const q = (p.get("q") ?? "").trim();
  const type = p.get("type") || "";
  const mode = p.get("mode") || "";
  const statut = p.get("statut") || "";
  const clientId = parseInt(p.get("clientId") ?? "", 10);
  const du = lireDate(p.get("du"));
  const au = lireDate(p.get("au"), true);
  const page = Math.max(1, parseInt(p.get("page") ?? "1", 10) || 1);

  if (type && !(TYPES_VERSEMENT as readonly string[]).includes(type)) throw new ErreurApi(400, "Type inconnu");

  const where: Prisma.VersementWhereInput = {
    ...(type ? { type } : {}),
    ...(mode ? { mode } : {}),
    ...(statut === "actif" ? { annule: false } : statut === "annule" ? { annule: true } : {}),
    ...(clientId > 0 ? { clientId } : {}),
    ...(du || au ? { dateVersement: { ...(du ? { gte: du } : {}), ...(au ? { lte: au } : {}) } } : {}),
    ...(q
      ? {
          OR: [
            { numeroRecu: { contains: q, mode: "insensitive" } },
            { reference: { contains: q, mode: "insensitive" } },
            { note: { contains: q, mode: "insensitive" } },
            { client: { nom: { contains: q, mode: "insensitive" } } },
            { client: { telephone: { contains: q } } },
          ],
        }
      : {}),
  };

  const [total, lignes, sommes] = await Promise.all([
    db.versement.count({ where }),
    db.versement.findMany({
      where,
      orderBy: [{ dateVersement: "desc" }, { id: "desc" }],
      skip: (page - 1) * TAILLE_PAGE,
      take: TAILLE_PAGE,
      include: {
        client: { select: { id: true, nom: true } },
        affectations: {
          where: { retireLe: null },
          select: { montant: true, commande: { select: { id: true, numeroCommande: true } } },
        },
      },
    }),
    db.versement.groupBy({
      by: ["type"],
      where: { AND: [where, { annule: false }] },
      _sum: { montant: true },
    }),
  ]);

  const somme = (t: string) => Number(sommes.find((s) => s.type === t)?._sum.montant ?? 0);
  const totaux = {
    versement: somme("versement"),
    avoir: somme("avoir"),
    remboursement: somme("remboursement"),
    net: 0,
  };
  totaux.net = totaux.versement + totaux.avoir - totaux.remboursement;

  return NextResponse.json({
    versements: lignes.map((v) => ({
      id: v.id,
      numeroRecu: v.numeroRecu,
      type: v.type,
      dateVersement: v.dateVersement.toISOString(),
      montant: Number(v.montant),
      mode: v.mode,
      reference: v.reference,
      note: v.note,
      saisiPar: v.saisiPar,
      annule: v.annule,
      annuleMotif: v.annuleMotif,
      client: v.client,
      affecte: v.affectations.reduce((s, a) => s + Number(a.montant), 0),
      commandes: v.affectations.map((a) => a.commande),
    })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / TAILLE_PAGE)),
    totaux,
  });
});
