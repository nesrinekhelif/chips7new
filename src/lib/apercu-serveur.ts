/**
 * Aperçu des fichiers PostScript (EPS, PS, AI ancien format) : conversion en PDF par Ghostscript.
 *
 * PDF, AI « compatible PDF », DXF et vignettes DWG sont rendus dans le navigateur
 * (voir src/lib/apercu-dessin.ts) ; seul le PostScript a besoin du serveur.
 * Ghostscript est installé dans l'image Docker (Dockerfile) et dans le conteneur de dev (docker-compose.yml).
 */
import { execFile } from "child_process";
import { NextResponse } from "next/server";
import { mkdtemp, readFile, rm, writeFile, stat } from "fs/promises";
import { tmpdir } from "os";
import path from "path";

export const EXTENSIONS_POSTSCRIPT = ["eps", "ps", "ai", "epsf", "epsi"];
const DELAI_CONVERSION_MS = 60_000;

export class ApercuIndisponible extends Error {}

function lancer(commande: string, args: string[], cwd: string): Promise<void> {
  return new Promise((ok, ko) => {
    execFile(commande, args, { cwd, timeout: DELAI_CONVERSION_MS, windowsHide: true }, (erreur) =>
      erreur ? ko(erreur) : ok()
    );
  });
}

export function extensionDe(nom: string): string {
  const m = /\.([^.]+)$/.exec(nom || "");
  return m ? m[1].toLowerCase() : "";
}

/** Convertit un EPS/PS/AI en PDF, recadré sur la BoundingBox. */
export async function postscriptVersPdf(contenu: Buffer): Promise<Buffer> {
  if (contenu.subarray(0, 5).toString("latin1") === "%PDF-") return contenu; // AI compatible PDF

  const dossier = await mkdtemp(path.join(tmpdir(), "chip7-apercu-"));
  try {
    const entree = path.join(dossier, "entree.eps");
    const sortie = path.join(dossier, "sortie.pdf");
    await writeFile(entree, contenu);
    const args = [
      "-q",
      "-dSAFER",
      "-dBATCH",
      "-dNOPAUSE",
      "-dEPSCrop",
      "-sDEVICE=pdfwrite",
      `-sOutputFile=${sortie}`,
      entree,
    ];
    let lance = false;
    for (const gs of process.platform === "win32" ? ["gswin64c", "gswin32c", "gs"] : ["gs"]) {
      try {
        await lancer(gs, args, dossier);
        lance = true;
        break;
      } catch (e) {
        const err = e as NodeJS.ErrnoException & { killed?: boolean };
        if (err.code === "ENOENT") continue; // essayer l'exécutable suivant
        if (err.killed) throw new ApercuIndisponible("Conversion trop longue : téléchargez le fichier.");
        throw new ApercuIndisponible(
          "Ce fichier n'a pas pu être converti pour l'aperçu (PostScript non reconnu ou endommagé)."
        );
      }
    }
    if (!lance) {
      throw new ApercuIndisponible(
        "Ghostscript n'est pas installé sur le serveur : aperçu EPS impossible (téléchargez le fichier)."
      );
    }
    const infos = await stat(sortie).catch(() => null);
    if (!infos || infos.size === 0) {
      throw new ApercuIndisponible("Ce fichier n'a pas pu être converti pour l'aperçu.");
    }
    return await readFile(sortie);
  } finally {
    await rm(dossier, { recursive: true, force: true });
  }
}

/** Réponse PDF d'aperçu ; conversion impossible → 422 avec un message pour l'utilisateur. */
export async function reponsePdf(contenu: Buffer, nom: string): Promise<Response> {
  let pdf: Buffer;
  try {
    pdf = await postscriptVersPdf(contenu);
  } catch (e) {
    if (e instanceof ApercuIndisponible) return NextResponse.json({ error: e.message }, { status: 422 });
    throw e;
  }
  const nomPdf = nom.replace(/\.[^.]+$/, "") + ".pdf";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.length),
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(nomPdf)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
    },
  });
}
