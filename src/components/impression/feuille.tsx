// CHIP7 — Éléments de mise en page des documents (modèles §5 de la procédure) :
// blocs titrés, lignes libellé / valeur, cases à cocher, champs à compléter, cases de signature.
// Sans état : partagés par les vues à l'écran (panneau Documents) et les pages d'impression.

import { cn, formatDA } from "@/lib/utils";

/** Bloc titré (Références, Client, Détail…) : grille de lignes sur deux colonnes. */
export function Section({
  titre,
  children,
  colonnes = 2,
}: {
  titre: string;
  children: React.ReactNode;
  /** 1 : une ligne par champ. */
  colonnes?: 1 | 2;
}) {
  return (
    <section className="break-inside-avoid">
      <TitreSection>{titre}</TitreSection>
      <dl
        className={cn(
          "grid grid-cols-1 gap-x-6 gap-y-2 px-1 text-sm",
          colonnes === 2 && "sm:grid-cols-2 print:grid-cols-2"
        )}
      >
        {children}
      </dl>
    </section>
  );
}

/** Titre de bloc : fond gris à l'écran, filet noir à l'impression (fonds non imprimés par défaut). */
export function TitreSection({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-2 rounded bg-muted px-2 py-1 text-xs font-semibold uppercase tracking-wide print:rounded-none print:border-b print:border-black print:bg-transparent print:px-0">
      {children}
    </h3>
  );
}

export function Ligne({
  label,
  valeur,
  large,
  mono,
}: {
  label: string;
  valeur: React.ReactNode;
  large?: boolean;
  mono?: boolean;
}) {
  return (
    <div className={cn(large && "sm:col-span-2 print:col-span-2")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("whitespace-pre-line break-words", mono && "font-mono")}>{valeur}</dd>
    </div>
  );
}

/** Champ laissé vide : complété à la main sur le document papier. */
export function CaseVide({ label, indication, large }: { label: string; indication?: string; large?: boolean }) {
  return (
    <div className={cn(large && "sm:col-span-2 print:col-span-2")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 flex items-end gap-2 text-xs text-muted-foreground">
        {indication && <span className="shrink-0">{indication}</span>}
        <span className="mb-1 flex-1 border-b border-dashed border-muted-foreground/50 print:border-black/60" />
      </dd>
    </div>
  );
}

/** Case à cocher dessinée (croix), lisible en noir et blanc. */
export function Coche({ cochee }: { cochee: boolean }) {
  return (
    <span
      aria-hidden
      className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center border border-current text-[10px] font-bold leading-none"
    >
      {cochee ? "X" : ""}
    </span>
  );
}

/** Options du modèle (« Cas A | Cas B », « Nouveau | Existant ») : l'option retenue est cochée. */
export function Choix({
  label,
  options,
  valeur,
  large,
}: {
  label: string;
  options: { value: string; label: string }[];
  valeur: string | null | undefined;
  large?: boolean;
}) {
  return (
    <div className={cn(large && "sm:col-span-2 print:col-span-2")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1">
        {options.map((o) => (
          <span
            key={o.value}
            className={cn("inline-flex items-center gap-1.5", valeur === o.value ? "font-semibold" : "text-muted-foreground")}
          >
            <Coche cochee={valeur === o.value} />
            {o.label}
          </span>
        ))}
      </dd>
    </div>
  );
}

export function Signatures({
  titre = "Signatures",
  cases,
}: {
  titre?: string;
  cases: { label: string; nom: string | null; detail?: string | null; indication?: string }[];
}) {
  return (
    <section className="break-inside-avoid">
      <TitreSection>{titre}</TitreSection>
      <div
        className={cn(
          "grid grid-cols-1 gap-3",
          cases.length === 3 ? "sm:grid-cols-3 print:grid-cols-3" : "sm:grid-cols-2 print:grid-cols-2"
        )}
      >
        {cases.map((c) => (
          <div
            key={c.label}
            className="flex min-h-[88px] flex-col rounded border border-dashed p-2 print:min-h-[30mm] print:border-black/60"
          >
            <p className="text-xs font-medium">{c.label}</p>
            {c.nom && <p className="text-sm">{c.nom}</p>}
            {c.detail && <p className="text-xs text-muted-foreground">{c.detail}</p>}
            {c.indication && <p className="mt-auto text-xs text-muted-foreground">{c.indication}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}

/** Ligne de totaux (HT, TVA, TTC). */
export function Total({ label, valeur, fort }: { label: string; valeur: string; fort?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3",
        fort && "border-t-2 border-foreground/80 pt-1.5 text-base font-bold print:border-black"
      )}
    >
      <dt className={fort ? "" : "text-muted-foreground"}>{label}</dt>
      <dd className="font-mono">{valeur}</dd>
    </div>
  );
}

/** Tableau de lignes chiffrées (devis, facture) : désignation, quantité, PU, montant. */
export function TableauLignes({
  lignes,
  attenuee,
}: {
  lignes: { designation: string; quantite: number; prixUnitaire: number; totalLigne: number }[];
  /** Lignes affichées en retrait (ex. ajustement d'arrondi). */
  attenuee?: (designation: string) => boolean;
}) {
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full min-w-[480px] text-sm print:min-w-0">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground print:border-black">
            <th className="py-1.5 pr-2 font-medium">Désignation</th>
            <th className="px-2 py-1.5 text-right font-medium">Quantité</th>
            <th className="px-2 py-1.5 text-right font-medium">Prix unitaire HT</th>
            <th className="py-1.5 pl-2 text-right font-medium">Montant HT</th>
          </tr>
        </thead>
        <tbody>
          {lignes.length === 0 ? (
            <tr>
              <td colSpan={4} className="py-3 text-center text-muted-foreground">
                Aucune ligne
              </td>
            </tr>
          ) : (
            lignes.map((l, i) => (
              <tr
                key={i}
                className={cn(
                  "break-inside-avoid border-b last:border-0 print:border-black/30",
                  attenuee?.(l.designation) && "text-muted-foreground"
                )}
              >
                <td className="py-1.5 pr-2">{l.designation}</td>
                <td className="px-2 py-1.5 text-right font-mono text-xs">{l.quantite}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono text-xs">{formatDA(l.prixUnitaire)}</td>
                <td className="whitespace-nowrap py-1.5 pl-2 text-right font-mono text-xs">{formatDA(l.totalLigne)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
