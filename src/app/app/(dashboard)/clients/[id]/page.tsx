import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { soldeClient, listeVersements, commandesOuvertes } from "@/lib/finances";
import { positionCredit } from "@/lib/credit-serveur";
import { listerBons } from "@/lib/bons-livraison-serveur";
import { chargerTraces } from "@/lib/traces-serveur";
import { trierTraces } from "@/lib/traces";
import { ClientDetailView } from "@/components/clients/client-detail-view";

export const dynamic = "force-dynamic";

/** Fiche client : informations, finances, bons de livraison, factures. */
export default async function ClientPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { onglet?: string };
}) {
  const id = parseInt(params.id, 10);
  if (isNaN(id)) notFound();

  const client = await db.client.findUnique({
    where: { id },
    include: {
      commandes: {
        orderBy: [{ dateCommande: "desc" }, { id: "desc" }],
        take: 100,
        select: {
          id: true, numeroCommande: true, nomFichier: true, dateCommande: true,
          statut: true, prixChip7: true, verse: true, resteAPayer: true,
          factures: { where: { annuleeLe: null }, select: { id: true }, take: 1 },
        },
      },
      _count: { select: { commandes: true } },
    },
  });
  if (!client) notFound();

  const [totaux, solde, versements, ouvertes, bons, traces, credit] = await Promise.all([
    db.commande.aggregate({
      where: { clientId: id },
      _sum: { prixChip7: true, verse: true, resteAPayer: true },
    }),
    soldeClient(id),
    listeVersements(id, true),
    commandesOuvertes(id),
    listerBons(id),
    chargerTraces(id),
    positionCredit(id),
  ]);

  // Decimal ne passe pas la frontière Server → Client Component
  return (
    <ClientDetailView
      client={{
        id: client.id,
        nom: client.nom,
        personnel: client.personnel,
        localisation: client.localisation,
        telephone: client.telephone,
        email: client.email,
        adresse: client.adresse,
        typeMachine: client.typeMachine,
        contour: client.contour,
        modePaiement: client.modePaiement,
        coefficientMarge: client.coefficientMarge,
        plafondCreance: client.plafondCreance == null ? null : Number(client.plafondCreance),
        delaiPaiementJours: client.delaiPaiementJours,
        nbCommandes: client._count.commandes,
        totalPrix: Math.round(Number(totaux._sum.prixChip7 ?? 0)),
        totalVerse: Math.round(Number(totaux._sum.verse ?? 0)),
        totalReste: Math.round(Number(totaux._sum.resteAPayer ?? 0)),
      }}
      dateCreation={client.dateCreation.toISOString()}
      commandes={client.commandes.map((c) => ({
        id: c.id,
        numeroCommande: c.numeroCommande,
        nomFichier: c.nomFichier,
        dateCommande: c.dateCommande.toISOString(),
        statut: c.statut,
        prix: Number(c.prixChip7),
        reste: Number(c.resteAPayer),
        factureActive: c.factures.length > 0,
      }))}
      solde={solde}
      versements={versements}
      commandesOuvertes={ouvertes.map((c) => ({ ...c, dateCommande: c.dateCommande.toISOString() }))}
      bons={bons}
      traces={trierTraces(traces)}
      credit={credit}
      onglet={searchParams.onglet}
    />
  );
}
