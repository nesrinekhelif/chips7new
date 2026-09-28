"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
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
  autorise: boolean;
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
  const bloque = action.conditions.some((c) => !c.ok);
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
