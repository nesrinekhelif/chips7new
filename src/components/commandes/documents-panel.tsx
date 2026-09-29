"use client";

import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Eye, FileCheck2, Receipt, Truck, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  TYPE_DOCUMENT_LABELS, type DocumentDTO, type DonneesBL, type DonneesOP, type TypeDocumentAffiche,
} from "@/lib/documents";
import type { DonneesFacture } from "@/lib/factures";
import { ContenuBL, ContenuFacture, ContenuOP } from "@/components/impression/documents";
import { LienImpression, cheminImpression } from "@/components/impression/lien-impression";
import { formatDateHeure } from "./devis-panel";

// GET /api/commandes/[id]/documents → { documents, tentatives } : chargé par la fiche commande.
// Rendu des documents (modèles §5.3 / §5.4, facture) : components/impression, partagé avec l'impression.

export { MODE_RECEPTION_LABELS } from "@/components/impression/documents";

/** Page d'impression du document (OP / BL : document figé ; FAC : facture). */
const lienImpression = (doc: DocumentDTO) =>
  doc.type === "FAC" ? cheminImpression.facture(doc.id) : cheminImpression.document(doc.id);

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
      <div className="ml-auto flex gap-2">
        <Button variant="outline" size="sm" className="h-8" onClick={onVoir}>
          <Eye className="h-3.5 w-3.5" />
          Voir
        </Button>
        <LienImpression href={lienImpression(doc)} titre={`Imprimer ${doc.numero}`} />
      </div>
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
          <div>
            <LienImpression href={lienImpression(doc)} titre={`Imprimer ${doc.numero}`} />
          </div>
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
          <div className="overflow-hidden rounded-md border bg-card p-3 sm:p-5">
            <ContenuFacture d={doc.donnees as Partial<DonneesFacture>} numero={doc.numero} annulee={!doc.actif} />
          </div>
        ) : doc.type === "OP" ? (
          <Feuille titre="Ordre de production" reference={(doc.donnees as Partial<DonneesOP>).numero ?? doc.numero}>
            <ContenuOP d={doc.donnees as Partial<DonneesOP>} numero={doc.numero} />
          </Feuille>
        ) : (
          <Feuille titre="Bon de livraison" reference={(doc.donnees as Partial<DonneesBL>).numero ?? doc.numero}>
            <ContenuBL d={doc.donnees as Partial<DonneesBL>} numero={doc.numero} />
          </Feuille>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Cadre de la vue à l'écran (OP, BL) ; à l'impression, cadre commun de components/impression. */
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
