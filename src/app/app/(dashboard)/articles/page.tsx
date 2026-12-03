"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Card, CardContent, CardHeader, CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import { Plus, Search, AlertTriangle, Pencil, Package, Layers, Activity } from "lucide-react";
import { formatDA, formatNumber } from "@/lib/utils";
import type { Article } from "@/components/articles/article-form";
import { useToast } from "@/components/ui/toast";


const TYPE_CALCUL_LABELS: Record<string, string> = {
  surface: "Surface (m2)",
  surface_mm: "Surface (mm2)",
  lineaire: "Lineaire (m)",
  lineaire_mm: "Lineaire (mm)",
  forfait: "Forfait / unite",
};

export default function ArticlesPage() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [search, setSearch] = useState("");
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/articles").catch(() => null);
    const data = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) {
      toast({ title: "Articles indisponibles", description: data?.error || "Erreur du serveur", variant: "error" });
    }
    setArticles(Array.isArray(data) ? data : []);
    setLoading(false);
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const filtered = articles.filter((a) =>
    !search || a.designation.toLowerCase().includes(search.toLowerCase())
  );

  const alertes = articles.filter(a => a.suivi_stock && a.seuil_alerte && a.quantite_disponible <= a.seuil_alerte);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Articles</h1>
          <p className="text-sm text-muted-foreground">
            {articles.length} article(s) - {articles.filter(a => a.actif).length} actif(s)
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild>
            <Link href="/app/articles/nouveau">
              <Plus className="h-4 w-4" />
              Nouvel article
            </Link>
          </Button>
        </div>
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
                          {a.compose ? (
                            <Layers className="h-4 w-4 text-primary" />
                          ) : (
                            <Package className="h-4 w-4 text-muted-foreground" />
                          )}
                          {a.designation}
                          {a.compose && <Badge className="text-[10px]">Composé</Badge>}
                        </div>
                        {a.compose && a.composants.length > 0 && (
                          <p className="mt-0.5 pl-6 text-xs text-muted-foreground">
                            {a.composants.map((c) => (c.quantite > 0 ? `${formatNumber(c.quantite)} × ${c.designation}` : c.designation)).join(" + ")}
                          </p>
                        )}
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
                          <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
                            <Link href={`/app/articles/${a.id}/consommations`} title="Consommations">
                              <Activity className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
                            <Link href={`/app/articles/${a.id}`} title="Modifier">
                              <Pencil className="h-3.5 w-3.5" />
                            </Link>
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

    </div>
  );
}
