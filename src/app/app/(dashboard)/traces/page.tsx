"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Download, FolderArchive, Repeat, Search } from "lucide-react";
import { formatDate, STATUT_BADGE } from "@/lib/utils";
import { grouperParClient, type TraceCommande } from "@/lib/traces";
import { useToast } from "@/components/ui/toast";
import { RecommanderDialog, usePeutRecommander } from "@/components/traces/recommander-dialog";

/** Réponse de GET /api/traces */
interface ReponseTraces {
  lignes: TraceCommande[];
  clients: { id: number; nom: string }[];
  total: number;
}

// Libellés courts des types de fichier archivés
const TYPE_COURT: Record<string, string> = {
  TRACE_CLIENT: "Tracé client",
  TRACE_CONVERTI: "Tracé converti",
  FICHIER_MACHINE: "Fichier machine",
};

function dimensions(l: TraceCommande): string | null {
  if (!l.longueurMm && !l.largeurMm) return null;
  return `${l.longueurMm ?? "?"} × ${l.largeurMm ?? "?"} mm`;
}

export default function TracesPage() {
  const { toast } = useToast();
  const peutRecommander = usePeutRecommander();
  const [data, setData] = useState<ReponseTraces | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [client, setClient] = useState("");
  const [aRecommander, setARecommander] = useState<TraceCommande | null>(null);

  // Recherche envoyée à l'API après une courte pause de saisie
  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (client) params.set("client", client);
      try {
        const res = await fetch(`/api/traces?${params}`, { signal: ctrl.signal });
        const d = await res.json().catch(() => null);
        if (!res.ok) {
          setErreur(d?.error || "Impossible de charger la base de tracés");
          setData(null);
        } else {
          setErreur(null);
          setData(d);
        }
        setLoading(false);
      } catch {
        // requête remplacée par une saisie plus récente
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [search, client]);

  const groupes = useMemo(() => grouperParClient(data?.lignes ?? []), [data]);
  const nbFichiers = useMemo(() => (data?.lignes ?? []).reduce((n, l) => n + l.fichiers.length, 0), [data]);

  async function telecharger(commandeId: number, fichierId: number) {
    const res = await fetch(`/api/commandes/${commandeId}/fichiers/${fichierId}`);
    const d = await res.json().catch(() => ({}));
    if (d.url) window.open(d.url, "_blank");
    else toast({ title: "Téléchargement impossible", description: d.error, variant: "error" });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Base de tracés</h1>
        <p className="text-sm text-muted-foreground">
          Tracés archivés par client (procédure 11b) : retrouvez un tracé et recommandez la même forme en un clic.
        </p>
      </div>

      {/* Filtres */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Rechercher par n° commande, désignation, fichier, carton…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
          <select
            value={client}
            onChange={(e) => setClient(e.target.value)}
            className="h-11 w-full rounded-md border border-input bg-white px-3 text-sm sm:w-auto"
            aria-label="Filtrer par client"
          >
            <option value="">Tous les clients</option>
            {(data?.clients ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </CardContent>
      </Card>

      {data && !erreur && (
        <p className="text-xs text-muted-foreground">
          {data.lignes.length} commande{data.lignes.length > 1 ? "s" : ""} · {nbFichiers} fichier
          {nbFichiers > 1 ? "s" : ""}
          {data.lignes.length !== data.total ? ` (sur ${data.total} commandes avec tracé)` : ""}
        </p>
      )}

      {loading && !data ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Chargement…</p>
      ) : erreur ? (
        <p className="py-8 text-center text-sm text-destructive">{erreur}</p>
      ) : groupes.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
            <FolderArchive className="h-8 w-8" />
            Aucun tracé archivé{search || client ? " pour cette recherche" : ""}.
          </CardContent>
        </Card>
      ) : (
        <div className={loading ? "space-y-4 opacity-60" : "space-y-4"}>
          {groupes.map((g) => (
            <Card key={g.clientId ?? "sans-client"} className="cmyk-border-top">
              <CardHeader className="pb-2">
                <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                  <span className={g.clientId ? undefined : "text-muted-foreground"}>{g.clientNom}</span>
                  <Badge variant="neutral">
                    {g.commandes.length} commande{g.commandes.length > 1 ? "s" : ""}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="divide-y p-0">
                {g.commandes.map((l) => (
                  <div key={l.commandeId} className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-start md:justify-between md:px-6">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/app/commandes/${l.commandeId}`}
                          className="font-mono text-sm font-semibold text-primary hover:underline"
                        >
                          {l.numeroCommande}
                        </Link>
                        <span className="text-xs text-muted-foreground">{formatDate(l.dateCommande)}</span>
                        <Badge className={STATUT_BADGE[l.statut] || "badge-neutral"}>{l.statut}</Badge>
                        {l.nbRecommandes > 0 && (
                          <Badge variant="neutral" title="Nombre de recommandes créées depuis cette commande">
                            <Repeat className="h-3 w-3" />
                            {l.nbRecommandes}
                          </Badge>
                        )}
                      </div>
                      <p className="break-words text-sm font-medium">{l.designation}</p>
                      <p className="text-xs text-muted-foreground">
                        {[dimensions(l), l.typeCarton, l.typeMachine].filter(Boolean).join(" · ") || "—"}
                        {l.origine && (
                          <>
                            {" · "}Recommande de{" "}
                            <Link href={`/app/commandes/${l.origine.id}`} className="font-mono text-primary hover:underline">
                              {l.origine.numeroCommande}
                            </Link>
                          </>
                        )}
                      </p>
                      <ul className="flex flex-wrap gap-1.5 pt-1">
                        {l.fichiers.map((f) => (
                          <li key={f.id}>
                            <button
                              type="button"
                              onClick={() => telecharger(l.commandeId, f.id)}
                              className="inline-flex max-w-[260px] items-center gap-1.5 rounded-md border px-2 py-1 text-xs hover:bg-muted"
                              title={`Télécharger ${f.nom} — déposé le ${formatDate(f.deposeLe)}`}
                            >
                              <Download className="h-3 w-3 shrink-0" />
                              <span className="truncate">{f.nom}</span>
                              <span className="shrink-0 text-muted-foreground">{TYPE_COURT[f.type] ?? f.type}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                    {peutRecommander && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="self-start"
                        disabled={!l.recommandable}
                        title={l.recommandable ? undefined : "Aucun tracé client ou converti : recommande impossible"}
                        onClick={() => setARecommander(l)}
                      >
                        <Repeat className="h-4 w-4" />
                        Recommander
                      </Button>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <RecommanderDialog
        commande={
          aRecommander
            ? { id: aRecommander.commandeId, numero: aRecommander.numeroCommande, designation: aRecommander.designation }
            : null
        }
        onClose={() => setARecommander(null)}
      />
    </div>
  );
}
