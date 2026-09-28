"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import { Plus, Search } from "lucide-react";
import { cn, formatDA, formatDate } from "@/lib/utils";
import { DEVIS_BADGE } from "@/components/commandes/devis-panel";
import { DEVIS, STATUTS_DEVIS } from "@/lib/devis";

/** Ligne de GET /api/devis */
interface DevisListe {
  id: number;
  numeroDevis: string;
  version: number;
  statut: string;
  montant: number;
  montantHt: number;
  montantTtc: number;
  commandeId: number | null;
  numeroCommande: string | null;
  clientNom: string | null;
  dateCreation: string | null;
  dateValidationGerant: string | null;
  dateEnvoi: string | null;
  dateValidationClient: string | null;
  estimationPreliminaire: boolean;
}

const REMPLACE: string = DEVIS.REMPLACE;
/** Filtre par défaut : versions en cours (les versions remplacées sont masquées). */
const EN_COURS = "en_cours";
const TOUS = "all";

export default function DevisPage() {
  const [devis, setDevis] = useState<DevisListe[]>([]);
  const [search, setSearch] = useState("");
  const [statutFilter, setStatutFilter] = useState(EN_COURS);
  const [loading, setLoading] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/devis");
    const data = await res.json().catch(() => null);
    if (!res.ok) setErreur(data?.error || "Impossible de charger les devis");
    setDevis(Array.isArray(data) ? data : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return devis.filter((d) => {
      const ms =
        !q ||
        d.numeroDevis.toLowerCase().includes(q) ||
        (d.numeroCommande || "").toLowerCase().includes(q) ||
        (d.clientNom || "").toLowerCase().includes(q);
      const mf =
        statutFilter === TOUS ||
        (statutFilter === EN_COURS ? d.statut !== REMPLACE : d.statut === statutFilter);
      return ms && mf;
    });
  }, [devis, search, statutFilter]);

  // Compteurs par statut (hors versions remplacées)
  const kpis = STATUTS_DEVIS.filter((s) => s !== REMPLACE).map((s) => {
    const liste = devis.filter((d) => d.statut === s);
    return { statut: s, count: liste.length, total: liste.reduce((sum, d) => sum + Number(d.montant || 0), 0) };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Devis</h1>
          <p className="text-sm text-muted-foreground">
            Un devis se prépare dans la fiche de sa commande : Brouillon → Soumis → Validé → Envoyé → Accepté / Refusé
          </p>
        </div>
        <Button asChild>
          <Link href="/app/commandes/nouvelle" title="Un devis naît dans une commande : enregistrez d'abord la commande">
            <Plus className="h-4 w-4" />
            Nouveau devis
          </Link>
        </Button>
      </div>

      {/* Compteurs par statut (cliquables = filtre) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpis.map((k) => (
          <button
            key={k.statut}
            type="button"
            onClick={() => setStatutFilter(statutFilter === k.statut ? EN_COURS : k.statut)}
            className="text-left"
          >
            <Card className={cn("cmyk-border-top transition-colors", statutFilter === k.statut && "border-primary")}>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">{k.statut}</p>
                <p className="text-2xl font-bold">{k.count}</p>
                <p className="text-xs text-muted-foreground">{formatDA(k.total, 0)}</p>
              </CardContent>
            </Card>
          </button>
        ))}
      </div>

      {/* Filtres */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Rechercher par n° devis, n° commande, client…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
          <select
            value={statutFilter}
            onChange={(e) => setStatutFilter(e.target.value)}
            className="h-11 rounded-md border border-input bg-white px-3 text-sm"
            aria-label="Filtrer par statut"
          >
            <option value={EN_COURS}>Versions en cours</option>
            <option value={TOUS}>Toutes les versions</option>
            {STATUTS_DEVIS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </CardContent>
      </Card>

      {/* Liste (lecture seule : les actions se font depuis la fiche commande) */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>N° devis</TableHead>
                <TableHead className="hidden sm:table-cell text-center">Version</TableHead>
                <TableHead>Commande</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead className="text-right">Montant</TableHead>
                <TableHead className="hidden md:table-cell">Créé le</TableHead>
                <TableHead className="hidden lg:table-cell">Validé le</TableHead>
                <TableHead className="hidden md:table-cell">Envoyé le</TableHead>
                <TableHead className="hidden lg:table-cell">Accepté le</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={10} className="text-center text-muted-foreground py-8">Chargement…</TableCell>
                </TableRow>
              ) : erreur ? (
                <TableRow>
                  <TableCell colSpan={10} className="text-center text-destructive py-8">{erreur}</TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={10} className="text-center text-muted-foreground py-8">Aucun devis trouvé.</TableCell>
                </TableRow>
              ) : (
                filtered.map((d) => (
                  <TableRow key={d.id} className={d.statut === REMPLACE ? "opacity-60" : undefined}>
                    <TableCell className="font-mono text-xs font-medium">
                      {d.numeroDevis}
                      {d.estimationPreliminaire && (
                        <p className="font-sans text-[10px] font-normal text-amber-700">Estimation préliminaire</p>
                      )}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell text-center text-xs">v{d.version}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {d.commandeId ? (
                        <Link href={`/app/commandes/${d.commandeId}`} className="text-primary hover:underline">
                          {d.numeroCommande || `#${d.commandeId}`}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">Sans commande</span>
                      )}
                    </TableCell>
                    <TableCell>{d.clientNom || "—"}</TableCell>
                    <TableCell>
                      <Badge className={DEVIS_BADGE[d.statut] || "badge-neutral"}>{d.statut}</Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">{formatDA(d.montant, 0)}</TableCell>
                    <TableCell className="hidden md:table-cell text-xs text-muted-foreground">{formatDate(d.dateCreation)}</TableCell>
                    <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">{formatDate(d.dateValidationGerant)}</TableCell>
                    <TableCell className="hidden md:table-cell text-xs text-muted-foreground">{formatDate(d.dateEnvoi)}</TableCell>
                    <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">{formatDate(d.dateValidationClient)}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
