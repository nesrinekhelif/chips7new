"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDA } from "@/lib/utils";
import { STATUTS_COMMANDE, STATUT_INFO, type Statut } from "@/lib/workflow";
import { useToast } from "@/components/ui/toast";
import { KanbanSquare, GripVertical } from "lucide-react";
import { ActionDialog, type ActionProposee } from "@/components/commandes/action-dialog";

interface Commande {
  id: number;
  numero_commande: string;
  code_fichier: string | null;
  client_nom: string | null;
  nom_fichier: string;
  statut: string;
  prix_chip7: number;
  reste_a_payer: number;
}

export default function KanbanPage() {
  const [commandes, setCommandes] = useState<Commande[]>([]);
  const [dragged, setDragged] = useState<Commande | null>(null);
  const [action, setAction] = useState<{ commandeId: number; action: ActionProposee } | null>(null);
  const { toast } = useToast();

  const load = useCallback(async () => {
    const res = await fetch("/api/commandes");
    const data = await res.json();
    setCommandes(Array.isArray(data) ? data : []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Déposer une carte = lancer l'action de la procédure qui mène à ce statut
  async function handleDrop(cible: Statut) {
    const cmd = dragged;
    setDragged(null);
    if (!cmd || cmd.statut === cible) return;

    const res = await fetch(`/api/commandes/${cmd.id}/actions`);
    const data = await res.json();
    const candidates: ActionProposee[] = (data.actions ?? []).filter(
      (a: ActionProposee) => a.vers === cible && a.id !== "forcer" && a.id !== "annuler"
    );
    const possible = candidates.find((a) => a.autorise) ?? candidates[0];

    if (!possible) {
      const suivants = [
        ...new Set(
          (data.actions ?? [])
            .filter((a: ActionProposee) => a.vers && a.id !== "forcer" && a.id !== "annuler")
            .map((a: ActionProposee) => a.vers)
        ),
      ];
      toast({
        title: "Passage non prévu par la procédure",
        description: suivants.length
          ? `Depuis « ${cmd.statut} » : ${suivants.join(", ")}`
          : "Terminez d'abord les étapes en cours depuis la fiche commande.",
        variant: "error",
      });
      return;
    }
    setAction({ commandeId: cmd.id, action: possible });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <KanbanSquare className="h-6 w-6 text-primary" />
          Pipeline
        </h1>
        <p className="text-sm text-muted-foreground">
          Glissez une commande vers l'étape suivante : les conditions de la procédure sont vérifiées
        </p>
      </div>

      <div className="flex gap-4 overflow-x-auto pb-4">
        {STATUTS_COMMANDE.map((statut) => {
          const items = commandes.filter((c) => c.statut === statut);
          const total = items.reduce((s, c) => s + Number(c.prix_chip7 || 0), 0);
          const info = STATUT_INFO[statut];
          return (
            <div
              key={statut}
              className="flex min-w-[260px] flex-1 flex-col"
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDrop(statut)}
            >
              <Card className="flex-1 border-t-[3px]" style={{ borderTopColor: info.couleur }}>
                <CardContent className="p-3">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-sm font-semibold">{statut}</span>
                    <Badge variant="neutral">{items.length}</Badge>
                  </div>
                  <p className="mb-3 text-[10px] uppercase tracking-wide text-muted-foreground">
                    {info.phase ?? "Hors flux"}
                    {total > 0 && ` · ${formatDA(total, 0)}`}
                  </p>
                  <div className="space-y-2">
                    {items.map((cmd) => (
                      <div
                        key={cmd.id}
                        draggable
                        onDragStart={() => setDragged(cmd)}
                        onDragEnd={() => setDragged(null)}
                        className="cursor-grab rounded-md border border-border bg-card p-3 transition-all hover:border-primary hover:shadow-level-1-hover active:cursor-grabbing"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <Link
                              href={`/app/commandes/${cmd.id}`}
                              className="font-mono text-xs font-medium text-primary hover:underline"
                            >
                              {cmd.numero_commande}
                            </Link>
                            {cmd.code_fichier && (
                              <span className="ml-1.5 font-mono text-[10px] text-muted-foreground" title="Code fichier">
                                {cmd.code_fichier}
                              </span>
                            )}
                            <p className="mt-0.5 truncate text-sm">{cmd.nom_fichier}</p>
                            <p className="text-xs text-muted-foreground">{cmd.client_nom || "—"}</p>
                          </div>
                          <GripVertical className="h-4 w-4 shrink-0 text-muted-foreground/50" />
                        </div>
                        <div className="mt-2 flex items-center justify-between">
                          <span className="text-xs font-semibold">{formatDA(cmd.prix_chip7, 0)}</span>
                          {cmd.reste_a_payer > 0 && (
                            <Badge variant="danger" className="text-[10px]">
                              Reste {formatDA(cmd.reste_a_payer, 0)}
                            </Badge>
                          )}
                        </div>
                      </div>
                    ))}
                    {items.length === 0 && (
                      <div className="rounded-md border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                        Déposer ici
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          );
        })}
      </div>

      {action && (
        <ActionDialog
          commandeId={action.commandeId}
          action={action.action}
          onClose={() => setAction(null)}
          onDone={() => {
            setAction(null);
            load();
          }}
        />
      )}
    </div>
  );
}
