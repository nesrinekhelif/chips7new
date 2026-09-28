import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { soldeClient, listeVersements, commandesOuvertes } from "@/lib/finances";

export const GET = route<{ id: string }>(async ({ id }) => {
  const [solde, versements, ouvertes] = await Promise.all([
    soldeClient(id),
    listeVersements(id, true),
    commandesOuvertes(id),
  ]);

  return NextResponse.json({ solde, versements, commandesOuvertes: ouvertes });
});
