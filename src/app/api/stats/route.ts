import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { encours } from "@/lib/finances";
import { STATUTS_NON_CLOTURES } from "@/lib/workflow";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const [totalCommandes, commandesEnCours, caResult, enc, statsStatut, topClients] = await Promise.all([
    db.commande.count(),
    db.commande.count({ where: { statut: { in: STATUTS_NON_CLOTURES } } }),
    db.commande.aggregate({ _sum: { prixChip7: true } }),
    encours(),
    db.commande.groupBy({ by: ["statut"], _count: true }),
    db.$queryRaw`
      SELECT cl.nom, COUNT(c.id) as "nbCommandes", SUM(c.prix_chip7) as total
      FROM commandes c JOIN clients cl ON c.client_id = cl.id
      GROUP BY cl.id ORDER BY total DESC LIMIT 5
    `,
  ]);

  return NextResponse.json({
    totalCommandes,
    commandesEnCours,
    chiffreAffaires: Number(caResult._sum.prixChip7 ?? 0),
    enAttentePaiement: enc.creances,
    commandesParStatut: statsStatut,
    topClients,
  });
}
