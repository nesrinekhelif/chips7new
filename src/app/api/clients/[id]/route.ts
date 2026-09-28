import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { clientUpdateSchema, formatZodError } from "@/lib/validations/client";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const client = await db.client.findUnique({
    where: { id },
    include: {
      commandes: {
        orderBy: { dateCommande: "desc" },
        take: 50,
      },
      interactions: {
        orderBy: { dateInteraction: "desc" },
        take: 30,
      },
    },
  });

  if (!client) return NextResponse.json({ error: "Client introuvable" }, { status: 404 });

  return NextResponse.json(client);
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const existing = await db.client.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Client introuvable" }, { status: 404 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }

  const parsed = clientUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400 });
  }

  // Les préprocesseurs (mode, coefficient) remplissent des valeurs par défaut :
  // on ne garde que les champs réellement envoyés pour ne rien écraser.
  const sent = new Set(Object.keys(body));
  const data = Object.fromEntries(
    Object.entries(parsed.data).filter(([key, value]) => sent.has(key) && value !== undefined)
  );

  const updated = await db.client.update({ where: { id }, data });

  return NextResponse.json({ id: updated.id, message: "Client mis à jour" });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });
  if ((session.user as any)?.role !== "admin") {
    return NextResponse.json({ error: "Suppression réservée aux administrateurs" }, { status: 403 });
  }

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  // Verrou sur la ligne client : une commande / un devis / un versement créé en parallèle
  // (clé étrangère → FOR KEY SHARE) attend la fin de la transaction au lieu de passer entre
  // la vérification et la suppression (commandes/devis passeraient sinon à client_id NULL).
  const result = await db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM clients WHERE id = ${id} FOR UPDATE`;
    if (locked.length === 0) return { status: 404 as const };

    const client = await tx.client.findUniqueOrThrow({
      where: { id },
      select: {
        nom: true,
        _count: { select: { commandes: true, devis: true, versements: true } },
      },
    });
    const { commandes, devis, versements } = client._count;
    if (commandes + devis + versements > 0) {
      return { status: 409 as const, nom: client.nom, counts: { commandes, devis, versements } };
    }

    await tx.clientInteraction.deleteMany({ where: { clientId: id } });
    await tx.client.delete({ where: { id } });
    return { status: 200 as const };
  });

  if (result.status === 404) {
    return NextResponse.json({ error: "Client introuvable" }, { status: 404 });
  }
  if (result.status === 409) {
    const { commandes, devis, versements } = result.counts;
    const details = [
      commandes && `${commandes} commande(s)`,
      devis && `${devis} devis`,
      versements && `${versements} versement(s)`,
    ].filter(Boolean).join(", ");
    return NextResponse.json(
      {
        error: `Impossible de supprimer « ${result.nom} » : ce client a un historique (${details}). Ses données financières doivent être conservées.`,
        counts: result.counts,
      },
      { status: 409 }
    );
  }

  return NextResponse.json({ message: "Client supprimé" });
}
