import { NextResponse } from "next/server";
import { ErreurApi, route } from "@/lib/api";
import { tableauDeBordFinancier } from "@/lib/indicateurs-serveur";

export const dynamic = "force-dynamic";

// GET /api/finances/tableau-de-bord?statut=&client=&q= — tableau de bord financier (§6.2), tout utilisateur connecté.
// statut : statut financier exact, « ouvertes » (hors clôturées) ou vide ; client : identifiant du client.
export const GET = route(async ({ req }) => {
  const p = req.nextUrl.searchParams;
  const client = p.get("client")?.trim();
  const clientId = client ? Number(client) : null;
  if (clientId !== null && !Number.isInteger(clientId)) throw new ErreurApi(400, "Client invalide");
  return NextResponse.json(await tableauDeBordFinancier({ statut: p.get("statut"), clientId, q: p.get("q") }));
});
