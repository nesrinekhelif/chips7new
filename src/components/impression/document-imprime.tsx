// CHIP7 — Cadre commun des documents imprimables : en-tête entreprise (Parametres), titre,
// référence du document en haut à droite, bandeau et filigrane d'annulation, pied de page.

import { CoordonneesEntreprise, type Entreprise } from "./documents";
import { dateHeureFr } from "./format";

export const PIED_DE_PAGE = "CHIP7 SYSTEMS — Document interne — Réf. procédure CHIP7-PROC-CMD-001";

export function DocumentImprime({
  titre,
  reference,
  entreprise,
  complement,
  annulation,
  imprimePar,
  children,
}: {
  titre: string;
  /** Référence du document (OP 01545/26, FAC 00012/26…). */
  reference: string;
  entreprise: Partial<Entreprise> | null;
  /** Lignes sous la référence (date…). */
  complement?: React.ReactNode;
  /** Document annulé / remplacé : bandeau en tête et filigrane sur chaque page. */
  annulation?: { libelle: string; detail?: string | null } | null;
  imprimePar?: string | null;
  children: React.ReactNode;
}) {
  return (
    <article className="feuille-impression relative mx-auto bg-white text-[13px] leading-snug text-black">
      {annulation && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden print:fixed"
        >
          <span className="-rotate-[25deg] select-none border-[6px] border-black/15 px-6 py-2 text-7xl font-black uppercase tracking-widest text-black/15">
            {annulation.libelle}
          </span>
        </div>
      )}

      <div className="relative z-[1] space-y-4">
        <header className="flex items-start justify-between gap-6 border-b-2 border-black pb-3">
          <CoordonneesEntreprise e={entreprise} />
          <div className="shrink-0 text-right">
            <p className="text-lg font-bold uppercase tracking-wide">{titre}</p>
            <p className="font-mono text-sm font-semibold">Réf. {reference}</p>
            {complement && <div className="text-xs text-muted-foreground">{complement}</div>}
          </div>
        </header>

        {annulation && (
          <div className="break-inside-avoid border-2 border-black p-2 text-center">
            <p className="text-base font-black uppercase tracking-widest">{annulation.libelle}</p>
            {annulation.detail && <p className="text-xs">{annulation.detail}</p>}
          </div>
        )}

        {children}

        <footer className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-black/40 pt-2 text-[10px] text-muted-foreground">
          <span>{PIED_DE_PAGE}</span>
          <span>
            Imprimé le {dateHeureFr(new Date())}
            {imprimePar ? ` par ${imprimePar}` : ""}
          </span>
        </footer>
      </div>
    </article>
  );
}
