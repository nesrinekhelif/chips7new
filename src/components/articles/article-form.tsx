"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { formatDA } from "@/lib/utils";
import { prixCompose } from "@/lib/articles-composes";
import { useToast } from "@/components/ui/toast";

export interface Composant {
  composantId: number;
  quantite: number;
  designation: string;
  typeCalcul: string;
  prixUnitaire: number;
}

export interface Article {
  id: number;
  designation: string;
  type_calcul: string;
  prix_unitaire: number;
  actif: boolean;
  suivi_stock: boolean;
  quantite_disponible: number;
  seuil_alerte: number | null;
  nbDevis: number;
  compose: boolean;
  composants: Composant[];
}

interface LigneComposant {
  cle: number;
  composantId: number | "";
  quantite: string;
}

let compteurCle = 0;

export function ArticleForm({ article, articles, enCours, onSave }: {
  article: Article | null;
  articles: Article[];
  enCours?: boolean;
  onSave: (data: any) => void;
}) {
  const [form, setForm] = useState<any>({});
  const [lignes, setLignes] = useState<LigneComposant[]>([]);
  useEffect(() => {
    setForm(article ? {
      designation: article.designation,
      typeCalcul: article.type_calcul,
      prixUnitaire: article.prix_unitaire,
      actif: article.actif,
      suiviStock: article.suivi_stock,
      quantiteDisponible: article.quantite_disponible,
      seuilAlerte: article.seuil_alerte || "",
      compose: article.compose,
    } : {
      typeCalcul: "surface",
      actif: true,
      suiviStock: false,
      quantiteDisponible: 0,
      compose: false,
    });
    setLignes(
      (article?.composants ?? []).map((c) => ({ cle: ++compteurCle, composantId: c.composantId, quantite: String(c.quantite) }))
    );
  }, [article]);

  const update = (k: string, v: any) => setForm({ ...form, [k]: v });

  // Composants possibles : articles simples (un seul niveau), autres que l'article lui-même
  const simples = articles.filter((a) => !a.compose && a.id !== article?.id);
  const prixDe = (id: number | "") => Number(articles.find((a) => a.id === id)?.prix_unitaire ?? 0);
  const prixCalcule = prixCompose(
    lignes.filter((l) => l.composantId !== "").map((l) => ({ quantite: Number(l.quantite) || 0, prixUnitaire: prixDe(l.composantId) }))
  );
  // Un article déjà composant d'un autre ne peut pas devenir composé
  const estComposant = !!article && articles.some((a) => a.composants?.some((c) => c.composantId === article.id));

  const majLigne = (cle: number, patch: Partial<LigneComposant>) =>
    setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...patch } : l)));

  function activerCompose(v: boolean) {
    update("compose", v);
    if (v && lignes.length === 0) setLignes([{ cle: ++compteurCle, composantId: "", quantite: "0" }]);
  }

  function enregistrer() {
    if (!form.compose) return onSave({ ...form, compose: false });
    onSave({
      ...form,
      composants: lignes
        .filter((l) => l.composantId !== "")
        .map((l) => ({ composantId: l.composantId, quantite: Number(l.quantite) || 0 })),
    });
  }

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>{article ? "Modifier l'article" : "Nouvel article"}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 py-2">
          <div className="space-y-2">
            <Label>Designation *</Label>
            <Input value={form.designation || ""} onChange={(e) => update("designation", e.target.value)} />
          </div>
          <label className={`flex items-center gap-2 text-sm ${estComposant ? "opacity-60" : "cursor-pointer"}`}>
            <input
              type="checkbox"
              checked={form.compose || false}
              disabled={estComposant}
              onChange={(e) => activerCompose(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            Article composé (quantités des composants saisies dans chaque devis ; le client ne voit que l'article et son prix)
          </label>
          {estComposant && (
            <p className="-mt-2 text-xs text-muted-foreground">
              Cet article est déjà le composant d'un article composé : il reste un article simple.
            </p>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Type de calcul</Label>
              <select
                value={form.typeCalcul || "surface"}
                onChange={(e) => update("typeCalcul", e.target.value)}
                className="flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm"
              >
                <option value="surface">Surface (m2)</option>
                <option value="surface_mm">Surface (mm2)</option>
                <option value="lineaire">Lineaire (m)</option>
                <option value="lineaire_mm">Lineaire (mm)</option>
                <option value="forfait">Forfait / unite</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label>Prix unitaire (DA)</Label>
              {form.compose ? (
                <>
                  <Input value={formatDA(prixCalcule)} disabled />
                  <p className="text-xs text-muted-foreground">Indicatif (quantités proposées) : le prix réel se calcule dans le devis</p>
                </>
              ) : (
                <Input type="number" step="0.01" value={form.prixUnitaire || ""} onChange={(e) => update("prixUnitaire", Number(e.target.value))} />
              )}
            </div>
          </div>

          {form.compose && (
            <div className="space-y-2 rounded-md border p-3">
              <p className="text-sm font-semibold">Composants proposés</p>
              <p className="text-xs text-muted-foreground">
                Produits proposés quand l'article est ajouté à un devis, avec une quantité de départ (0 = à saisir).
                Dans le devis, les quantités se modifient et des composants s'ajoutent ou se retirent.
              </p>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[200px]">Article</TableHead>
                    <TableHead className="w-28 text-right">Qté proposée</TableHead>
                    <TableHead className="text-right">Prix unit.</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lignes.map((l) => {
                    const pris = new Set(lignes.filter((x) => x.cle !== l.cle).map((x) => x.composantId));
                    return (
                      <TableRow key={l.cle} className="hover:bg-transparent">
                        <TableCell className="p-2">
                          <select
                            aria-label="Composant"
                            value={l.composantId}
                            onChange={(e) => majLigne(l.cle, { composantId: e.target.value ? Number(e.target.value) : "" })}
                            className="flex h-10 w-full rounded-md border border-input bg-white px-2 text-sm"
                          >
                            <option value="">— Choisir un article —</option>
                            {simples
                              .filter((a) => (a.actif || a.id === l.composantId) && !pris.has(a.id))
                              .map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.designation}
                                  {a.actif ? "" : " (inactif)"}
                                </option>
                              ))}
                          </select>
                        </TableCell>
                        <TableCell className="p-2">
                          <Input
                            aria-label="Quantité"
                            type="number"
                            min={0}
                            step="any"
                            className="h-10 text-right"
                            value={l.quantite}
                            onChange={(e) => majLigne(l.cle, { quantite: e.target.value })}
                          />
                        </TableCell>
                        <TableCell className="p-2 text-right font-mono text-xs">
                          {l.composantId !== "" ? formatDA(prixDe(l.composantId)) : "—"}
                        </TableCell>
                        <TableCell className="p-2 text-right font-mono text-xs">
                          {l.composantId !== "" ? formatDA(prixCompose([{ quantite: Number(l.quantite) || 0, prixUnitaire: prixDe(l.composantId) }])) : "—"}
                        </TableCell>
                        <TableCell className="p-2">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive"
                            onClick={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))}
                            title="Retirer le composant"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              <div className="flex items-center justify-between gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setLignes((ls) => [...ls, { cle: ++compteurCle, composantId: "", quantite: "0" }])}
                >
                  <Plus className="h-4 w-4" />
                  Ajouter un composant
                </Button>
                <p className="text-sm">
                  Prix indicatif : <span className="font-mono font-semibold">{formatDA(prixCalcule)}</span>
                </p>
              </div>
            </div>
          )}

          <div className="rounded-md border p-3 space-y-3">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={form.suiviStock || false} onChange={(e) => update("suiviStock", e.target.checked)} className="h-4 w-4 rounded" />
              Suivi de stock active
            </label>
            {form.suiviStock && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Quantite disponible</Label>
                  <Input type="number" step="0.01" value={form.quantiteDisponible || 0} onChange={(e) => update("quantiteDisponible", Number(e.target.value))} />
                </div>
                <div className="space-y-2">
                  <Label>Seuil d'alerte</Label>
                  <Input type="number" step="0.01" value={form.seuilAlerte || ""} onChange={(e) => update("seuilAlerte", e.target.value ? Number(e.target.value) : null)} />
                </div>
              </div>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={form.actif ?? true} onChange={(e) => update("actif", e.target.checked)} className="h-4 w-4 rounded" />
            Article actif
          </label>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" asChild><Link href="/app/articles">Annuler</Link></Button>
          <Button onClick={enregistrer} disabled={enCours}>{article ? "Mettre a jour" : "Creer"}</Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** Page de création (id absent) ou de modification d'un article : charge le catalogue, enregistre, revient à la liste. */
export function ArticleEdition({ id }: { id?: number }) {
  const router = useRouter();
  const { toast } = useToast();
  const [articles, setArticles] = useState<Article[]>([]);
  const [chargement, setChargement] = useState(true);
  const [enCours, setEnCours] = useState(false);
  const article = id ? articles.find((a) => a.id === id) ?? null : null;

  useEffect(() => {
    (async () => {
      const res = await fetch("/api/articles").catch(() => null);
      const data = res ? await res.json().catch(() => null) : null;
      if (!res?.ok) toast({ title: "Articles indisponibles", description: data?.error || "Erreur du serveur", variant: "error" });
      setArticles(Array.isArray(data) ? data : []);
      setChargement(false);
    })();
  }, [toast]);

  async function enregistrer(data: any) {
    setEnCours(true);
    const res = await fetch(id ? `/api/articles/${id}` : "/api/articles", {
      method: id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }).catch(() => null);
    const result = res ? await res.json().catch(() => null) : null;
    setEnCours(false);
    if (!res?.ok) {
      toast({ title: "Erreur", description: result?.error || "Erreur du serveur", variant: "error" });
      return;
    }
    toast({ title: id ? "Article mis a jour" : "Article cree", variant: "success" });
    router.push("/app/articles");
  }

  return (
    <div className="space-y-6">
      {!id && (
        <div>
          <Link href="/app/articles" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" />
            Articles
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Nouvel article</h1>
        </div>
      )}
      {chargement ? (
        <p className="text-sm text-muted-foreground">Chargement...</p>
      ) : id && !article ? (
        <p className="text-sm text-muted-foreground">Article introuvable.</p>
      ) : (
        <ArticleForm article={article} articles={articles} enCours={enCours} onSave={enregistrer} />
      )}
    </div>
  );
}
