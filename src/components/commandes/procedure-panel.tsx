"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Check, Lock, Route } from "lucide-react";
import { cn } from "@/lib/utils";
import { ETAPES, ROLE_LABELS, STATUTS, type Role } from "@/lib/workflow";
import { ActionDialog, ConditionsListe, type ActionProposee } from "./action-dialog";

interface EtatProcedure {
  statut: string;
  etape: number;
  actions: ActionProposee[];
}

/** Frise des 11 étapes + actions possibles à l'étape courante (lib/workflow). */
export function ProcedurePanel({ commandeId, onChange }: { commandeId: number | string; onChange: () => void }) {
  const [etat, setEtat] = useState<EtatProcedure | null>(null);
  const [ouverte, setOuverte] = useState<ActionProposee | null>(null);

  const charger = useCallback(async () => {
    const res = await fetch(`/api/commandes/${commandeId}/actions`);
    if (res.ok) setEtat(await res.json());
  }, [commandeId]);

  useEffect(() => {
    charger();
  }, [charger]);

  if (!etat) return null;

  const annulee = etat.statut === STATUTS.ANNULEE;
  // « Forcer » reste accessible mais discret, en bas du panneau
  const principales = etat.actions.filter((a) => a.id !== "forcer" && a.id !== "annuler");
  const secondaires = etat.actions.filter((a) => a.id === "forcer" || a.id === "annuler");

  return (
    <Card className="cmyk-border-top">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Route className="h-5 w-5" />
          Procédure
        </CardTitle>
        <CardDescription>
          {annulee
            ? "Commande annulée"
            : etat.etape >= 12
              ? "Procédure terminée — commande clôturée"
              : `Étape ${etat.etape} / 11 — ${ETAPES[etat.etape - 1]?.titre ?? ""}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Frise des étapes */}
        <ol className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-11">
          {ETAPES.map((e) => {
            const faite = !annulee && etat.etape > e.num;
            const courante = !annulee && etat.etape === e.num;
            return (
              <li key={e.num} className="flex flex-col items-center gap-1 text-center">
                <span
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-full border-2 text-xs font-bold",
                    faite && "border-green-600 bg-green-600 text-white",
                    courante && "border-primary bg-primary text-primary-foreground",
                    !faite && !courante && "border-border text-muted-foreground"
                  )}
                >
                  {faite ? <Check className="h-4 w-4" /> : e.num}
                </span>
                <span className={cn("text-[10px] leading-tight", courante ? "font-semibold" : "text-muted-foreground")}>
                  {e.titre}
                </span>
              </li>
            );
          })}
        </ol>

        {/* Actions de l'étape */}
        {principales.length > 0 && (
          <div className="grid gap-3 md:grid-cols-2">
            {principales.map((a) => {
              const bloque = a.conditions.some((c) => !c.ok);
              return (
                <div key={a.id} className="flex flex-col gap-2 rounded-md border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">{a.label}</p>
                      <p className="text-xs text-muted-foreground">{a.description}</p>
                    </div>
                    {a.vers && <Badge variant="neutral" className="shrink-0 text-[10px]">→ {a.vers}</Badge>}
                  </div>
                  <ConditionsListe conditions={a.conditions} />
                  <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                    <span className="text-[10px] text-muted-foreground">
                      {a.roles.map((r) => ROLE_LABELS[r as Role] ?? r).join(" · ")}
                    </span>
                    <Button
                      size="sm"
                      variant={a.variante}
                      disabled={!a.autorise || bloque}
                      onClick={() => setOuverte(a)}
                      title={!a.autorise ? "Votre rôle ne permet pas cette action" : undefined}
                    >
                      {!a.autorise && <Lock />}
                      {a.label}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {secondaires.some((a) => a.autorise) && (
          <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
            {secondaires
              .filter((a) => a.autorise)
              .map((a) => (
                <Button key={a.id} size="sm" variant="ghost" className={a.variante === "destructive" ? "text-destructive" : ""} onClick={() => setOuverte(a)}>
                  {a.label}
                </Button>
              ))}
          </div>
        )}
      </CardContent>

      <ActionDialog
        commandeId={commandeId}
        action={ouverte}
        onClose={() => setOuverte(null)}
        onDone={() => {
          setOuverte(null);
          charger();
          onChange();
        }}
      />
    </Card>
  );
}
