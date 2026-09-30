import { NextResponse } from "next/server";
import { z } from "zod";
import { ErreurApi, route } from "@/lib/api";
import { recommander } from "@/lib/traces-serveur";
import { ROLES_RECOMMANDE } from "@/lib/traces";

// Corps facultatif : `{ canalReception? }` (canal de la nouvelle demande)
const schema = z
  .object({ canalReception: z.string().trim().max(50, "Canal de réception trop long").nullish() })
  .strict();

/** Corps JSON facultatif : vide → `{}` ; illisible → 400. */
async function lireCorpsFacultatif(req: Request): Promise<unknown> {
  const texte = await req.text();
  if (!texte.trim()) return {};
  try {
    return JSON.parse(texte);
  } catch {
    throw new ErreurApi(400, "Corps de requête JSON invalide");
  }
}

/** Recommande rapide (11b) : nouvelle commande « Reçue » reprenant le tracé archivé de la commande. */
export const POST = route<{ id: string }>(
  async ({ req, id, session }) => {
    const { canalReception } = schema.parse(await lireCorpsFacultatif(req));
    const cree = await recommander(id, { canalReception, par: session.user?.name || null });
    return NextResponse.json(
      { ...cree, message: `Recommande créée : ${cree.numeroCommande}` },
      { status: 201 }
    );
  },
  { roles: ROLES_RECOMMANDE, refus: "Recommande réservée à l'administration et au gérant" }
);
