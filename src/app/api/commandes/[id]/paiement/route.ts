import { NextResponse } from "next/server";
import { jsonErreur, refusAcces, route } from "@/lib/api";
import { solderCommande, detacherCommande } from "@/lib/finances";

export const POST = route<{ id: string }>(async ({ req, id, session, droits }) => {
  const body = await req.json();
  const action = body.action as "solder" | "detacher";
  const saisiPar = session.user?.name || undefined;

  // Retirer les versements d'une commande défait un encaissement : finance ou gérant seulement
  if (action === "detacher") {
    const refus = refusAcces(droits, { roles: ["finance", "gerant"] });
    if (refus) return jsonErreur(403, refus);
  }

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
}, { roles: ["finance", "administration", "gerant"] });
