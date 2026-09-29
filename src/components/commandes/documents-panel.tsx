"use client";

import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Eye, FileCheck2, Receipt, Truck, Wrench } from "lucide-react";
import { cn, formatDA, formatDate } from "@/lib/utils";
import {
  TYPE_DOCUMENT_LABELS, type DocumentDTO, type DonneesBL, type DonneesOP, type TypeDocumentAffiche,
} from "@/lib/documents";
import { LIBELLE_ARRONDI, type DonneesFacture } from "@/lib/factures";
import { formatDateHeure } from "./devis-panel";

// GET /api/commandes/[id]/documents → { documents, tentatives } : chargé par la fiche commande.

export const MODE_RECEPTION_LABELS: Record<string, string> = {
  RETRAIT: "Retrait client",
  LIVRAISON: "Livraison par livreur",
};

/** Types affichés, dans l'ordre de la procédure (FAC : factures, lot 5). */
const GROUPES: { type: TypeDocumentAffiche; titre: string; icone: React.ReactNode }[] = [
  { type: "OP", titre: "Ordres de production", icone: <Wrench className="h-4 w-4" /> },
  { type: "BL", titre: "Bons de livraison", icone: <Truck className="h-4 w-4" /> },
  { type: "FAC", titre: "Factures", icone: <Receipt className="h-4 w-4" /> },
];

/** Une facture est féminine, un OP / BL masculin. */
const estFacture = (doc: DocumentDTO) => doc.type === "FAC";
const libelleAnnule = (doc: DocumentDTO) => (estFacture(doc) ? "Annulée" : "Annulé");

/** Documents figés de la commande : ordres de production, bons de livraison et factures (lecture seule). */
export function DocumentsPanel({
  documents,
  erreur,
}: {
  /** null tant que le chargement n'est pas terminé. */
  documents: DocumentDTO[] | null;
  erreur?: string | null;
}) {
  const [ouvert, setOuvert] = useState<DocumentDTO | null>(null);

  return (
    <Card className="cmyk-border-top">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileCheck2 className="h-5 w-5" />
          Documents
        </CardTitle>
        <CardDescription>
          Ordre de production émis au lancement de la production, bon de livraison à l&apos;étape 8, facture à
          l&apos;étape 11 (commandes avec facture). Un document réémis remplace le précédent, qui reste consultable.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {erreur ? (
          <p className="text-sm text-destructive">{erreur}</p>
        ) : documents === null ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Chargement…</p>
        ) : documents.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Aucun document émis pour cette commande.</p>
        ) : (
          GROUPES.map(({ type, titre, icone }) => {
            const liste = documents.filter((d) => d.type === type);
            if (liste.length === 0) return null;
            return (
              <div key={type}>
                <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  {icone}
                  {titre}
                </p>
                <div className="space-y-2">
                  {liste.map((d) => (
                    <LigneDocument key={`${d.type}-${d.id}`} doc={d} onVoir={() => setOuvert(d)} />
                  ))}
                </div>
              </div>
            );
          })
        )}
      </CardContent>

      <VueDocument doc={ouvert} onClose={() => setOuvert(null)} />
    </Card>
  );
}

function LigneDocument({ doc, onVoir }: { doc: DocumentDTO; onVoir: () => void }) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border p-2 text-sm",
        !doc.actif && "bg-muted/30"
      )}
    >
      <span className={cn("font-mono font-medium", !doc.actif && "text-muted-foreground line-through")}>
        {doc.numero}
      </span>
      {doc.version > 1 && !estFacture(doc) && <Badge variant="neutral">Version {doc.version}</Badge>}
      {doc.actif ? (
        <Badge variant="success">{estFacture(doc) ? "Active" : "Actif"}</Badge>
      ) : (
        <Badge variant={estFacture(doc) ? "danger" : "neutral"}>{libelleAnnule(doc)}</Badge>
      )}
      <span className="text-xs text-muted-foreground">
        {estFacture(doc) ? "Émise" : "Émis"} le {formatDateHeure(doc.emisLe)}
        {doc.emisPar ? ` par ${doc.emisPar}` : ""}
      </span>
      <Button variant="outline" size="sm" className="ml-auto h-8" onClick={onVoir}>
        <Eye className="h-3.5 w-3.5" />
        Voir
      </Button>
      {!doc.actif && (
        <p className="w-full text-xs text-muted-foreground">
          {libelleAnnule(doc)} le {formatDateHeure(doc.annuleLe)}
          {doc.motifAnnulation ? ` — ${doc.motifAnnulation}` : ""}
        </p>
      )}
    </div>
  );
}

// ─────────────────────────── Vue lecture seule (modèles §5.3 / §5.4) ───────────────────────────

function VueDocument({ doc, onClose }: { doc: DocumentDTO | null; onClose: () => void }) {
  if (!doc) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 pr-6">
            {TYPE_DOCUMENT_LABELS[doc.type] ?? doc.type}
            <span className="font-mono text-base">{doc.numero}</span>
            {doc.actif ? (
              <Badge variant="success">{estFacture(doc) ? "Active" : "Actif"}</Badge>
            ) : (
              <Badge variant={estFacture(doc) ? "danger" : "neutral"}>{libelleAnnule(doc)}</Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            Document figé à l&apos;émission le {formatDateHeure(doc.emisLe)}
            {doc.emisPar ? ` par ${doc.emisPar}` : ""} — lecture seule.
          </DialogDescription>
        </DialogHeader>

        {!doc.actif &&
          (estFacture(doc) ? (
            <div className="rounded-md border-2 border-destructive/60 bg-destructive/5 p-3 text-sm text-destructive">
              <p className="text-base font-bold uppercase tracking-wide">Facture annulée</p>
              <p>
                Le {formatDateHeure(doc.annuleLe)}
                {doc.motifAnnulation ? ` — motif : ${doc.motifAnnulation}` : ""}.
              </p>
              <p className="text-xs">Une facture n&apos;est jamais supprimée : elle reste consultable, sans valeur.</p>
            </div>
          ) : (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              <span className="font-semibold">Document annulé le {formatDateHeure(doc.annuleLe)}</span>
              {doc.motifAnnulation ? ` — ${doc.motifAnnulation}` : ""}. Il a été remplacé par une version plus récente.
            </div>
          ))}

        {estFacture(doc) ? (
          <FeuilleFacture d={doc.donnees as Partial<DonneesFacture>} numero={doc.numero} annulee={!doc.actif} />
        ) : doc.type === "OP" ? (
          <FeuilleOP d={doc.donnees as Partial<DonneesOP>} numero={doc.numero} />
        ) : (
          <FeuilleBL d={doc.donnees as Partial<DonneesBL>} numero={doc.numero} />
        )}
      </DialogContent>
    </Dialog>
  );
}

const val = (v: string | number | null | undefined, suffixe = "") =>
  v === null || v === undefined || v === "" ? "—" : `${v}${suffixe}`;

function dimensions(d: Partial<DonneesOP>["dimensions"]): string {
  if (!d) return "—";
  const l = d.longueurMm ?? null;
  const w = d.largeurMm ?? null;
  const base = l || w ? `${l ?? "…"} × ${w ?? "…"} mm` : "—";
  return d.surfaceM2 ? `${base} (${d.surfaceM2} m²)` : base;
}

function FeuilleOP({ d, numero }: { d: Partial<DonneesOP>; numero: string }) {
  const m = d.metrages;
  return (
    <Feuille titre="Ordre de production" reference={d.numero ?? numero}>
      <Section titre="Références">
        <Ligne label="N° ordre de production" valeur={d.numero ?? numero} mono />
        <Ligne label="N° commande lié" valeur={val(d.codeCommande)} mono />
        <Ligne label="Date de lancement" valeur={formatDate(d.dateLancement)} />
        <Ligne label="Lancé par" valeur={val(d.lancePar)} />
      </Section>

      <Section titre="Client">
        <Ligne label="Nom / raison sociale" valeur={val(d.client?.nom)} />
        <Ligne label="Téléphone" valeur={val(d.client?.telephone)} />
      </Section>

      <Section titre="Spécifications de production">
        <Ligne label="Désignation" valeur={`Forme de découpe — ${val(d.designation)}`} large />
        <Ligne label="Tracé technique (fichier machine)" valeur={val(d.fichierMachine)} large mono />
        <Ligne label="Dimensions" valeur={dimensions(d.dimensions)} />
        <Ligne label="Quantité" valeur={val(d.quantite)} />
        <Ligne label="Type de lame" valeur={val(d.typeLame)} />
        <Ligne label="Matière support" valeur={val(d.matiereSupport)} />
        <Ligne label="Type de machine" valeur={val(d.typeMachine)} />
        <Ligne label="Type de carton" valeur={val(d.typeCarton)} />
        <Ligne label="Effet miroir" valeur={d.effetMiroir ? "Oui" : "Non"} />
        <Ligne label="Largeur contour" valeur={val(d.largeurContourMm, " mm")} />
        <Ligne label="Délai de production" valeur={val(d.delaiProductionJ, " jours")} />
        <Ligne label="Type d'entrée" valeur={d.casB ? "Cas B — modèle converti" : "Cas A — tracé fourni"} />
        <div className="col-span-full">
          <p className="mb-1 text-xs text-muted-foreground">Métrages</p>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded border bg-border text-xs sm:grid-cols-5">
            {[
              ["Coupant", m?.coupantMm],
              ["Rainant", m?.rainantMm],
              ["Perforant", m?.perforantMm],
              ["Mousse noire", m?.mousseNoireMm],
              ["Mousse", m?.mousseMm],
            ].map(([l, v]) => (
              <div key={String(l)} className="bg-card p-2">
                <p className="text-muted-foreground">{l}</p>
                <p className="font-mono">{val(v as number | undefined, " mm")}</p>
              </div>
            ))}
          </div>
        </div>
        {d.observation && <Ligne label="Observation" valeur={d.observation} large />}
      </Section>

      <Section titre="Suivi (à compléter par l'atelier)">
        <Ligne label="Début de production" valeur={formatDate(d.dateLancement)} />
        <CaseVide label="Fin de production" indication="JJ/MM/AAAA" />
        <CaseVide label="Contrôle qualité validé" indication="Oui / Non — Par :" />
        <CaseVide label="Transfert à l'administration effectué" indication="Oui / Non — Date :" />
      </Section>

      <Signatures
        cases={[
          { label: "Émis par (service technique)", nom: d.lancePar ?? null },
          { label: "Reçu par (atelier)", nom: null },
        ]}
      />
    </Feuille>
  );
}

function FeuilleBL({ d, numero }: { d: Partial<DonneesBL>; numero: string }) {
  const mode = d.modeReception ?? null;
  const adresse = d.adresseLivraison || d.client?.adresse || null;
  return (
    <Feuille titre="Bon de livraison" reference={d.numero ?? numero}>
      <Section titre="Références">
        <Ligne label="N° bon de livraison" valeur={d.numero ?? numero} mono />
        <Ligne label="N° commande lié" valeur={val(d.codeCommande)} mono />
        <Ligne label="N° devis lié" valeur={val(d.numeroDevis)} mono />
        <Ligne label="Date de sortie" valeur={formatDate(d.dateEmission)} />
        <Ligne label="Émis par" valeur={val(d.emisPar)} />
      </Section>

      <Section titre="Client">
        <Ligne label="Nom / raison sociale" valeur={val(d.client?.nom)} />
        <Ligne label="Téléphone" valeur={val(d.client?.telephone)} />
        <Ligne
          label={mode === "LIVRAISON" ? "Adresse de livraison" : "Adresse"}
          valeur={val(adresse)}
          large
        />
      </Section>

      <Section titre="Produit livré">
        <Ligne label="Désignation" valeur={`Forme de découpe — ${val(d.designation)}`} large />
        <Ligne label="Identification de la forme" valeur={`N° gravé / étiqueté : ${val(d.identification)}`} mono />
        <Ligne label="Quantité" valeur={val(d.quantite)} />
      </Section>

      <Section titre="Mode de réception">
        <div className="col-span-full flex flex-wrap gap-2">
          {Object.entries(MODE_RECEPTION_LABELS).map(([v, l]) => (
            <span
              key={v}
              className={cn(
                "inline-flex items-center gap-1.5 rounded border px-2 py-1 text-sm",
                mode === v ? "border-primary bg-primary/10 font-semibold" : "text-muted-foreground"
              )}
            >
              <span
                className={cn(
                  "inline-block h-3 w-3 rounded-sm border",
                  mode === v ? "border-primary bg-primary" : "border-muted-foreground/50"
                )}
              />
              {l}
            </span>
          ))}
        </div>
        {mode !== "RETRAIT" && <CaseVide label="Livreur (si livraison)" indication="Nom / entreprise :" />}
      </Section>

      <Signatures
        titre="Réception"
        cases={[
          { label: "Reçu par (nom)", nom: null },
          { label: "Signature", nom: null },
          { label: "Date de réception", nom: null, indication: "JJ/MM/AAAA" },
        ]}
      />
    </Feuille>
  );
}

// ─────────────────────────── Facture (lot 5) ───────────────────────────

function FeuilleFacture({
  d,
  numero,
  annulee,
}: {
  d: Partial<DonneesFacture>;
  numero: string;
  annulee: boolean;
}) {
  const e = d.entreprise;
  // Prix unitaires HT, coefficient du devis déjà appliqué (lib/factures `lignesFacture`)
  const lignes = Array.isArray(d.lignes) ? d.lignes : [];

  return (
    <div className="relative space-y-4 overflow-hidden rounded-md border bg-card p-3 sm:p-5">
      {annulee && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <span className="-rotate-12 select-none rounded border-4 border-destructive/40 px-4 py-1 text-4xl font-black uppercase tracking-widest text-destructive/30 sm:text-6xl">
            Annulée
          </span>
        </div>
      )}

      {/* En-tête entreprise + titre */}
      <div className="flex flex-col gap-3 border-b-2 border-foreground/80 pb-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 text-sm">
          <p className="text-base font-bold">{e?.raisonSociale || "Chip7 Systems"}</p>
          {e?.adresse && <p className="whitespace-pre-line text-muted-foreground">{e.adresse}</p>}
          <p className="text-muted-foreground">
            {[e?.telephone && `Tél. ${e.telephone}`, e?.email].filter(Boolean).join(" · ")}
          </p>
          {e?.identifiantFiscal && (
            <p className="text-xs text-muted-foreground">Identifiant fiscal : {e.identifiantFiscal}</p>
          )}
          {d.devise && d.devise !== "DA" && <p className="text-xs text-muted-foreground">Devise : {d.devise}</p>}
        </div>
        <div className="shrink-0 sm:text-right">
          <p className="text-lg font-bold uppercase tracking-wide">Facture</p>
          <p className="font-mono text-sm">N° {d.numero ?? numero}</p>
          <p className="text-sm text-muted-foreground">Date : {formatDate(d.dateEmission)}</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Section titre="Client">
          <Ligne label="Nom / raison sociale" valeur={val(d.client?.nom)} large />
          <Ligne label="Adresse" valeur={val(d.client?.adresse)} large />
          <Ligne label="Téléphone" valeur={val(d.client?.telephone)} />
          {d.client?.email && <Ligne label="E-mail" valeur={d.client.email} />}
        </Section>
        <Section titre="Références">
          <Ligne label="N° commande" valeur={val(d.codeCommande)} mono />
          <Ligne label="N° devis" valeur={val(d.numeroDevis)} mono />
          <Ligne label="N° bon de livraison" valeur={val(d.numeroBL)} mono />
          <Ligne label="Émise par" valeur={val(d.emisPar)} />
        </Section>
      </div>

      <section>
        <h3 className="mb-2 rounded bg-muted px-2 py-1 text-xs font-semibold uppercase tracking-wide">
          {d.designation ? `Forme de découpe — ${d.designation}` : "Désignation"}
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-1.5 pr-2 font-medium">Désignation</th>
                <th className="py-1.5 px-2 text-right font-medium">Quantité</th>
                <th className="py-1.5 px-2 text-right font-medium">Prix unitaire</th>
                <th className="py-1.5 pl-2 text-right font-medium">Montant</th>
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
                    className={cn("border-b last:border-0", l.designation === LIBELLE_ARRONDI && "text-muted-foreground")}
                  >
                    <td className="py-1.5 pr-2">{l.designation}</td>
                    <td className="py-1.5 px-2 text-right font-mono text-xs">{l.quantite}</td>
                    <td className="py-1.5 px-2 text-right font-mono text-xs">{formatDA(l.prixUnitaire)}</td>
                    <td className="py-1.5 pl-2 text-right font-mono text-xs">{formatDA(l.totalLigne)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="flex justify-end">
        <dl className="w-full max-w-xs space-y-1 text-sm">
          <Total label="Total HT" valeur={formatDA(d.montantHt)} />
          <Total label={`TVA (${d.tauxTva ?? 0} %)`} valeur={formatDA(d.montantTva)} />
          <Total label="Total TTC" valeur={formatDA(d.montantTtc)} fort />
        </dl>
      </div>

      {d.conditionsPaiement && (
        <section>
          <h3 className="mb-2 rounded bg-muted px-2 py-1 text-xs font-semibold uppercase tracking-wide">
            Conditions de paiement
          </h3>
          <p className="whitespace-pre-line px-1 text-sm">{d.conditionsPaiement}</p>
        </section>
      )}
    </div>
  );
}

function Total({ label, valeur, fort }: { label: string; valeur: string; fort?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between gap-3", fort && "border-t-2 border-foreground/80 pt-1.5 text-base font-bold")}>
      <dt className={fort ? "" : "text-muted-foreground"}>{label}</dt>
      <dd className="font-mono">{valeur}</dd>
    </div>
  );
}

// ─────────────────────────── Mise en page de la feuille ───────────────────────────

function Feuille({ titre, reference, children }: { titre: string; reference: string; children: React.ReactNode }) {
  return (
    <div className="space-y-4 rounded-md border bg-card p-3 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b-2 border-foreground/80 pb-2">
        <p className="text-base font-bold uppercase tracking-wide sm:text-lg">
          {titre} <span className="font-normal normal-case text-muted-foreground">— Chip7 Systems</span>
        </p>
        <p className="font-mono text-sm">Réf. {reference}</p>
      </div>
      {children}
    </div>
  );
}

function Section({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 rounded bg-muted px-2 py-1 text-xs font-semibold uppercase tracking-wide">{titre}</h3>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 px-1 text-sm sm:grid-cols-2">{children}</dl>
    </section>
  );
}

function Ligne({ label, valeur, large, mono }: { label: string; valeur: string; large?: boolean; mono?: boolean }) {
  return (
    <div className={cn(large && "sm:col-span-2")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("whitespace-pre-line break-words", mono && "font-mono")}>{valeur}</dd>
    </div>
  );
}

/** Champ laissé vide : complété à la main sur le document papier. */
function CaseVide({ label, indication }: { label: string; indication?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 flex items-end gap-2 text-xs text-muted-foreground">
        {indication && <span className="shrink-0">{indication}</span>}
        <span className="mb-1 flex-1 border-b border-dashed border-muted-foreground/50" />
      </dd>
    </div>
  );
}

function Signatures({
  titre = "Signatures",
  cases,
}: {
  titre?: string;
  cases: { label: string; nom: string | null; indication?: string }[];
}) {
  return (
    <section>
      <h3 className="mb-2 rounded bg-muted px-2 py-1 text-xs font-semibold uppercase tracking-wide">{titre}</h3>
      <div className={cn("grid grid-cols-1 gap-3", cases.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        {cases.map((c) => (
          <div key={c.label} className="flex min-h-[88px] flex-col rounded border border-dashed p-2">
            <p className="text-xs font-medium">{c.label}</p>
            {c.nom && <p className="text-sm">{c.nom}</p>}
            {c.indication && <p className="mt-auto text-xs text-muted-foreground">{c.indication}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}
