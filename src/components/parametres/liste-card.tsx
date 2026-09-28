"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, Pencil, Plus, Trash2, X, type LucideIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { LISTES, libelleValeur, type NomListe } from "@/lib/listes";

/**
 * Gestion d'une liste de Paramètres (types de machine, types de carton, marges contour).
 * Chaque ajout, modification ou retrait est enregistré tout de suite, indépendamment du bouton
 * « Enregistrer » de la page. Rendu dans le formulaire de la page : Entrée et boutons ne le soumettent pas.
 */
export function ListeCard({
  liste,
  icone: Icone,
  peutModifier,
}: {
  liste: NomListe;
  icone: LucideIcon;
  peutModifier: boolean;
}) {
  const def = LISTES[liste];
  const { toast } = useToast();
  const [valeurs, setValeurs] = useState<string[]>([]);
  const [nouveau, setNouveau] = useState("");
  const [edition, setEdition] = useState<{ ancien: string; texte: string } | null>(null);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    fetch(`/api/parametres/listes/${liste}`)
      .then((r) => (r.ok ? r.json() : { valeurs: [] }))
      .then((d) => setValeurs(Array.isArray(d.valeurs) ? d.valeurs.map(String) : []))
      .catch(() => setValeurs([]));
  }, [liste]);

  const libelle = (v: string) => `« ${libelleValeur(liste, v)} »`;

  /** Nombre entier ≥ 0 pour une liste de nombres ; texte sinon. */
  function lire(brut: string): string | null {
    const t = brut.trim();
    if (!t) return null;
    if (!def.nombre) return t;
    const n = Number(t.replace(",", "."));
    if (!Number.isInteger(n) || n < 0 || n > 1000) {
      toast({ title: "Valeur invalide", description: "Nombre entier entre 0 et 1000", variant: "error" });
      return null;
    }
    return String(n);
  }

  const existe = (v: string, sauf?: string) =>
    valeurs.some((x) => x !== sauf && x.toLocaleLowerCase("fr") === v.toLocaleLowerCase("fr"));

  async function enregistrer(liste2: string[], message: string): Promise<boolean> {
    setEnvoi(true);
    const res = await fetch(`/api/parametres/listes/${liste}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ valeurs: def.nombre ? liste2.map(Number) : liste2 }),
    });
    const data = await res.json().catch(() => ({}));
    setEnvoi(false);
    if (!res.ok) {
      toast({ title: "Enregistrement refusé", description: data.error, variant: "error" });
      return false;
    }
    setValeurs(Array.isArray(data.valeurs) ? data.valeurs.map(String) : []);
    toast({ title: message, variant: "success" });
    return true;
  }

  async function ajouter() {
    const v = lire(nouveau);
    if (v === null) return;
    if (existe(v)) {
      toast({ title: `${libelle(v)} existe déjà`, variant: "error" });
      return;
    }
    if (await enregistrer([...valeurs, v], `${libelle(v)} ajouté`)) setNouveau("");
  }

  async function modifier() {
    if (!edition) return;
    const v = lire(edition.texte);
    if (v === null || v === edition.ancien) return setEdition(null);
    if (existe(v, edition.ancien)) {
      toast({ title: `${libelle(v)} existe déjà`, variant: "error" });
      return;
    }
    const liste2 = valeurs.map((x) => (x === edition.ancien ? v : x));
    if (await enregistrer(liste2, `${libelle(edition.ancien)} remplacé par ${libelle(v)}`)) setEdition(null);
  }

  async function retirer(v: string) {
    if (!confirm(`Retirer ${libelle(v)} de la liste ?\nLes commandes et clients qui l'utilisent le gardent.`)) return;
    await enregistrer(
      valeurs.filter((x) => x !== v),
      `${libelle(v)} retiré`
    );
  }

  // Entrée valide le champ sans envoyer le formulaire des paramètres
  const clavier = (action: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      action();
    } else if (e.key === "Escape" && edition) {
      e.preventDefault();
      setEdition(null);
    }
  };

  const typeSaisie = def.nombre ? { type: "number", min: 0, max: 1000, step: 1, inputMode: "numeric" as const } : { maxLength: 100 };

  return (
    <Card className="cmyk-border-top">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icone className="h-5 w-5" />
          {def.titre}
        </CardTitle>
        <CardDescription>
          {def.description} Modifier ou retirer une valeur ne change pas les commandes déjà saisies.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {peutModifier && (
          <div className="flex gap-2">
            <Input
              aria-label={`Ajouter à : ${def.titre}`}
              placeholder={def.exemple}
              value={nouveau}
              onChange={(e) => setNouveau(e.target.value)}
              onKeyDown={clavier(ajouter)}
              disabled={envoi}
              {...typeSaisie}
            />
            <Button type="button" onClick={ajouter} disabled={envoi || !nouveau.trim()}>
              {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Ajouter
            </Button>
          </div>
        )}

        {valeurs.length === 0 ? (
          <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
            Liste vide pour l'instant.
          </p>
        ) : (
          <ul className="max-h-72 divide-y overflow-y-auto rounded-md border">
            {valeurs.map((v) => (
              <li key={v} className="flex items-center gap-2 px-3 py-2">
                {edition?.ancien === v ? (
                  <>
                    <Input
                      autoFocus
                      aria-label={`Nouvelle valeur pour ${libelleValeur(liste, v)}`}
                      className="h-9"
                      value={edition.texte}
                      onChange={(e) => setEdition({ ancien: v, texte: e.target.value })}
                      onKeyDown={clavier(modifier)}
                      disabled={envoi}
                      {...typeSaisie}
                    />
                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={modifier} disabled={envoi} aria-label="Valider">
                      <Check className="h-4 w-4" />
                    </Button>
                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={() => setEdition(null)} disabled={envoi} aria-label="Annuler">
                      <X className="h-4 w-4" />
                    </Button>
                  </>
                ) : (
                  <>
                    <span className="flex-1 text-sm">{libelleValeur(liste, v)}</span>
                    {peutModifier && (
                      <>
                        <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={() => setEdition({ ancien: v, texte: v })} disabled={envoi} aria-label={`Modifier ${libelleValeur(liste, v)}`}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => retirer(v)} disabled={envoi} aria-label={`Retirer ${libelleValeur(liste, v)}`}>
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
