import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { getDownloadUrl, deleteFile } from "@/lib/storage";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string; fichierId: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const fichierId = parseInt(params.fichierId, 10);
  if (isNaN(fichierId)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const fichier = await db.commandeFichier.findUnique({ where: { id: fichierId } });
  if (!fichier) return NextResponse.json({ error: "Fichier introuvable" }, { status: 404 });

  const url = await getDownloadUrl(fichier.cleStockage, fichier.nomOriginal);
  return NextResponse.json({ url, filename: fichier.nomOriginal });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string; fichierId: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const fichierId = parseInt(params.fichierId, 10);
  if (isNaN(fichierId)) return NextResponse.json({ error: "ID invalide" }, { status: 400 });

  const fichier = await db.commandeFichier.findUnique({ where: { id: fichierId } });
  if (!fichier) return NextResponse.json({ error: "Fichier introuvable" }, { status: 404 });

  await deleteFile(fichier.cleStockage);
  await db.commandeFichier.delete({ where: { id: fichierId } });

  // Check if any files remain
  const remaining = await db.commandeFichier.count({ where: { commandeId: fichier.commandeId } });
  if (remaining === 0) {
    await db.commande.update({
      where: { id: fichier.commandeId },
      data: { fichierRecu: false },
    });
  }

  return NextResponse.json({ message: "Fichier supprimé" });
}
