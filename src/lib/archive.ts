// CHIP7 — Dossier d'archive d'une commande (procédure CHIP7-PROC-CMD-001, 11a) : les 8 pièces.
// Pur (aucun accès base) : la route GET /api/commandes/[id]/archive fournit la source.
// Une pièce n'est requise que si l'étape qui la produit est dépassée ; commandes importées :
// seules les pièces présentes comptent.

import type { TypeFichier } from "./fichiers";

type DateLike = Date | string | null | undefined;

export interface FichierArchive {
  id: number;
  type: string;
  nom: string;
}

export interface SourceArchive {
  commandeId: number;
  /** Étape courante (lib/workflow `etapeCourante`) : 1 à 11, 12 clôturée, 0 annulée. */
  etape: number;
  origine: string;
  modeReception: string | null;
  preuveConfirmation: string | null;
  preuveLivraison: string | null;
  dateFinProduction: DateLike;
  controleQualiteLe: DateLike;
  controleQualitePar: string | null;
  /** Fichiers de la commande, les plus récents d'abord. */
  fichiers: FichierArchive[];
  /** Dernière version de devis « Accepté ». */
  devisAccepte: { id: number; numero: string; validePar: string | null } | null;
  /** Ordre de production actif (non annulé). */
  opActif: { id: number; numero: string } | null;
}

export interface PieceArchive {
  cle: string;
  label: string;
  requise: boolean;
  presente: boolean;
  detail?: string;
  /** Document imprimable (/app/imprimer/…). */
  lien?: string;
  /** Fichier déposé justifiant la pièce (téléchargement via /api/commandes/[id]/fichiers/[fichierId]). */
  fichierId?: number;
}

/** Étape à partir de laquelle chaque pièce est exigée (l'étape qui la produit est dépassée). */
export const ETAPE_EXIGEE = {
  reception: 1,
  trace: 6, // tracé validé avant le lancement de la production
  devis: 5, // devis accepté à la confirmation client
  confirmation: 5,
  op: 6, // émis au lancement de la production
  fin_production: 7,
  bl_signe: 11, // remis signé à la livraison
  preuve_livraison: 11,
} as const;

const fait = (v: DateLike) => v !== null && v !== undefined && v !== "";
const texte = (v: string | null | undefined) => (v ?? "").trim();

function dateFr(v: DateLike): string {
  if (!fait(v)) return "";
  const d = v instanceof Date ? v : new Date(v as string);
  if (isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Fichiers de ces types (plus récent d'abord). */
function fichiersDe(src: SourceArchive, ...types: TypeFichier[]): FichierArchive[] {
  return src.fichiers.filter((f) => (types as string[]).includes(f.type));
}

/** Détail d'une pièce justifiée par des fichiers : nom du plus récent (+ nombre). */
function detailFichiers(liste: FichierArchive[]): string | undefined {
  if (liste.length === 0) return undefined;
  return liste.length > 1 ? `${liste[0].nom} (+ ${liste.length - 1} autre${liste.length > 2 ? "s" : ""})` : liste[0].nom;
}

/** Les 8 pièces du dossier d'archive, dans l'ordre de la procédure. */
export function piecesArchive(src: SourceArchive): PieceArchive[] {
  const atteinte = (cle: keyof typeof ETAPE_EXIGEE) => src.etape >= ETAPE_EXIGEE[cle];
  const livraison = src.modeReception === "LIVRAISON";

  const traces = fichiersDe(src, "TRACE_CLIENT", "TRACE_CONVERTI");
  const preuvesConf = fichiersDe(src, "PREUVE_CONFIRMATION");
  const blSignes = fichiersDe(src, "BL_SIGNE");
  const preuvesLiv = fichiersDe(src, "PREUVE_LIVRAISON");
  const finProd = fait(src.dateFinProduction) && fait(src.controleQualiteLe);

  const pieces: (Omit<PieceArchive, "requise"> & { exigee: boolean })[] = [
    {
      cle: "reception",
      label: "Fiche de réception",
      exigee: true,
      presente: true,
      detail: "Générée depuis la commande",
      lien: `/app/imprimer/reception/${src.commandeId}`,
    },
    {
      cle: "trace",
      label: "Tracé technique",
      exigee: atteinte("trace"),
      presente: traces.length > 0,
      detail: detailFichiers(traces),
      fichierId: traces[0]?.id,
    },
    {
      cle: "devis",
      label: "Devis validé par le gérant",
      exigee: atteinte("devis"),
      presente: !!src.devisAccepte,
      detail: src.devisAccepte
        ? [src.devisAccepte.numero, src.devisAccepte.validePar ? `validé par ${src.devisAccepte.validePar}` : ""]
            .filter(Boolean)
            .join(" — ")
        : undefined,
      lien: src.devisAccepte ? `/app/imprimer/devis/${src.devisAccepte.id}` : undefined,
    },
    {
      cle: "confirmation",
      label: "Preuve de confirmation client",
      exigee: atteinte("confirmation"),
      presente: !!texte(src.preuveConfirmation) || preuvesConf.length > 0,
      detail: detailFichiers(preuvesConf) ?? (texte(src.preuveConfirmation) || undefined),
      fichierId: preuvesConf[0]?.id,
    },
    {
      cle: "op",
      label: "Ordre de production",
      exigee: atteinte("op"),
      presente: !!src.opActif,
      detail: src.opActif?.numero,
      lien: src.opActif ? `/app/imprimer/document/${src.opActif.id}` : undefined,
    },
    {
      cle: "fin_production",
      label: "Fiche de fin de production",
      exigee: atteinte("fin_production"),
      presente: finProd,
      detail: finProd
        ? [`Contrôle qualité le ${dateFr(src.controleQualiteLe)}`, src.controleQualitePar ? `par ${src.controleQualitePar}` : ""]
            .filter(Boolean)
            .join(" ")
        : undefined,
      lien: finProd ? `/app/imprimer/fin-production/${src.commandeId}` : undefined,
    },
    {
      cle: "bl_signe",
      label: "Bon de livraison signé",
      exigee: atteinte("bl_signe"),
      presente: blSignes.length > 0,
      detail: detailFichiers(blSignes),
      fichierId: blSignes[0]?.id,
    },
    {
      cle: "preuve_livraison",
      label: "Preuve de livraison",
      // Seulement quand la forme est livrée par un livreur
      exigee: livraison && atteinte("preuve_livraison"),
      presente: preuvesLiv.length > 0 || !!texte(src.preuveLivraison),
      detail:
        detailFichiers(preuvesLiv) ??
        (texte(src.preuveLivraison) || (src.modeReception === "RETRAIT" ? "Retrait client : non applicable" : undefined)),
      fichierId: preuvesLiv[0]?.id,
    },
  ];

  // Commande importée : seules les pièces présentes comptent
  const importee = src.origine === "IMPORT";
  return pieces.map(({ exigee, ...p }) => {
    const piece: PieceArchive = { ...p, requise: importee ? p.presente : exigee };
    // Pas de clés « undefined » dans la réponse JSON / les comparaisons
    for (const k of ["detail", "lien", "fichierId"] as const) if (piece[k] === undefined) delete piece[k];
    return piece;
  });
}

/** Bilan : pièces requises et, parmi elles, pièces présentes. */
export function bilanArchive(pieces: PieceArchive[]): { completes: number; requises: number } {
  const requises = pieces.filter((p) => p.requise);
  return { completes: requises.filter((p) => p.presente).length, requises: requises.length };
}
