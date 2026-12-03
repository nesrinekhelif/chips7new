import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";

// Ordre des cartes d'une colonne du pipeline : ids dans l'ordre affiché (haut → bas)
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const data = await req.json().catch(() => ({}));
  const ids = Array.isArray(data.ids) ? data.ids.map(Number) : [];
  if (ids.length === 0 || ids.some((id: number) => !Number.isInteger(id) || id <= 0)) {
    return NextResponse.json({ error: "Liste d'identifiants invalide" }, { status: 400 });
  }

  await db.$transaction(
    ids.map((id: number, i: number) => db.commande.update({ where: { id }, data: { ordreKanban: i } }))
  );
  return NextResponse.json({ ok: true });
}
