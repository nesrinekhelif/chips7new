import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ClientsView, type ClientRow } from "@/components/clients/clients-view";

export const dynamic = "force-dynamic";

type RawClientRow = {
  id: number;
  nom: string;
  personnel: string | null;
  localisation: string | null;
  telephone: string | null;
  email: string | null;
  adresse: string | null;
  typeMachine: string | null;
  contour: string | null;
  modePaiement: string;
  coefficientMarge: number;
  plafondCreance: unknown;
  delaiPaiementJours: number | null;
  nbCommandes: bigint | number;
  totalPrix: unknown;
  totalVerse: unknown;
  totalReste: unknown;
};

export default async function ClientsPage() {
  const [raw, session] = await Promise.all([
    db.$queryRaw<RawClientRow[]>`
      SELECT cl.id,
             cl.nom,
             cl.personnel,
             cl.localisation,
             cl.telephone,
             cl.email,
             cl.adresse,
             cl.type_machine AS "typeMachine",
             cl.contour,
             cl.mode_paiement AS "modePaiement",
             cl.coefficient_marge AS "coefficientMarge",
             cl.plafond_creance AS "plafondCreance",
             cl.delai_paiement_jours AS "delaiPaiementJours",
             COUNT(c.id) AS "nbCommandes",
             COALESCE(ROUND(SUM(c.prix_chip7)), 0) AS "totalPrix",
             COALESCE(ROUND(SUM(c.verse)), 0) AS "totalVerse",
             COALESCE(ROUND(SUM(c.reste_a_payer)), 0) AS "totalReste"
      FROM clients cl
      LEFT JOIN commandes c ON c.client_id = cl.id
      GROUP BY cl.id
      ORDER BY "totalPrix" DESC, cl.nom ASC
    `,
    getSession(),
  ]);

  // BigInt / Decimal ne passent pas la frontière Server → Client Component
  const clients: ClientRow[] = raw.map((c) => ({
    id: c.id,
    nom: c.nom,
    personnel: c.personnel,
    localisation: c.localisation,
    telephone: c.telephone,
    email: c.email,
    adresse: c.adresse,
    typeMachine: c.typeMachine,
    contour: c.contour,
    modePaiement: c.modePaiement,
    coefficientMarge: Number(c.coefficientMarge),
    plafondCreance: c.plafondCreance == null ? null : Number(c.plafondCreance),
    delaiPaiementJours: c.delaiPaiementJours,
    nbCommandes: Number(c.nbCommandes),
    totalPrix: Number(c.totalPrix),
    totalVerse: Number(c.totalVerse),
    totalReste: Number(c.totalReste),
  }));

  const isAdmin = session?.user?.role === "admin";

  return <ClientsView clients={clients} isAdmin={isAdmin} />;
}
