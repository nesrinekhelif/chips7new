import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { z } from "zod";
import { lireCorps, lireId, route } from "@/lib/api";
import { TYPES_FICHIER } from "@/lib/fichiers";
import { getDownloadUrl, deleteFile } from "@/lib/storage";
import { ROLES, type Role } from "@/lib/workflow";

// L'identifiant lu est celui du fichier (params.id, la commande, n'est contrôlé qu'au reclassement).
type Params = { id: string; fichierId: string };

// Lecture : tout utilisateur connecté. Reclassement : au moins un rôle métier ; suppression : gérant,
// technique, administration (un administrateur passe toujours).
const ROLES_SUPPRESSION: Role[] = ["gerant", "technique", "administration"];

export const GET = route<Params>(
  async ({ id: fichierId }) => {
    const fichier = await db.commandeFichier.findUnique({ where: { id: fichierId } });
    if (!fichier) return NextResponse.json({ error: "Fichier introuvable" }, { status: 404 });

    const url = await getDownloadUrl(fichier.cleStockage, fichier.nomOriginal);
    return NextResponse.json({ url, filename: fichier.nomOriginal });
  },
  { id: "fichierId" }
);

const schemaReclassement = z.object({
  type: z.enum(TYPES_FICHIER, { errorMap: () => ({ message: "Type de fichier inconnu" }) }),
});

/** Reclasser un fichier : `{ type }` (TYPES_FICHIER). */
export const PATCH = route<Params>(
  async ({ req, params, id: fichierId }) => {
    const { type } = await lireCorps(req, schemaReclassement);
    const fichier = await db.commandeFichier.findUnique({ where: { id: fichierId } });
    if (!fichier || fichier.commandeId !== lireId(params.id)) {
      return NextResponse.json({ error: "Fichier introuvable" }, { status: 404 });
    }

    const maj = await db.commandeFichier.update({ where: { id: fichierId }, data: { type } });
    return NextResponse.json({ id: maj.id, type: maj.type, message: "Fichier reclassé" });
  },
  {
    id: "fichierId",
    roles: ROLES,
    refus: "Reclassement réservé aux utilisateurs ayant un rôle de la procédure",
  }
);

export const DELETE = route<Params>(
  async ({ params, id: fichierId }) => {
    const fichier = await db.commandeFichier.findUnique({ where: { id: fichierId } });
    if (!fichier || fichier.commandeId !== lireId(params.id)) {
      return NextResponse.json({ error: "Fichier introuvable" }, { status: 404 });
    }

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
  {
    id: "fichierId",
    roles: ROLES_SUPPRESSION,
    refus: "Suppression de fichier réservée au gérant, au service technique et à l'administration",
  }
);
