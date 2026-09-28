import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import bcrypt from "bcryptjs";
import { rolesValides } from "@/lib/workflow";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const role = (session.user as any).role;
  if (role !== "admin") {
    return NextResponse.json({ error: "Réservé aux administrateurs" }, { status: 403 });
  }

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
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const role = (session.user as any).role;
  if (role !== "admin") {
    return NextResponse.json({ error: "Réservé aux administrateurs" }, { status: 403 });
  }

  const data = await req.json();

  if (!data.username || !data.password) {
    return NextResponse.json({ error: "Nom d'utilisateur et mot de passe requis" }, { status: 400 });
  }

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
      nom: data.nom || null,
      role: data.role || "user",
      roles: rolesValides(data.roles),
      actif: data.actif !== false,
    },
  });

  return NextResponse.json({ id: user.id, message: "Utilisateur créé" }, { status: 201 });
}
