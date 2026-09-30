import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { chargerTraces } from "@/lib/traces-serveur";
import { clientsDesTraces, filtrerTraces, trierTraces } from "@/lib/traces";

/**
 * Base de tracés (11b) : commandes ayant un tracé archivé (TRACE_CLIENT, TRACE_CONVERTI, FICHIER_MACHINE),
 * filtrées par `client` (identifiant) et `q`, triées par client puis date décroissante.
 * `clients` : tous les clients ayant un tracé (liste du filtre, indépendante du filtre en cours).
 */
export const GET = route(async ({ req }) => {
  const params = req.nextUrl.searchParams;
  const client = Number(params.get("client"));
  const toutes = await chargerTraces();
  const lignes = trierTraces(
    filtrerTraces(toutes, { client: Number.isInteger(client) && client > 0 ? client : null, q: params.get("q") })
  );
  return NextResponse.json({ lignes, clients: clientsDesTraces(toutes), total: toutes.length });
});
