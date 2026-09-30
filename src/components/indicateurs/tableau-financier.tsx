"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BadgeFinancier } from "@/components/commandes/finance-panel";
import { STATUT_BADGE, cn, formatDA, formatDate, formatNumber } from "@/lib/utils";
import { LISTE_STATUTS_FINANCIERS, STATUTS_FINANCIERS } from "@/lib/finance-statut";
import { FILTRE_OUVERTES, type ReponseTableauFinance } from "@/lib/indicateurs";

const TOUTES = "";
/** Statuts proposés au filtre (les commandes annulées sont exclues du tableau). */
const STATUTS_FILTRE = LISTE_STATUTS_FINANCIERS.filter((s) => s !== STATUTS_FINANCIERS.ANNULEE);
const PAR_PAGE = 200;
const SELECT = "h-11 rounded-md border border-input bg-background px-3 text-sm";

/** Tableau de bord financier (§6.2) : GET /api/finances/tableau-de-bord. */
export function TableauFinancier() {
  const [statut, setStatut] = useState(FILTRE_OUVERTES);
  const [client, setClient] = useState("");
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const [data, setData] = useState<ReponseTableauFinance | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [limite, setLimite] = useState(PAR_PAGE);

  // Recherche différée pendant la frappe
  useEffect(() => {
    const t = setTimeout(() => setQ(saisie.trim()), 300);
    return () => clearTimeout(t);
  }, [saisie]);

  useEffect(() => {
    let actif = true;
    const params = new URLSearchParams();
    if (statut) params.set("statut", statut);
    if (client) params.set("client", client);
    if (q) params.set("q", q);
    setChargement(true);
    fetch(`/api/finances/tableau-de-bord?${params}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!actif) return;
        if (!res.ok) {
          setErreur(json?.error || "Impossible de charger le tableau de bord financier");
          setData(null);
        } else {
          setErreur(null);
          setData(json);
          setLimite(PAR_PAGE);
        }
      })
      .catch(() => actif && setErreur("Impossible de charger le tableau de bord financier"))
      .finally(() => actif && setChargement(false));
    return () => {
      actif = false;
    };
  }, [statut, client, q]);

  const lignes = data?.lignes ?? [];
  const t = data?.totaux;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tableau de bord financier</CardTitle>
        <CardDescription>
          Commandes non annulées : devis accepté, acompte attendu, versé, solde dû, statut financier et facture
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Filtres */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Rechercher par n° commande, client, n° facture…"
              value={saisie}
              onChange={(e) => setSaisie(e.target.value)}
              className="pl-10"
            />
          </div>
          <select value={statut} onChange={(e) => setStatut(e.target.value)} className={SELECT} aria-label="Statut financier">
            <option value={FILTRE_OUVERTES}>Hors clôturées</option>
            <option value={TOUTES}>Tous les statuts</option>
            {STATUTS_FILTRE.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={client}
            onChange={(e) => setClient(e.target.value)}
            className={`${SELECT} max-w-full sm:max-w-[240px]`}
            aria-label="Client"
          >
            <option value="">Tous les clients</option>
            {(data?.clients ?? []).map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.nom}
              </option>
            ))}
          </select>
        </div>

        {/* Totaux (commandes filtrées) */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Total label="Commandes" valeur={t ? formatNumber(t.nb) : "—"} />
          <Total label="Devis acceptés" valeur={t ? formatDA(t.devisTtc, 0) : "—"} />
          <Total label="Acomptes attendus" valeur={t ? formatDA(t.acompteAttendu, 0) : "—"} />
          <Total label="Versé" valeur={t ? formatDA(t.verse, 0) : "—"} />
          <Total label="Solde dû" valeur={t ? formatDA(t.soldeDu, 0) : "—"} fort />
        </div>

        <div className="rounded-md border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Commande</TableHead>
                <TableHead>Client</TableHead>
                <TableHead className="hidden md:table-cell">Statut</TableHead>
                <TableHead className="hidden lg:table-cell text-right">Devis accepté</TableHead>
                <TableHead className="hidden xl:table-cell text-right">Acompte attendu</TableHead>
                <TableHead className="hidden sm:table-cell text-right">Versé</TableHead>
                <TableHead className="text-right">Solde dû</TableHead>
                <TableHead className="hidden sm:table-cell">Statut financier</TableHead>
                <TableHead className="hidden lg:table-cell">Facture</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {chargement && !data ? (
                <Message colSpan={9}>Chargement…</Message>
              ) : erreur ? (
                <Message colSpan={9} className="text-destructive">{erreur}</Message>
              ) : lignes.length === 0 ? (
                <Message colSpan={9}>Aucune commande trouvée.</Message>
              ) : (
                lignes.slice(0, limite).map((l) => (
                  <TableRow key={l.commandeId} className={chargement ? "opacity-60" : undefined}>
                    <TableCell className="font-mono text-xs font-medium">
                      <Link href={`/app/commandes/${l.commandeId}`} className="text-primary hover:underline">
                        {l.numeroCommande}
                      </Link>
                      <p className="font-sans text-[10px] font-normal text-muted-foreground">{formatDate(l.dateCommande)}</p>
                    </TableCell>
                    <TableCell className="max-w-[180px] truncate">{l.clientNom || "—"}</TableCell>
                    <TableCell className="hidden md:table-cell">
                      <Badge className={`${STATUT_BADGE[l.statut] || "badge-neutral"} whitespace-nowrap`}>{l.statut}</Badge>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell text-right font-mono text-xs">
                      {l.devisTtc === null ? "—" : formatDA(l.devisTtc, 0)}
                    </TableCell>
                    <TableCell className="hidden xl:table-cell text-right font-mono text-xs">
                      {l.acompteAttendu > 0 ? formatDA(l.acompteAttendu, 0) : "—"}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell text-right font-mono text-xs">{formatDA(l.verse, 0)}</TableCell>
                    <TableCell className={`text-right font-mono text-xs ${l.soldeDu > 0 ? "font-semibold text-destructive" : ""}`}>
                      {formatDA(l.soldeDu, 0)}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <BadgeFinancier statut={l.statutFinancier} />
                    </TableCell>
                    <TableCell className="hidden lg:table-cell font-mono text-xs">
                      {l.facture ?? (l.avecFacture ? <span className="font-sans text-muted-foreground">À émettre</span> : <span className="font-sans text-muted-foreground">Sans facture</span>)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
        {lignes.length > limite && (
          <div className="flex items-center justify-center gap-3 text-sm text-muted-foreground">
            <span>
              {formatNumber(limite)} sur {formatNumber(lignes.length)} commandes affichées
            </span>
            <Button variant="outline" size="sm" onClick={() => setLimite((x) => x + PAR_PAGE)}>
              Afficher plus
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Total({ label, valeur, fort }: { label: string; valeur: string; fort?: boolean }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`mt-0.5 font-bold tabular-nums ${fort ? "text-lg text-destructive" : "text-base"}`}>{valeur}</p>
    </div>
  );
}

function Message({ colSpan, className, children }: { colSpan: number; className?: string; children: React.ReactNode }) {
  return (
    <TableRow>
      <TableCell colSpan={colSpan} className={cn("py-8 text-center text-muted-foreground", className)}>
        {children}
      </TableCell>
    </TableRow>
  );
}
