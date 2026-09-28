import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { db } from "@/lib/db";
import { authOptions, droits } from "@/lib/auth";
import { chargerDossier } from "@/lib/dossier";
import { recalculerCommandes } from "@/lib/finances";
import {
  actionsDisponibles,
  etapeCourante,
  getAction,
  peutAgir,
  statutCible,
  verifier,
  type Saisie,
} from "@/lib/workflow";

// Actions de la procédure (lib/workflow) : seul chemin pour faire avancer une commande.

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const charge = await chargerDossier(id);
  if (!charge) return NextResponse.json({ error: "Commande introuvable" }, { status: 404 });
  const { dossier } = charge;
  const { roles, estAdmin } = droits(session);

  return NextResponse.json({
    statut: dossier.statut,
    etape: etapeCourante(dossier),
    actions: actionsDisponibles(dossier).map((a) => ({
      id: a.id,
      label: a.label,
      description: a.description,
      etape: a.etape,
      vers: a.vers ?? null,
      variante: a.variante ?? "default",
      roles: a.roles,
      champs: a.champs ?? [],
      conditions: a.conditions?.(dossier) ?? [],
      autorise: peutAgir(a, roles, estAdmin),
    })),
  });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const body = await req.json().catch(() => ({}));
  const action = getAction(String(body.action ?? ""));
  if (!action) return NextResponse.json({ error: "Action inconnue" }, { status: 400 });
  const saisie: Saisie = body.saisie && typeof body.saisie === "object" ? body.saisie : {};

  const charge = await chargerDossier(id);
  if (!charge) return NextResponse.json({ error: "Commande introuvable" }, { status: 404 });
  const { commande, dossier } = charge;

  const { roles, estAdmin, nom } = droits(session);
  if (!peutAgir(action, roles, estAdmin)) {
    return NextResponse.json(
      { error: `Action « ${action.label} » réservée à : ${action.roles.join(", ")}` },
      { status: 403 }
    );
  }

  const controle = verifier(action, dossier, saisie);
  if (!controle.ok) {
    return NextResponse.json({ error: controle.erreurs.join(" · "), erreurs: controle.erreurs }, { status: 400 });
  }

  // La référence attribuée par le service technique doit être unique
  if (action.id === "definir_reference") {
    const reference = String(saisie.reference).trim();
    const doublon = await db.commande.findFirst({
      where: { codeFichier: { equals: reference, mode: "insensitive" }, id: { not: id } },
      select: { numeroCommande: true },
    });
    if (doublon) {
      return NextResponse.json(
        { error: `Référence déjà utilisée par la commande ${doublon.numeroCommande}` },
        { status: 409 }
      );
    }
  }

  const ctx = { maintenant: new Date(), par: nom };
  const effets = action.effets?.(dossier, saisie, ctx) ?? {};
  const nouveauStatut = statutCible(action, saisie) ?? commande.statut;

  await db.$transaction([
    db.commande.update({ where: { id }, data: { ...effets, statut: nouveauStatut } }),
    db.historiqueStatut.create({
      data: {
        commandeId: id,
        ancienStatut: commande.statut,
        nouveauStatut,
        action: action.id,
        par: nom,
        commentaire: action.commentaire?.(dossier, saisie) ?? action.label,
      },
    }),
  ]);

  // Le montant a pu changer (validation du devis) : recalculer versé / reste à payer
  if ("prixChip7" in effets) await recalculerCommandes([id]);

  return NextResponse.json({ message: action.label, ancienStatut: commande.statut, nouveauStatut });
}
