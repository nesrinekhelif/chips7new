import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { solderCommande, detacherCommande } from "@/lib/finances";

export const POST = route<{ id: string }>(async ({ req, id, session }) => {
  const body = await req.json();
  const action = body.action as "solder" | "detacher";
  const saisiPar = session.user?.name || undefined;

  if (action === "solder") {
    const result = await solderCommande(
      id,
      saisiPar,
      body.mode || "Espèces",
      body.reference,
      body.utiliserCredit !== false
    );
    return NextResponse.json({
      message: "Commande soldée",
      creditUtilise: result.credit,
      verseAjoute: result.verse,
    });
  } else if (action === "detacher") {
    await detacherCommande(id, body.motif || "Remise en non payée", saisiPar);
    return NextResponse.json({ message: "Commande remise en non payée" });
  }

  return NextResponse.json({ error: "Action inconnue" }, { status: 400 });
});
