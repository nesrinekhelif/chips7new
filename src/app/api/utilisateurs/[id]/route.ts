import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import bcrypt from "bcryptjs";
import { rolesValides } from "@/lib/workflow";

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const role = (session.user as any).role;
  if (role !== "admin") {
    return NextResponse.json({ error: "Réservé aux administrateurs" }, { status: 403 });
  }

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const data = await req.json();
  const updateData: Record<string, unknown> = {};

  if (data.nom !== undefined) updateData.nom = data.nom || null;
  if (data.role !== undefined) updateData.role = data.role;
  if (data.roles !== undefined) updateData.roles = rolesValides(data.roles);
  if (data.actif !== undefined) updateData.actif = Boolean(data.actif);
  if (data.password) {
    updateData.passwordHash = await bcrypt.hash(data.password, 10);
  }

  await db.utilisateur.update({ where: { id }, data: updateData });
  return NextResponse.json({ message: "Utilisateur mis à jour" });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const role = (session.user as any).role;
  if (role !== "admin") {
    return NextResponse.json({ error: "Réservé aux administrateurs" }, { status: 403 });
  }

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const currentUserId = (session.user as any).id;
  if (String(id) === String(currentUserId)) {
    return NextResponse.json({ error: "Vous ne pouvez pas vous supprimer vous-même" }, { status: 400 });
  }

  // Deactivate instead of deleting
  await db.utilisateur.update({
    where: { id },
    data: { actif: false },
  });

  return NextResponse.json({ message: "Utilisateur désactivé" });
}
