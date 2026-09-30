// Contrôles des fichiers reçus par formulaire : import Excel (/api/import), dépôt sur une commande.
// Pur (aucun accès base ni stockage). Chaque contrôle renvoie le message du refus, ou null si tout va bien.

export const TAILLE_MAX_IMPORT = 20 * 1024 * 1024; // 20 Mo : un classeur « Situation » pèse quelques centaines de ko

export const FICHIER_VIDE = "Le fichier est vide";

type Fichier = { name: string; size: number };

/** Dépôt sur une commande : un fichier vide ne prouve rien (tracé, preuve, BL signé). */
export function refusFichierDepose(fichier: Fichier): string | null {
  return fichier.size > 0 ? null : FICHIER_VIDE;
}

/** Import : extension .xlsx, fichier non vide, taille raisonnable. */
export function refusFichierImport(fichier: Fichier): string | null {
  if (!fichier.name.toLowerCase().endsWith(".xlsx")) return "Format non supporté : seul .xlsx est accepté";
  if (fichier.size <= 0) return FICHIER_VIDE;
  if (fichier.size > TAILLE_MAX_IMPORT) {
    return `Fichier trop volumineux : ${TAILLE_MAX_IMPORT / (1024 * 1024)} Mo maximum`;
  }
  return null;
}

const SIGNATURES_CLASSEUR = [
  [0x50, 0x4b, 0x03, 0x04], // ZIP : classeur .xlsx
  [0xd0, 0xcf, 0x11, 0xe0], // OLE : ancien classeur .xls renommé (lu par la bibliothèque xlsx)
];

/** Le contenu commence par la signature d'un classeur Excel (et non d'un texte, d'un PDF, d'une image…). */
export function estClasseurExcel(octets: Uint8Array): boolean {
  return SIGNATURES_CLASSEUR.some((signature) => signature.every((octet, i) => octets[i] === octet));
}
