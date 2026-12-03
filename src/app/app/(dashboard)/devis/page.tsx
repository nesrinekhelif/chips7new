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
import { Pencil, Plus, Search } from "lucide-react";
import { cn, formatDA, formatDate } from "@/lib/utils";
import { DEVIS_BADGE } from "@/components/commandes/devis-panel";
import { StatutDevisSelect } from "@/components/devis/statut-devis-select";
import { DEVIS, STATUTS_DEVIS, numeroDevisDeCommande } from "@/lib/devis";
import { auStadeDevis } from "@/lib/workflow";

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

/** Ligne de GET /api/commandes (champs utiles ici) */
interface DossierListe {
  id: number;
  numero_commande: string;
  client_nom: string | null;
  statut: string;
  origine: string;
  date_commande: string;
  date_confirmation: string | null;
}

/** Ligne affichée : une version de devis, ou un dossier dont le devis n'est pas encore saisi. */
type Ligne = DevisListe & { cle: string; commandeConfirmee: boolean };

const REMPLACE: string = DEVIS.REMPLACE;
/** Dossier créé dont le devis n'a pas encore de ligne enregistrée. */
const A_CHIFFRER = "À chiffrer";
/** Filtre par défaut : versions en cours (les versions remplacées sont masquées). */
const EN_COURS = "en_cours";
const TOUS = "all";

export default function DevisPage() {
  const [lignes, setLignes] = useState<Ligne[]>([]);
  const [search, setSearch] = useState("");
  const [statutFilter, setStatutFilter] = useState(EN_COURS);
  const [loading, setLoading] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [devisRes, cmdRes] = await Promise.all([fetch("/api/devis"), fetch("/api/commandes")]);
    const devis = await devisRes.json().catch(() => null);
    const dossiers = await cmdRes.json().catch(() => null);
    if (!devisRes.ok) setErreur(devis?.error || "Impossible de charger les devis");

    const liste: DevisListe[] = Array.isArray(devis) ? devis : [];
    const parId = new Map<number, DossierListe>(
      (Array.isArray(dossiers) ? (dossiers as DossierListe[]) : []).map((c) => [c.id, c])
    );
    const confirme = (id: number | null) => {
      const c = id ? parId.get(id) : undefined;
      return !!c && !auStadeDevis({ statut: c.statut, dateConfirmation: c.date_confirmation, origine: c.origine });
    };
    const avecDevis = new Set(liste.filter((d) => d.statut !== REMPLACE).map((d) => d.commandeId));

    // Dossiers au stade devis sans version enregistrée : à chiffrer
    const aChiffrer: Ligne[] = [...parId.values()]
      .filter((c) => !avecDevis.has(c.id) && auStadeDevis({ statut: c.statut, dateConfirmation: c.date_confirmation, origine: c.origine }))
      .map((c) => ({
        cle: `c-${c.id}`,
        id: 0,
        numeroDevis: numeroDevisDeCommande(c.numero_commande),
        version: 1,
        statut: A_CHIFFRER,
        montant: 0,
        montantHt: 0,
        montantTtc: 0,
        commandeId: c.id,
        numeroCommande: c.numero_commande,
        clientNom: c.client_nom,
        dateCreation: c.date_commande,
        dateValidationGerant: null,
        dateEnvoi: null,
        dateValidationClient: null,
        estimationPreliminaire: false,
        commandeConfirmee: false,
      }));

    setLignes([
      ...aChiffrer,
      ...liste.map((d) => ({ ...d, cle: `d-${d.id}`, commandeConfirmee: confirme(d.commandeId) })),
    ]);
    setLoading(false);
  }, []);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lignes.filter((d) => {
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
  }, [lignes, search, statutFilter]);

  // Compteurs par statut (hors versions remplacées)
  const kpis = [A_CHIFFRER, ...STATUTS_DEVIS.filter((s) => s !== REMPLACE)].map((s) => {
    const liste = lignes.filter((d) => d.statut === s);
    return { statut: s, count: liste.length, total: liste.reduce((sum, d) => sum + Number(d.montant || 0), 0) };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Devis</h1>
          <p className="text-sm text-muted-foreground">
            Changez le statut directement dans la liste. Accepté : le devis devient une commande.
          </p>
        </div>
        <Button asChild>
          <Link href="/app/devis/nouveau">
            <Plus className="h-4 w-4" />
            Nouveau devis
          </Link>
        </Button>
      </div>

      {/* Compteurs par statut (cliquables = filtre) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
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
              placeholder="Rechercher par n° devis, n° dossier, client…"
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
            {[A_CHIFFRER, ...STATUTS_DEVIS].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </CardContent>
      </Card>

      {/* Liste : « Gérer » ouvre la page du devis (onglets Devis et Commande) */}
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
                <TableHead className="w-px" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={11} className="text-center text-muted-foreground py-8">Chargement…</TableCell>
                </TableRow>
              ) : erreur ? (
                <TableRow>
                  <TableCell colSpan={11} className="text-center text-destructive py-8">{erreur}</TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={11} className="text-center text-muted-foreground py-8">Aucun devis trouvé.</TableCell>
                </TableRow>
              ) : (
                filtered.map((d) => (
                  <TableRow key={d.cle} className={d.statut === REMPLACE ? "opacity-60" : undefined}>
                    <TableCell className="font-mono text-xs font-medium">
                      {d.numeroDevis}
                      {d.estimationPreliminaire && (
                        <p className="font-sans text-[10px] font-normal text-amber-700">Estimation préliminaire</p>
                      )}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell text-center text-xs">v{d.version}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {/* Le dossier n'est une commande qu'une fois le devis accepté */}
                      {d.commandeConfirmee ? (
                        <Link href={`/app/commandes/${d.commandeId}`} className="text-primary hover:underline">
                          {d.numeroCommande || `#${d.commandeId}`}
                        </Link>
                      ) : (
                        <span className="font-sans text-muted-foreground">
                          {d.commandeId ? "Pas encore" : "Sans commande"}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>{d.clientNom || "—"}</TableCell>
                    <TableCell>
                      {/* Version en cours : statut modifiable directement ; sinon simple badge */}
                      {d.id > 0 && d.statut !== REMPLACE ? (
                        <StatutDevisSelect devisId={d.id} statut={d.statut} onChange={load} />
                      ) : (
                        <Badge className={DEVIS_BADGE[d.statut] || "badge-neutral"}>{d.statut}</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">{formatDA(d.montant, 0)}</TableCell>
                    <TableCell className="hidden md:table-cell text-xs text-muted-foreground">{formatDate(d.dateCreation)}</TableCell>
                    <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">{formatDate(d.dateValidationGerant)}</TableCell>
                    <TableCell className="hidden md:table-cell text-xs text-muted-foreground">{formatDate(d.dateEnvoi)}</TableCell>
                    <TableCell className="hidden lg:table-cell text-xs text-muted-foreground">{formatDate(d.dateValidationClient)}</TableCell>
                    <TableCell>
                      {d.commandeId && d.statut !== REMPLACE && (
                        <Button size="sm" variant="outline" asChild>
                          <Link href={`/app/devis/${d.commandeId}`}>
                            <Pencil className="h-3.5 w-3.5" />
                            Gérer
                          </Link>
                        </Button>
                      )}
                    </TableCell>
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
