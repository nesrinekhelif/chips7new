import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lireCorps, route } from "@/lib/api";
import bcrypt from "bcryptjs";
import { utilisateurUpdateSchema } from "@/lib/validations/utilisateur";

export const PUT = route<{ id: string }>(
  async ({ req, id }) => {
    // Champs absents : inchangés ; mot de passe vide : conservé (lib/validations/utilisateur)
    const { password, ...champs } = await lireCorps(req, utilisateurUpdateSchema);
    const passwordHash = password ? await bcrypt.hash(password, 10) : undefined;

    await db.utilisateur.update({ where: { id }, data: { ...champs, passwordHash } });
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
