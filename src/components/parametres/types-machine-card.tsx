"use client";

import { useEffect, useState } from "react";
import { Check, Cog, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

/**
 * Gestion des types de machine (Paramètres). Chaque ajout, renommage ou retrait est
 * enregistré tout de suite, indépendamment du bouton « Enregistrer » de la page.
 * Rendu dans le formulaire de la page : Entrée et boutons ne doivent pas le soumettre.
 */
export function TypesMachineCard({ peutModifier }: { peutModifier: boolean }) {
  const { toast } = useToast();
  const [types, setTypes] = useState<string[]>([]);
  const [nouveau, setNouveau] = useState("");
  const [edition, setEdition] = useState<{ ancien: string; texte: string } | null>(null);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    fetch("/api/parametres/types-machine")
      .then((r) => (r.ok ? r.json() : { typesMachine: [] }))
      .then((d) => setTypes(Array.isArray(d.typesMachine) ? d.typesMachine : []))
      .catch(() => setTypes([]));
  }, []);

  async function enregistrer(liste: string[], message: string): Promise<boolean> {
    setEnvoi(true);
    const res = await fetch("/api/parametres/types-machine", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ typesMachine: liste }),
    });
    const data = await res.json().catch(() => ({}));
    setEnvoi(false);
    if (!res.ok) {
      toast({ title: "Enregistrement refusé", description: data.error, variant: "error" });
      return false;
    }
    setTypes(data.typesMachine);
    toast({ title: message, variant: "success" });
    return true;
  }

  const existe = (nom: string, sauf?: string) =>
    types.some((t) => t !== sauf && t.toLocaleLowerCase("fr") === nom.toLocaleLowerCase("fr"));

  async function ajouter() {
    const nom = nouveau.trim();
    if (!nom) return;
    if (existe(nom)) {
      toast({ title: `« ${nom} » existe déjà`, variant: "error" });
      return;
    }
    if (await enregistrer([...types, nom], `« ${nom} » ajouté`)) setNouveau("");
  }

  async function renommer() {
    if (!edition) return;
    const nom = edition.texte.trim();
    if (!nom || nom === edition.ancien) return setEdition(null);
    if (existe(nom, edition.ancien)) {
      toast({ title: `« ${nom} » existe déjà`, variant: "error" });
      return;
    }
    const liste = types.map((t) => (t === edition.ancien ? nom : t));
    if (await enregistrer(liste, `« ${edition.ancien} » renommé en « ${nom} »`)) setEdition(null);
  }

  async function retirer(nom: string) {
    if (!confirm(`Retirer « ${nom} » de la liste ?\nLes commandes et clients qui l'utilisent le gardent.`)) return;
    await enregistrer(
      types.filter((t) => t !== nom),
      `« ${nom} » retiré`
    );
  }

  // Entrée valide le champ sans envoyer le formulaire des paramètres
  const surEntree = (action: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      action();
    } else if (e.key === "Escape" && edition) {
      e.preventDefault();
      setEdition(null);
    }
  };

  return (
    <Card className="cmyk-border-top">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Cog className="h-5 w-5" />
          Types de machine
        </CardTitle>
        <CardDescription>
          Proposés dans les commandes et les fiches client. Renommer ou retirer un type ne modifie pas les
          commandes déjà saisies.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {peutModifier && (
          <div className="flex gap-2">
            <Input
              aria-label="Nouveau type de machine"
              placeholder="ex. Bobst SP 102"
              value={nouveau}
              maxLength={100}
              onChange={(e) => setNouveau(e.target.value)}
              onKeyDown={surEntree(ajouter)}
              disabled={envoi}
            />
            <Button type="button" onClick={ajouter} disabled={envoi || !nouveau.trim()}>
              {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Ajouter
            </Button>
          </div>
        )}

        {types.length === 0 ? (
          <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
            Aucun type de machine pour l'instant.
          </p>
        ) : (
          <ul className="divide-y rounded-md border">
            {types.map((t) => (
              <li key={t} className="flex items-center gap-2 px-3 py-2">
                {edition?.ancien === t ? (
                  <>
                    <Input
                      autoFocus
                      aria-label={`Nouveau nom pour ${t}`}
                      className="h-9"
                      value={edition.texte}
                      maxLength={100}
                      onChange={(e) => setEdition({ ancien: t, texte: e.target.value })}
                      onKeyDown={surEntree(renommer)}
                      disabled={envoi}
                    />
                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={renommer} disabled={envoi} aria-label="Valider">
                      <Check className="h-4 w-4" />
                    </Button>
                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={() => setEdition(null)} disabled={envoi} aria-label="Annuler">
                      <X className="h-4 w-4" />
                    </Button>
                  </>
                ) : (
                  <>
                    <span className="flex-1 text-sm">{t}</span>
                    {peutModifier && (
                      <>
                        <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={() => setEdition({ ancien: t, texte: t })} disabled={envoi} aria-label={`Renommer ${t}`}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => retirer(t)} disabled={envoi} aria-label={`Retirer ${t}`}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
