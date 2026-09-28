import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { getDownloadUrl, deleteFile } from "@/lib/storage";

// L'identifiant lu est celui du fichier (params.id, la commande, n'est pas contrôlé ici).
type Params = { id: string; fichierId: string };

export const GET = route<Params>(
  async ({ id: fichierId }) => {
    const fichier = await db.commandeFichier.findUnique({ where: { id: fichierId } });
    if (!fichier) return NextResponse.json({ error: "Fichier introuvable" }, { status: 404 });

    const url = await getDownloadUrl(fichier.cleStockage, fichier.nomOriginal);
    return NextResponse.json({ url, filename: fichier.nomOriginal });
  },
  { id: "fichierId" }
);

export const DELETE = route<Params>(
  async ({ id: fichierId }) => {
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
  },
  { id: "fichierId" }
);
