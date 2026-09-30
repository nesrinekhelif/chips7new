import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lireCorps, route } from "@/lib/api";
import bcrypt from "bcryptjs";
import { utilisateurCreationSchema } from "@/lib/validations/utilisateur";

export const GET = route(
  async () => {
    const users = await db.utilisateur.findMany({
      orderBy: { id: "asc" },
      select: {
        id: true,
        username: true,
        nom: true,
        role: true,
        roles: true,
        actif: true,
        dernierLogin: true,
        createdAt: true,
      },
    });

    return NextResponse.json(users);
  },
  { admin: true }
);

export const POST = route(
  async ({ req }) => {
    // Identifiants manquants → 400 « Nom d'utilisateur et mot de passe requis » (lib/validations/utilisateur)
    const data = await lireCorps(req, utilisateurCreationSchema);

    const existing = await db.utilisateur.findUnique({
      where: { username: data.username },
    });
    if (existing) {
      return NextResponse.json({ error: "Ce nom d'utilisateur existe déjà" }, { status: 409 });
    }

    const passwordHash = await bcrypt.hash(data.password, 10);

    const user = await db.utilisateur.create({
      data: {
        username: data.username,
        passwordHash,
        nom: data.nom,
        role: data.role,
        roles: data.roles,
        actif: data.actif,
      },
    });

    return NextResponse.json({ id: user.id, message: "Utilisateur créé" }, { status: 201 });
  },
  { admin: true }
);
