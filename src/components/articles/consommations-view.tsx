"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { formatDA, formatDate, formatNumber } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";

interface LigneConso {
  id: string;
  articleId: number | null;
  designation: string;
  typeCalcul: string;
  quantite: number;
  total: number;
  composeDe: string | null;
  date: string;
  numeroDevis: string;
  statut: string;
  client: { id: number; nom: string } | null;
  commande: { id: number; numeroCommande: string } | null;
}

const UNITES: Record<string, string> = {
  surface: "m²",
  surface_mm: "mm²",
  lineaire: "m",
  lineaire_mm: "mm",
  forfait: "u",
};

const STATUTS = ["Accepté", "Envoyé", "Validé", "Soumis", "Brouillon", "tous"];
const selectClass = "flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm";

/** Consommations d'articles ; `articleFixe` : vue d'un seul article (filtre article masqué). */
export function ConsommationsView({ articleFixe }: { articleFixe?: number }) {
  const { toast } = useToast();
  const [lignes, setLignes] = useState<LigneConso[]>([]);
  const [tronque, setTronque] = useState(false);
  const [chargement, setChargement] = useState(true);
  const [articles, setArticles] = useState<{ id: number; designation: string }[]>([]);
  const [clients, setClients] = useState<{ id: number; nom: string }[]>([]);

  const [du, setDu] = useState("");
  const [au, setAu] = useState("");
  const [articleChoisi, setArticleChoisi] = useState("");
  const articleId = articleFixe ? String(articleFixe) : articleChoisi;
  const [clientId, setClientId] = useState("");
  const [statut, setStatut] = useState("Accepté");
  const [recherche, setRecherche] = useState("");
  const [vue, setVue] = useState<"article" | "detail">("article");

  // Listes des filtres
  useEffect(() => {
    (async () => {
      const [a, c] = await Promise.all([
        fetch("/api/articles").then((r) => r.json()).catch(() => []),
        fetch("/api/clients").then((r) => r.json()).catch(() => []),
      ]);
      setArticles(Array.isArray(a) ? a.filter((x: any) => !x.compose) : []);
      setClients(Array.isArray(c) ? c : []);
    })();
  }, []);

  // Consommations : filtrées par le serveur (période, article, client, statut)
  useEffect(() => {
    let actif = true;
    setChargement(true);
    const p = new URLSearchParams({ statut });
    if (du) p.set("du", du);
    if (au) p.set("au", au);
    if (articleId) p.set("articleId", articleId);
    if (clientId) p.set("clientId", clientId);
    (async () => {
      const res = await fetch(`/api/articles/consommations?${p}`).catch(() => null);
      const data = res ? await res.json().catch(() => null) : null;
      if (!actif) return;
      if (!res?.ok) toast({ title: "Consommations indisponibles", description: data?.error || "Erreur du serveur", variant: "error" });
      setLignes(Array.isArray(data?.lignes) ? data.lignes : []);
      setTronque(!!data?.tronque);
      setChargement(false);
    })();
    return () => {
      actif = false;
    };
  }, [du, au, articleId, clientId, statut, toast]);

  const filtrees = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    if (!q) return lignes;
    return lignes.filter((l) =>
      [l.designation, l.numeroDevis, l.client?.nom, l.commande?.numeroCommande].some((v) => v?.toLowerCase().includes(q))
    );
  }, [lignes, recherche]);

  const parArticle = useMemo(() => {
    const m = new Map<string, { cle: string; designation: string; typeCalcul: string; quantite: number; total: number; devis: Set<string> }>();
    for (const l of filtrees) {
      const cle = l.articleId != null ? String(l.articleId) : `d:${l.designation}`;
      const r = m.get(cle) ?? { cle, designation: l.designation, typeCalcul: l.typeCalcul, quantite: 0, total: 0, devis: new Set<string>() };
      r.quantite += l.quantite;
      r.total += l.total;
      r.devis.add(l.numeroDevis);
      m.set(cle, r);
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  }, [filtrees]);

  const totalMontant = filtrees.reduce((s, l) => s + l.total, 0);
  const unite = (t: string) => UNITES[t] ?? "";

  return (
    <div className="space-y-6">
      {!articleFixe && (
        <div>
          <Link href="/app/articles" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" />
            Articles
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Consommations d'articles</h1>
        </div>
      )}

      <Card>
        <CardContent className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-2">
            <Label>Du</Label>
            <Input type="date" value={du} max={au || undefined} onChange={(e) => setDu(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Au</Label>
            <Input type="date" value={au} min={du || undefined} onChange={(e) => setAu(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Statut du devis</Label>
            <select className={selectClass} value={statut} onChange={(e) => setStatut(e.target.value)}>
              {STATUTS.map((s) => (
                <option key={s} value={s}>{s === "tous" ? "Tous (hors refusés)" : s}</option>
              ))}
            </select>
          </div>
          <div className={articleFixe ? "hidden" : "space-y-2"}>
            <Label>Article</Label>
            <select className={selectClass} value={articleId} onChange={(e) => setArticleChoisi(e.target.value)}>
              <option value="">Tous les articles</option>
              {articles.map((a) => (
                <option key={a.id} value={a.id}>{a.designation}</option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label>Client</Label>
            <select className={selectClass} value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">Tous les clients</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.nom}</option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label>Recherche</Label>
            <Input placeholder="Devis, commande, client..." value={recherche} onChange={(e) => setRecherche(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {filtrees.length} ligne(s) · {parArticle.length} article(s) · total{" "}
          <span className="font-mono font-semibold text-foreground">{formatDA(totalMontant)}</span>
        </p>
        <div className="inline-flex rounded-md border bg-white p-0.5 text-sm">
          {([["article", "Par article"], ["detail", "Détail"]] as const).map(([v, label]) => (
            <button
              key={v}
              onClick={() => setVue(v)}
              className={`rounded px-3 py-1.5 ${vue === v ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {tronque && <p className="text-xs text-amber-700">Résultat tronqué : affinez les filtres (période, article, client).</p>}

      <Card>
        <CardContent className="p-0">
          {vue === "article" ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Article</TableHead>
                  <TableHead className="text-right">Quantité consommée</TableHead>
                  <TableHead className="text-right">Devis</TableHead>
                  <TableHead className="text-right">Montant</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {chargement ? (
                  <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">Chargement...</TableCell></TableRow>
                ) : parArticle.length === 0 ? (
                  <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">Aucune consommation pour ces filtres.</TableCell></TableRow>
                ) : (
                  parArticle.map((r) => (
                    <TableRow key={r.cle}>
                      <TableCell className="font-medium">{r.designation}</TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {formatNumber(r.quantite, 2)} {unite(r.typeCalcul)}
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground">{r.devis.size}</TableCell>
                      <TableCell className="text-right font-mono text-xs">{formatDA(r.total)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Devis</TableHead>
                  <TableHead>Commande</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead>Article</TableHead>
                  <TableHead className="text-right">Quantité</TableHead>
                  <TableHead className="text-right">Montant</TableHead>
                  <TableHead>Statut</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {chargement ? (
                  <TableRow><TableCell colSpan={8} className="py-8 text-center text-muted-foreground">Chargement...</TableCell></TableRow>
                ) : filtrees.length === 0 ? (
                  <TableRow><TableCell colSpan={8} className="py-8 text-center text-muted-foreground">Aucune consommation pour ces filtres.</TableCell></TableRow>
                ) : (
                  filtrees.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="text-xs">{formatDate(l.date)}</TableCell>
                      <TableCell className="font-mono text-xs">{l.numeroDevis}</TableCell>
                      <TableCell className="text-xs">
                        {l.commande ? (
                          <Link href={`/app/commandes/${l.commande.id}`} className="text-primary hover:underline">
                            {l.commande.numeroCommande}
                          </Link>
                        ) : "—"}
                      </TableCell>
                      <TableCell className="text-xs">{l.client?.nom ?? "—"}</TableCell>
                      <TableCell>
                        {l.designation}
                        {l.composeDe && <p className="text-xs text-muted-foreground">composant de {l.composeDe}</p>}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {formatNumber(l.quantite, 2)} {unite(l.typeCalcul)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">{formatDA(l.total)}</TableCell>
                      <TableCell><Badge variant="neutral">{l.statut}</Badge></TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
