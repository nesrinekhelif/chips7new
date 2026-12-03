"use client";

import { useEffect, useState } from "react";
import { Download, Eye, FileText, Paperclip } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { formatBytes } from "@/lib/utils";
import { libelleTypeFichier } from "@/lib/fichiers";
import { ApercuFichierDialog, apercuPossible, type FichierApercu } from "@/components/commandes/apercu-fichier-dialog";

interface FichierDossier {
  id: number;
  nom_original: string;
  taille: number;
  type: string | null;
}

/**
 * Fichiers du dossier affichés dans la fenêtre devis (tracé, modèle…), consultables pendant le
 * chiffrage : aperçu (PDF, AI, EPS, DXF, DWG) et téléchargement. Le dépôt se fait dans l'onglet
 * Commande ou sur la fiche complète.
 */
export function FichiersDevis({ commandeId, refresh = 0 }: { commandeId: number; refresh?: number }) {
  const { toast } = useToast();
  const [fichiers, setFichiers] = useState<FichierDossier[] | null>(null);
  const [apercu, setApercu] = useState<FichierApercu | null>(null);

  useEffect(() => {
    let annule = false;
    fetch(`/api/commandes/${commandeId}/fichiers`)
      .then((r) => r.json())
      .then((d) => !annule && setFichiers(Array.isArray(d) ? d : []))
      .catch(() => !annule && setFichiers([]));
    return () => {
      annule = true;
    };
  }, [commandeId, refresh]);

  async function telecharger(fichierId: number) {
    const res = await fetch(`/api/commandes/${commandeId}/fichiers/${fichierId}`);
    const data = await res.json().catch(() => ({}));
    if (data.url) window.open(data.url, "_blank");
    else toast({ title: "Téléchargement impossible", description: data.error, variant: "error" });
  }

  if (fichiers === null) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Paperclip className="h-4 w-4" />
          Fichiers du dossier ({fichiers.length})
        </CardTitle>
      </CardHeader>
      <CardContent>
        {fichiers.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucun fichier déposé. Le tracé se dépose dans l&apos;onglet Commande ou sur la fiche complète.
          </p>
        ) : (
          <ul className="space-y-2">
            {fichiers.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border p-2">
                <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={f.nom_original}>
                    {f.nom_original}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {libelleTypeFichier(f.type || "AUTRE")} · {formatBytes(f.taille)}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  {apercuPossible(f.nom_original) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8"
                      title="Ouvrir le visualiseur"
                      onClick={() => setApercu({ commandeId, fichierId: f.id, nom: f.nom_original })}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Aperçu
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Télécharger"
                    aria-label={`Télécharger ${f.nom_original}`}
                    onClick={() => telecharger(f.id)}
                  >
                    <Download className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <ApercuFichierDialog fichier={apercu} onClose={() => setApercu(null)} onDownload={telecharger} />
    </Card>
  );
}
