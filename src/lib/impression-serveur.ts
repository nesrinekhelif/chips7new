// CHIP7 — Documents imprimables (/app/imprimer/…) : session et chargement des données (lecture seule).
// Les documents figés (OP, BL, facture) sont relus depuis leur instantané ; les autres depuis la base.

import { cache } from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions, droits } from "./auth";
import { db } from "./db";
import { getParametres } from "./parametres";
import { versDocumentDTO } from "./documents";
import { chargerBon } from "./bons-livraison-serveur";
import { lignesFacture, versFactureDTO, type DonneesFacture } from "./factures";

/** Session obligatoire : sinon connexion puis retour sur la page demandée. */
export async function sessionImpression(chemin: string) {
  const session = await getServerSession(authOptions);
  if (!session) redirect(`/app/login?callbackUrl=${encodeURIComponent(chemin)}`);
  return droits(session);
}

/** Identifiant de l'URL : entier positif, sinon null (→ 404). */
export function lireId(v: string): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** En-tête entreprise (Parametres). */
export const entreprise = cache(async (): Promise<DonneesFacture["entreprise"]> => {
  const p = await getParametres();
  return {
    raisonSociale: p.raisonSociale,
    adresse: p.adresse,
    telephone: p.telephone,
    email: p.email,
    identifiantFiscal: p.identifiantFiscal,
  };
});

// ─────────────────────────── Fiche de réception (§5.1) ───────────────────────────

export const chargerReception = cache(async (id: number) => {
  const c = await db.commande.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, nom: true, telephone: true, email: true } },
      fichiers: { select: { type: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!c) return null;
  // Client existant : une autre commande de ce client, antérieure à celle-ci
  const anterieures = c.clientId
    ? await db.commande.count({
        where: {
          clientId: c.clientId,
          id: { not: c.id },
          OR: [{ dateCommande: { lt: c.dateCommande } }, { createdAt: { lt: c.createdAt } }],
        },
      })
    : 0;
  // Pièces jointes : nombre de fichiers déposés par type
  const pieces = new Map<string, number>();
  for (const f of c.fichiers) pieces.set(f.type, (pieces.get(f.type) ?? 0) + 1);
  return { commande: c, clientExistant: anterieures > 0, pieces };
});

// ─────────────────────────── Devis (§5.2) ───────────────────────────

export const chargerDevis = cache(async (id: number) => {
  const d = await db.devis.findUnique({
    where: { id },
    include: {
      lignes: { orderBy: { id: "asc" } },
      client: { select: { nom: true, adresse: true, telephone: true, email: true } },
      commande: {
        select: {
          id: true,
          numeroCommande: true,
          nomFichier: true,
          avecFacture: true,
          typeEntree: true,
          quantite: true,
          longueurMm: true,
          largeurMm: true,
          surfaceM2: true,
          typeLame: true,
          matiereSupport: true,
          client: { select: { nom: true, adresse: true, telephone: true, email: true } },
        },
      },
    },
  });
  if (!d) return null;
  const montantHt = Number(d.montantHt);
  return {
    devis: d,
    client: d.commande?.client ?? d.client ?? null,
    // Avec facture : commande « avec facture » (TVA) ; ancien devis sans commande : d'après la TVA
    avecFacture: d.commande ? d.commande.avecFacture : d.tauxTva > 0,
    // Coefficient intégré au prix unitaire, comme sur la facture (lib/factures)
    lignes: lignesFacture(
      d.lignes.map((l) => ({
        designation: l.designation,
        typeCalcul: l.typeCalcul,
        quantite: Number(l.quantite),
        prixUnitaire: Number(l.prixUnitaire),
      })),
      d.coefficient,
      montantHt
    ),
    montants: {
      ht: montantHt,
      tauxTva: d.tauxTva,
      tva: Number(d.montantTva),
      ttc: Number(d.montantTtc),
      du: Number(d.montant),
    },
  };
});

// ─────────────────────────── Documents figés : OP, BL, facture ───────────────────────────

export const chargerDocument = cache(async (id: number) => {
  const d = await db.documentCommande.findUnique({ where: { id } });
  return d ? versDocumentDTO(d) : null;
});

export const chargerFacture = cache(async (id: number) => {
  const f = await db.facture.findUnique({ where: { id } });
  if (!f) return null;
  const dto = versFactureDTO(f);
  // Montants des colonnes (source de vérité) sur l'instantané, comme dans le panneau Documents
  const donnees: DonneesFacture = {
    ...dto.donnees,
    montantHt: dto.montantHt,
    tauxTva: dto.tauxTva,
    montantTva: dto.montantTva,
    montantTtc: dto.montantTtc,
  };
  // Facture groupée : toutes les commandes du numéro sur un seul document (lignes préfixées par la commande)
  const lignes = await db.facture.findMany({ where: { numero: f.numero }, orderBy: { id: "asc" } });
  if (lignes.length > 1) {
    const dtos = lignes.map(versFactureDTO);
    const somme = (cle: "montantHt" | "montantTva" | "montantTtc") =>
      Math.round(dtos.reduce((s, x) => s + x[cle], 0) * 100) / 100;
    const uniques = (v: (string | null)[]) => [...new Set(v.filter((x): x is string => !!x))].join(", ") || null;
    Object.assign(donnees, {
      codeCommande: uniques(dtos.map((x) => x.donnees.codeCommande)) ?? donnees.codeCommande,
      numeroDevis: uniques(dtos.map((x) => x.donnees.numeroDevis)),
      numeroBL: uniques(dtos.map((x) => x.donnees.numeroBL)),
      designation: "",
      lignes: dtos.flatMap((x) =>
        (Array.isArray(x.donnees.lignes) ? x.donnees.lignes : []).map((l) => ({
          ...l,
          designation: `[${x.donnees.codeCommande}] ${x.donnees.designation ? `${x.donnees.designation} — ` : ""}${l.designation}`,
        }))
      ),
      montantHt: somme("montantHt"),
      montantTva: somme("montantTva"),
      montantTtc: somme("montantTtc"),
    });
    return { ...dto, ...{ montantHt: donnees.montantHt, montantTva: donnees.montantTva, montantTtc: donnees.montantTtc }, donnees };
  }
  return { ...dto, donnees };
});

// ─────────────────────────── Bon de livraison groupé ───────────────────────────

export const chargerBonLivraison = cache(async (id: number) => {
  const bon = await chargerBon(id);
  if (!bon) return null;
  const client = bon.client
    ? await db.client.findUnique({ where: { id: bon.client.id }, select: { nom: true, adresse: true, telephone: true } })
    : null;
  return { bon, client };
});

// ─────────────────────────── Fiche de fin de production ───────────────────────────

export const chargerFinProduction = cache(async (id: number) => {
  const c = await db.commande.findUnique({
    where: { id },
    select: {
      id: true,
      numeroCommande: true,
      nomFichier: true,
      quantite: true,
      longueurMm: true,
      largeurMm: true,
      surfaceM2: true,
      typeLame: true,
      matiereSupport: true,
      dateProduction: true,
      dateFinProduction: true,
      controleQualiteLe: true,
      controleQualitePar: true,
      nbReprises: true,
      emplacementStockage: true,
      client: { select: { nom: true } },
      documents: {
        where: { type: "OP", annuleLe: null },
        orderBy: { version: "desc" },
        take: 1,
        select: { numero: true, emisLe: true },
      },
    },
  });
  if (!c) return null;
  return { commande: c, op: c.documents[0] ?? null };
});

// ─────────────────────────── Reçu ───────────────────────────

export const chargerRecu = cache(async (id: number) => {
  const v = await db.versement.findUnique({
    where: { id },
    include: {
      client: { select: { nom: true, telephone: true, adresse: true } },
      affectations: {
        where: { retireLe: null },
        orderBy: { id: "asc" },
        select: { montant: true, commande: { select: { id: true, numeroCommande: true } } },
      },
    },
  });
  // Pas de reçu sans numéro (avoir, versement antérieur à la numérotation)
  if (!v || !v.numeroRecu) return null;
  // Une commande peut recevoir plusieurs affectations du même versement : cumul
  const parCommande = new Map<number, { code: string; montant: number }>();
  for (const a of v.affectations) {
    const ligne = parCommande.get(a.commande.id);
    if (ligne) ligne.montant += Number(a.montant);
    else parCommande.set(a.commande.id, { code: a.commande.numeroCommande, montant: Number(a.montant) });
  }
  return {
    versement: { ...v, montant: Number(v.montant), numeroRecu: v.numeroRecu },
    commandes: [...parCommande.values()].map((l) => ({ ...l, montant: Math.round(l.montant * 100) / 100 })),
  };
});
