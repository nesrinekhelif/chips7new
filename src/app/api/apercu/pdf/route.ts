import { ErreurApi, lireFichier, lireFormulaire, route } from "@/lib/api";
import { EXTENSIONS_POSTSCRIPT, extensionDe, reponsePdf } from "@/lib/apercu-serveur";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Aperçu PDF d'un fichier EPS / PS / AI choisi dans un formulaire mais pas encore déposé
 * (champ multipart `file`). Rien n'est enregistré.
 */
export const POST = route(async ({ req }) => {
  const fichier = lireFichier(await lireFormulaire(req));
  if (!EXTENSIONS_POSTSCRIPT.includes(extensionDe(fichier.name))) {
    throw new ErreurApi(400, "Conversion réservée aux fichiers EPS, PS et AI");
  }
  return reponsePdf(Buffer.from(await fichier.arrayBuffer()), fichier.name);
});
