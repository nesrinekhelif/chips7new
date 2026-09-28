import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import bcrypt from "bcryptjs";
import { rolesValides } from "@/lib/workflow";

export const PUT = route<{ id: string }>(
  async ({ req, id }) => {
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
  },
  { admin: true }
);

export const DELETE = route<{ id: string }>(
  async ({ id, session }) => {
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
  },
  { admin: true }
);
