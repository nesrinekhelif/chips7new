"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Lock, RotateCcw, Save, Undo2 } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import {
  ACTION_LABELS,
  type Action,
  type Droits,
  type Matrice,
  type ModuleDef,
  type ModuleId,
  type Profil,
} from "@/lib/rbac";

interface RoleInfo {
  id: Profil;
  label: string;
}

interface Donnees {
  roles: RoleInfo[];
  modules: ModuleDef[];
  matrice: Matrice;
  defauts: Matrice;
}

const ACTIONS_COURTES: Record<Action, string> = {
  lecture: "Voir",
  ecriture: "Modifier",
  suppression: "Supprimer",
};

const copie = (m: Matrice): Matrice => JSON.parse(JSON.stringify(m));

export default function RolesPage() {
  const { toast } = useToast();
  const [donnees, setDonnees] = useState<Donnees | null>(null);
  const [brouillon, setBrouillon] = useState<Matrice | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const appliquer = useCallback((d: Donnees) => {
    setDonnees(d);
    setBrouillon(copie(d.matrice));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/roles");
    const data = await res.json();
    if (res.ok) appliquer(data);
    else toast({ title: "Erreur", description: data.error, variant: "error" });
    setLoading(false);
  }, [appliquer, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const modifie = useMemo(
    () => !!donnees && !!brouillon && JSON.stringify(brouillon) !== JSON.stringify(donnees.matrice),
    [donnees, brouillon]
  );

  function basculer(role: Profil, mod: ModuleDef, action: Action) {
    if (!brouillon) return;
    const suivant = copie(brouillon);
    const d: Droits = suivant[role][mod.id as ModuleId];
    const valeur = !d[action];
    d[action] = valeur;
    const aLecture = mod.actions.includes("lecture");
    // Modifier ou supprimer implique de pouvoir voir ; retirer « Voir » retire le reste.
    if (valeur && action !== "lecture" && aLecture) d.lecture = true;
    if (!valeur && action === "lecture") {
      d.ecriture = false;
      d.suppression = false;
    }
    setBrouillon(suivant);
  }

  async function enregistrer() {
    if (!brouillon) return;
    setSaving(true);
    const res = await fetch("/api/roles", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ matrice: brouillon }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) {
      toast({ title: "Erreur", description: data.error, variant: "error" });
      return;
    }
    appliquer(data);
    toast({
      title: "Permissions enregistrées",
      description: "Elles s'appliquent aux utilisateurs connectés d'ici une minute.",
      variant: "success",
    });
  }

  async function reinitialiser() {
    if (!confirm("Revenir aux permissions par défaut pour tous les rôles ?")) return;
    setSaving(true);
    const res = await fetch("/api/roles", { method: "DELETE" });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) {
      toast({ title: "Erreur", description: data.error, variant: "error" });
      return;
    }
    appliquer(data);
    toast({ title: "Permissions par défaut rétablies", variant: "success" });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Rôles et permissions</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Cochez ce que chaque rôle métier peut faire dans chaque module. Les rôles d'un utilisateur se
            choisissent dans la page Utilisateurs ; un utilisateur qui a plusieurs rôles cumule leurs droits.
            Les règles de la procédure (qui valide un devis, qui lance la production…) restent appliquées en plus.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={reinitialiser} disabled={saving || loading}>
            <RotateCcw className="h-4 w-4" />
            Valeurs par défaut
          </Button>
          <Button
            variant="outline"
            onClick={() => donnees && setBrouillon(copie(donnees.matrice))}
            disabled={!modifie || saving}
          >
            <Undo2 className="h-4 w-4" />
            Annuler
          </Button>
          <Button onClick={enregistrer} disabled={!modifie || saving}>
            <Save className="h-4 w-4" />
            {saving ? "Enregistrement..." : "Enregistrer"}
          </Button>
        </div>
      </div>

      {modifie && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Modifications non enregistrées.
        </p>
      )}

      <Card>
        <CardContent className="p-0">
          {loading || !donnees || !brouillon ? (
            <p className="py-10 text-center text-muted-foreground">Chargement...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] border-collapse text-sm">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="sticky left-0 z-10 bg-muted/40 px-4 py-3 text-left font-semibold">Module</th>
                    <th className="px-3 py-3 text-center font-semibold" title="Accès complet, non modifiable">
                      <div className="flex items-center justify-center gap-1">
                        <Lock className="h-3.5 w-3.5" />
                        Administrateur
                      </div>
                    </th>
                    {donnees.roles.map((r) => (
                      <th key={r.id} className="px-3 py-3 text-center font-semibold">
                        {r.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {donnees.modules.map((mod) => (
                    <tr key={mod.id} className="border-b align-top last:border-0">
                      <td className="sticky left-0 z-10 bg-card px-4 py-3">
                        <p className="font-medium">{mod.label}</p>
                        <p className="text-xs text-muted-foreground">{mod.description}</p>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <Badge variant="neutral">Tout</Badge>
                      </td>
                      {donnees.roles.map((r) =>
                        mod.verrouille ? (
                          <td key={r.id} className="px-3 py-3 text-center text-xs text-muted-foreground">
                            Admin uniquement
                          </td>
                        ) : (
                          <td key={r.id} className="px-3 py-3">
                            <div className="mx-auto flex w-fit flex-col items-start gap-1.5">
                              {mod.actions.map((action) => {
                                const coche = brouillon[r.id][mod.id as ModuleId][action];
                                const defaut = donnees.defauts[r.id][mod.id as ModuleId][action];
                                return (
                                  <label
                                    key={action}
                                    className="flex cursor-pointer items-center gap-2 text-xs"
                                    title={`${ACTION_LABELS[action]} — ${r.label} — ${mod.label}`}
                                  >
                                    <input
                                      type="checkbox"
                                      className="h-4 w-4 cursor-pointer accent-[#00658e]"
                                      checked={coche}
                                      onChange={() => basculer(r.id, mod, action)}
                                    />
                                    <span className={cn(coche ? "text-foreground" : "text-muted-foreground")}>
                                      {ACTIONS_COURTES[action]}
                                    </span>
                                    {coche !== defaut && (
                                      <span
                                        className="h-1.5 w-1.5 rounded-full bg-amber-500"
                                        title="Différent de la valeur par défaut"
                                      />
                                    )}
                                  </label>
                                );
                              })}
                            </div>
                          </td>
                        )
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        Différent de la valeur par défaut. Cocher « Modifier » ou « Supprimer » coche aussi « Voir ».
      </p>
    </div>
  );
}
