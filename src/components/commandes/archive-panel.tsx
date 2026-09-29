"use client";

import { useCallback, useEffect, useState } from "react";
import { Archive, CheckCircle2, CircleDashed, CircleMinus, Eye, Loader2, Printer } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { PieceArchive } from "@/lib/archive";

/** Réponse de GET /api/commandes/[id]/archive. */
interface ReponseArchive {
  pieces: PieceArchive[];
  completes: number;
  requises: number;
}

/** Pastille d'une pièce : présente, manquante (requise) ou pas encore requise. */
function etatPiece(p: PieceArchive) {
  if (p.presente) return { label: "Présente", badge: "badge-success", Icone: CheckCircle2, couleur: "text-green-600" };
  if (p.requise) return { label: "Manquante", badge: "badge-danger", Icone: CircleDashed, couleur: "text-destructive" };
  return { label: "Non requise", badge: "badge-neutral", Icone: CircleMinus, couleur: "text-muted-foreground" };
}

/**
 * Dossier d'archive (procédure 11a) : les 8 pièces avec leur état et un lien « Imprimer » (documents générés)
 * ou « Voir » (fichier déposé). `version` : à changer pour recharger (après une action, un dépôt…).
 */
export function ArchivePanel({ commandeId, version }: { commandeId: number; version?: unknown }) {
  const { toast } = useToast();
  const [data, setData] = useState<ReponseArchive | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouverture, setOuverture] = useState<number | null>(null);

  const load = useCallback(async () => {
    setErreur(null);
    try {
      const res = await fetch(`/api/commandes/${commandeId}/archive`);
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setErreur(json?.error || "Impossible de charger le dossier d'archive");
        return;
      }
      setData(json);
    } catch {
      setErreur("Serveur injoignable");
    }
  }, [commandeId]);

  useEffect(() => {
    load();
  }, [load, version]);

  async function voir(fichierId: number) {
    setOuverture(fichierId);
    try {
      const res = await fetch(`/api/commandes/${commandeId}/fichiers/${fichierId}`);
      const json = await res.json().catch(() => ({}));
      if (json.url) window.open(json.url, "_blank");
      else toast({ title: "Ouverture impossible", description: json.error, variant: "error" });
    } catch {
      toast({ title: "Ouverture impossible", description: "Serveur injoignable", variant: "error" });
    }
    setOuverture(null);
  }

  const complet = !!data && data.completes === data.requises;

  return (
    <Card className="cmyk-border-top">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Archive className="h-5 w-5" />
            Dossier d&apos;archive
          </CardTitle>
          {data && (
            <Badge variant={complet ? "success" : "warning"}>
              {data.completes} / {data.requises} pièce{data.requises > 1 ? "s" : ""} requise{data.requises > 1 ? "s" : ""}
            </Badge>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Pièces à conserver pour chaque commande (procédure, 11a). Une pièce n&apos;est exigée qu&apos;une fois son
          étape atteinte.
        </p>
      </CardHeader>

      <CardContent>
        {erreur ? (
          <p className="py-6 text-center text-sm text-destructive">{erreur}</p>
        ) : !data ? (
          <p className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Chargement…
          </p>
        ) : (
          <ol className="divide-y rounded-md border">
            {data.pieces.map((p, i) => {
              const etat = etatPiece(p);
              return (
                <li key={p.cle} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 p-2.5">
                  <etat.Icone className={cn("h-4 w-4 shrink-0", etat.couleur)} />
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-sm font-medium", !p.presente && !p.requise && "text-muted-foreground")}>
                      {i + 1}. {p.label}
                    </p>
                    {p.detail && (
                      <p className="truncate text-xs text-muted-foreground" title={p.detail}>
                        {p.detail}
                      </p>
                    )}
                  </div>
                  <Badge className={cn("shrink-0", etat.badge)}>{etat.label}</Badge>
                  {p.lien ? (
                    <Button asChild variant="ghost" size="sm" className="h-8 shrink-0 px-2 text-xs">
                      <a href={p.lien} target="_blank" rel="noopener noreferrer">
                        <Printer />
                        Imprimer
                      </a>
                    </Button>
                  ) : p.fichierId ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 shrink-0 px-2 text-xs"
                      disabled={ouverture === p.fichierId}
                      onClick={() => voir(p.fichierId!)}
                    >
                      {ouverture === p.fichierId ? <Loader2 className="animate-spin" /> : <Eye />}
                      Voir
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
