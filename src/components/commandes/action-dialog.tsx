"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert, XCircle } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import type { Champ, Condition, Saisie } from "@/lib/workflow";

/** Action telle que renvoyée par GET /api/commandes/[id]/actions */
export interface ActionProposee {
  id: string;
  label: string;
  description: string;
  etape: number;
  vers: string | null;
  variante: "default" | "outline" | "destructive";
  roles: string[];
  champs: Champ[];
  conditions: Condition[];
  /** Mises en garde non bloquantes (ex. acompte non encaissé). */
  avertissements?: string[];
  autorise: boolean;
  /** Contrôle de crédit client (plafond de créance, délai de paiement) ; null si l'action n'en a pas. */
  credit?: CreditAction | null;
}

export interface CreditAction {
  bloque: boolean;
  raisons: string[];
  /** L'utilisateur est gérant ou administrateur : il peut passer outre avec un motif. */
  peutDeroger: boolean;
}

const selectClass = "flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm";

export function ConditionsListe({ conditions }: { conditions: Condition[] }) {
  if (conditions.length === 0) return null;
  return (
    <ul className="space-y-1 text-xs">
      {conditions.map((c) => (
        <li key={c.label} className="flex items-center gap-1.5">
          {c.ok ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-green-600" />
          ) : (
            <XCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />
          )}
          <span className={c.ok ? "text-muted-foreground" : "text-foreground"}>{c.label}</span>
        </li>
      ))}
    </ul>
  );
}

/** Mises en garde d'une action : affichées, jamais bloquantes. */
export function AvertissementsListe({ avertissements }: { avertissements?: string[] }) {
  if (!avertissements || avertissements.length === 0) return null;
  return (
    <ul className="space-y-1 text-xs text-amber-700">
      {avertissements.map((a) => (
        <li key={a} className="flex items-center gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{a}</span>
        </li>
      ))}
    </ul>
  );
}

export function ActionDialog({
  commandeId,
  action,
  onClose,
  onDone,
}: {
  commandeId: number | string;
  action: ActionProposee | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const [saisie, setSaisie] = useState<Saisie>({});
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    setSaisie({});
  }, [action]);

  if (!action) return null;
  const credit = action.credit?.bloque ? action.credit : null;
  // Crédit franchi : seul le gérant / l'administrateur passe, avec un motif
  const creditOk =
    !credit || (credit.peutDeroger && saisie.derogation === true && String(saisie.motifDerogation ?? "").trim() !== "");
  const bloque = action.conditions.some((c) => !c.ok) || !creditOk;
  const maj = (cle: string, v: string | number | boolean) => setSaisie((s) => ({ ...s, [cle]: v }));

  async function valider() {
    if (!action) return;
    setEnvoi(true);
    const res = await fetch(`/api/commandes/${commandeId}/actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: action.id, saisie }),
    });
    const data = await res.json().catch(() => ({}));
    setEnvoi(false);
    if (!res.ok) {
      toast({ title: "Action refusée", description: data.error, variant: "error" });
      return;
    }
    toast({
      title: action.label,
      description: data.nouveauStatut !== data.ancienStatut ? `Statut : ${data.nouveauStatut}` : undefined,
      variant: "success",
    });
    onDone();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{action.label}</DialogTitle>
          <DialogDescription>{action.description}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          {action.conditions.length > 0 && (
            <div className="rounded-md bg-muted/50 p-3">
              <p className="mb-2 text-xs font-semibold">Conditions</p>
              <ConditionsListe conditions={action.conditions} />
            </div>
          )}
          <AvertissementsListe avertissements={action.avertissements} />
          {credit && (
            <div role="alert" className="space-y-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
              <p className="flex items-center gap-1.5 font-semibold">
                <ShieldAlert className="h-4 w-4 shrink-0" /> Crédit client dépassé
              </p>
              <ul className="list-disc space-y-1 pl-5 text-xs">
                {credit.raisons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              {credit.peutDeroger ? (
                <div className="space-y-2">
                  <label className="flex items-start gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={saisie.derogation === true}
                      onChange={(e) => maj("derogation", e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-input"
                    />
                    <span>Accorder une dérogation pour cette commande</span>
                  </label>
                  {saisie.derogation === true && (
                    <div className="space-y-1.5">
                      <Label htmlFor="champ-motifDerogation">Motif de la dérogation *</Label>
                      <Textarea
                        id="champ-motifDerogation"
                        rows={2}
                        value={String(saisie.motifDerogation ?? "")}
                        onChange={(e) => maj("motifDerogation", e.target.value)}
                      />
                      <p className="text-xs">Le motif est conservé dans l&apos;historique de la commande.</p>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs">
                  Seul le gérant ou l&apos;administrateur peut accorder une dérogation : demandez-lui de confirmer cette commande.
                </p>
              )}
            </div>
          )}
          {action.vers && (
            <p className="text-xs text-muted-foreground">
              Nouveau statut : <span className="font-semibold text-foreground">{action.vers}</span>
            </p>
          )}
          {action.champs.map((c) => (
            <ChampSaisie key={c.cle} champ={c} valeur={saisie[c.cle]} onChange={(v) => maj(c.cle, v)} />
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button
            variant={action.variante === "destructive" ? "destructive" : "default"}
            onClick={valider}
            disabled={envoi || bloque || !action.autorise}
          >
            {envoi && <Loader2 className="animate-spin" />}
            Confirmer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ChampSaisie({
  champ,
  valeur,
  onChange,
}: {
  champ: Champ;
  valeur: string | number | boolean | undefined;
  onChange: (v: string | number | boolean) => void;
}) {
  const id = `champ-${champ.cle}`;
  const label = `${champ.label}${champ.requis && champ.type !== "checkbox" ? " *" : ""}`;

  if (champ.type === "checkbox") {
    return (
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={valeur === true}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-input"
        />
        <span>
          {champ.label}
          {champ.requis && <span className="text-destructive"> *</span>}
        </span>
      </label>
    );
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {champ.type === "select" ? (
        <select id={id} value={String(valeur ?? "")} onChange={(e) => onChange(e.target.value)} className={selectClass}>
          <option value="">— Choisir —</option>
          {champ.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : champ.type === "textarea" ? (
        <Textarea id={id} rows={3} value={String(valeur ?? "")} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input
          id={id}
          type={champ.type === "number" ? "number" : "text"}
          min={champ.type === "number" ? 0 : undefined}
          step={champ.type === "number" ? "any" : undefined}
          value={String(valeur ?? "")}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {champ.aide && <p className="text-xs text-muted-foreground">{champ.aide}</p>}
    </div>
  );
}
