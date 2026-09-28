"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Card, CardContent, CardHeader, CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Plus, Search, AlertTriangle, Pencil, Package } from "lucide-react";
import { formatDA, formatNumber } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";

interface Article {
  id: number;
  designation: string;
  type_calcul: string;
  prix_unitaire: number;
  actif: boolean;
  suivi_stock: boolean;
  quantite_disponible: number;
  seuil_alerte: number | null;
  nbDevis: number;
}

const TYPE_CALCUL_LABELS: Record<string, string> = {
  surface: "Surface (m2)",
  surface_mm: "Surface (mm2)",
  lineaire: "Lineaire (m)",
  lineaire_mm: "Lineaire (mm)",
};

export default function ArticlesPage() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<Article | null>(null);
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/articles");
    const data = await res.json();
    setArticles(Array.isArray(data) ? data : []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = articles.filter((a) =>
    !search || a.designation.toLowerCase().includes(search.toLowerCase())
  );

  const alertes = articles.filter(a => a.suivi_stock && a.seuil_alerte && a.quantite_disponible <= a.seuil_alerte);

  async function handleSave(data: any) {
    const url = editing ? `/api/articles/${editing.id}` : "/api/articles";
    const method = editing ? "PUT" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const result = await res.json();
    if (!res.ok) {
      toast({ title: "Erreur", description: result.error, variant: "error" });
      return;
    }
    toast({ title: editing ? "Article mis a jour" : "Article cree", variant: "success" });
    setShowCreate(false);
    setEditing(null);
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Articles</h1>
          <p className="text-sm text-muted-foreground">
            {articles.length} article(s) - {articles.filter(a => a.actif).length} actif(s)
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <Plus className="h-4 w-4" />
          Nouvel article
        </Button>
      </div>

      {alertes.length > 0 && (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              <span className="font-semibold text-amber-800">Alertes stock ({alertes.length})</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {alertes.map(a => (
                <Badge key={a.id} variant="warning" className="text-xs">
                  {a.designation}: {formatNumber(a.quantite_disponible)} / seuil {formatNumber(a.seuil_alerte || 0)}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="flex items-center gap-3 p-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Rechercher un article..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Designation</TableHead>
                <TableHead>Type calcul</TableHead>
                <TableHead className="text-right">Prix unitaire</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead className="text-center">Statut</TableHead>
                <TableHead className="text-right">Devis</TableHead>
                <TableHead className="text-center">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Chargement...</TableCell></TableRow>
              ) : filtered.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Aucun article trouve.</TableCell></TableRow>
              ) : (
                filtered.map((a) => {
                  const lowStock = a.suivi_stock && a.seuil_alerte && a.quantite_disponible <= a.seuil_alerte;
                  return (
                    <TableRow key={a.id}>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          <Package className="h-4 w-4 text-muted-foreground" />
                          {a.designation}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {TYPE_CALCUL_LABELS[a.type_calcul] || a.type_calcul}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">{formatDA(a.prix_unitaire)}</TableCell>
                      <TableCell>
                        {a.suivi_stock ? (
                          <div className="flex items-center gap-2">
                            <span className={lowStock ? "text-amber-600 font-semibold" : ""}>
                              {formatNumber(a.quantite_disponible)}
                            </span>
                            {lowStock && <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />}
                            {a.seuil_alerte && (
                              <span className="text-xs text-muted-foreground">/ {formatNumber(a.seuil_alerte)}</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-xs">Non suivi</span>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge variant={a.actif ? "success" : "neutral"}>
                          {a.actif ? "Actif" : "Inactif"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground">{a.nbDevis || 0}</TableCell>
                      <TableCell>
                        <div className="flex justify-center">
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditing(a)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <ArticleDialog
        open={showCreate || !!editing}
        article={editing}
        onClose={() => { setShowCreate(false); setEditing(null); }}
        onSave={handleSave}
      />
    </div>
  );
}

function ArticleDialog({ open, article, onClose, onSave }: {
  open: boolean;
  article: Article | null;
  onClose: () => void;
  onSave: (data: any) => void;
}) {
  const [form, setForm] = useState<any>({});
  useEffect(() => {
    setForm(article ? {
      designation: article.designation,
      typeCalcul: article.type_calcul,
      prixUnitaire: article.prix_unitaire,
      actif: article.actif,
      suiviStock: article.suivi_stock,
      quantiteDisponible: article.quantite_disponible,
      seuilAlerte: article.seuil_alerte || "",
    } : {
      typeCalcul: "surface",
      actif: true,
      suiviStock: false,
      quantiteDisponible: 0,
    });
  }, [article, open]);

  const update = (k: string, v: any) => setForm({ ...form, [k]: v });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{article ? "Modifier l'article" : "Nouvel article"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="space-y-2">
            <Label>Designation *</Label>
            <Input value={form.designation || ""} onChange={(e) => update("designation", e.target.value)} />
          </div>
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
              </select>
            </div>
            <div className="space-y-2">
              <Label>Prix unitaire (DA)</Label>
              <Input type="number" step="0.01" value={form.prixUnitaire || ""} onChange={(e) => update("prixUnitaire", Number(e.target.value))} />
            </div>
          </div>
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
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button onClick={() => onSave(form)}>{article ? "Mettre a jour" : "Creer"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
