import { NextResponse } from "next/server";
import { ErreurApi, jsonErreur, lireCorps, refusAcces, route } from "@/lib/api";
import { solderCommande, detacherCommande, FinanceError } from "@/lib/finances";
import { paiementSchema } from "@/lib/validations/commande";

export const POST = route<{ id: string }>(async ({ req, id, session, droits }) => {
  // Action inconnue, mode de paiement inconnu… → 400 (lib/validations/commande)
  const body = await lireCorps(req, paiementSchema);
  const saisiPar = session.user?.name || undefined;

  // Retirer les versements d'une commande défait un encaissement : finance ou gérant seulement
  if (body.action === "detacher") {
    const refus = refusAcces(droits, { roles: ["finance", "gerant"] });
    if (refus) return jsonErreur(403, refus);
  }

  try {
    if (body.action === "solder") {
      const result = await solderCommande(id, saisiPar, body.mode, body.reference, body.utiliserCredit);
      return NextResponse.json({
        message: "Commande soldée",
        creditUtilise: result.credit,
        verseAjoute: result.verse,
      });
    }

    await detacherCommande(id, body.motif, saisiPar);
    return NextResponse.json({ message: "Commande remise en non payée" });
  } catch (e) {
    // Refus de la logique financière (commande introuvable, montant…) : message lisible au lieu d'un 500
    if (e instanceof FinanceError) throw new ErreurApi(400, e.message);
    throw e;
  }
}, { roles: ["finance", "administration", "gerant"] });
