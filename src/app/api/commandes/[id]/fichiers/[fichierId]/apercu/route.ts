import { NextResponse } from "next/server";
import type { Readable } from "stream";
import { db } from "@/lib/db";
import { ErreurApi, lireId, route } from "@/lib/api";
import { getFile, isConfigured } from "@/lib/storage";
import { EXTENSIONS_POSTSCRIPT, extensionDe, reponsePdf } from "@/lib/apercu-serveur";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { id: string; fichierId: string };

async function lireTout(flux: Readable): Promise<Buffer> {
  const morceaux: Buffer[] = [];
  for await (const morceau of flux) morceaux.push(Buffer.from(morceau));
  return Buffer.concat(morceaux);
}

/**
 * Contenu d'un fichier pour le visualiseur, servi par l'application (même origine : lisible par le
 * navigateur, contrairement au lien signé MinIO). `?format=pdf` : EPS / PS / AI converti en PDF.
 * Lecture : tout utilisateur connecté (comme le téléchargement).
 */
export const GET = route<Params>(
  async ({ req, params, id: fichierId }) => {
    const fichier = await db.commandeFichier.findUnique({ where: { id: fichierId } });
    if (!fichier || fichier.commandeId !== lireId(params.id)) {
      throw new ErreurApi(404, "Fichier introuvable");
    }
    if (!isConfigured()) throw new ErreurApi(503, "Le stockage des fichiers n'est pas configuré");

    const enPdf = req.nextUrl.searchParams.get("format") === "pdf";
    if (enPdf && !EXTENSIONS_POSTSCRIPT.includes(extensionDe(fichier.nomOriginal))) {
      throw new ErreurApi(400, "Conversion réservée aux fichiers EPS, PS et AI");
    }

    let contenu: Buffer;
    try {
      contenu = await lireTout((await getFile(fichier.cleStockage)).Body);
    } catch (e) {
      console.error("Lecture impossible :", fichier.cleStockage, e);
      throw new ErreurApi(502, "Fichier indisponible dans le stockage");
    }

    if (enPdf) return reponsePdf(contenu, fichier.nomOriginal);
    return new NextResponse(new Uint8Array(contenu), {
      headers: {
        "Content-Type": fichier.contentType || "application/octet-stream",
        "Content-Length": String(contenu.length),
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(fichier.nomOriginal)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=300",
      },
    });
  },
  { id: "fichierId" }
);
