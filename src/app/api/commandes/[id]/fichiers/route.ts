import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { uploadFile, isConfigured } from "@/lib/storage";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const fichiers = await db.commandeFichier.findMany({
    where: { commandeId: id },
    orderBy: { createdAt: "desc" },
  });

  // Clés en snake_case : c'est ce que lit la page /commandes/[id]
  return NextResponse.json(
    fichiers.map((f) => ({
      id: f.id,
      nom_original: f.nomOriginal,
      cle_stockage: f.cleStockage,
      taille: Number(f.taille),
      content_type: f.contentType,
      depose_par: f.deposePar,
      created_at: f.createdAt,
    }))
  );
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const id = parseInt(params.id, 10);
  if (isNaN(id)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const existing = await db.commande.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Commande introuvable" }, { status: 404 });

  if (!isConfigured()) {
    return NextResponse.json(
      { error: "Le stockage MinIO n'est pas configuré (MINIO_BUCKET manquant)" },
      { status: 503 }
    );
  }

  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  if (!file) {
    return NextResponse.json({ error: "Aucun fichier fourni" }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const ext = file.name.split(".").pop() || "dat";
  const key = `commandes/${id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  await uploadFile(buffer, key, file.type || "application/octet-stream", file.size);

  const fichier = await db.commandeFichier.create({
    data: {
      commandeId: id,
      nomOriginal: file.name,
      cleStockage: key,
      taille: BigInt(file.size),
      contentType: file.type || "application/octet-stream",
      deposePar: session.user?.name || undefined,
    },
  });

  // Mark fichierRecu = true if this is the first file
  await db.commande.update({
    where: { id },
    data: { fichierRecu: true },
  });

  return NextResponse.json(
    { id: fichier.id, nomOriginal: fichier.nomOriginal, message: "Fichier uploadé" },
    { status: 201 }
  );
}
