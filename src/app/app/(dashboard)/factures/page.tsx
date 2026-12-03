"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Receipt, Search } from "lucide-react";
import { cn, formatDA, formatDate } from "@/lib/utils";
import { LienImpression, cheminImpression } from "@/components/impression/lien-impression";
import { ActionDialog, type ActionProposee } from "@/components/commandes/action-dialog";
import type { FactureDTO } from "@/lib/factures";

/** Réponse de GET /api/factures. */
interface CommandeAFacturer {
  id: number;
  numeroCommande: string;
  nomFichier: string;
  clientNom: string | null;
  statut: string;
  dateCommande: string;
  prix: number;
  reste: number;
  blNumero: string | null;
  /** Action « Émettre la facture » (commande soldée). */
  emission: ActionProposee;
}

type FactureListe = FactureDTO & {
  commandeId: number;
  numeroCommande: string;
  /** Commandes de la facture (plusieurs pour une facture groupée). */
  commandes: { id: number; numeroCommande: string }[];
  clientNom: string | null;
};

type Onglet = "a_facturer" | "emises";

export default function FacturesPage() {
  const [aFacturer, setAFacturer] = useState<CommandeAFacturer[]>([]);
  const [factures, setFactures] = useState<FactureListe[]>([]);
  const [loading, setLoading] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [onglet, setOnglet] = useState<Onglet>("emises");
  const [search, setSearch] = useState("");
  const [emission, setEmission] = useState<CommandeAFacturer | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/factures");
    const data = await res.json().catch(() => null);
    if (!res.ok) setErreur(data?.error || "Impossible de charger les factures");
    setAFacturer(Array.isArray(data?.aFacturer) ? data.aFacturer : []);
    setFactures(Array.isArray(data?.factures) ? data.factures : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const q = search.trim().toLowerCase();
  const correspond = useCallback(
    (...champs: (string | null)[]) => !q || champs.some((c) => (c || "").toLowerCase().includes(q)),
    [q]
  );

  const commandesFiltrees = useMemo(
    () =>
      aFacturer.filter((c) => correspond(c.numeroCommande, c.clientNom, c.nomFichier, c.blNumero)),
    [aFacturer, correspond]
  );
  const facturesFiltrees = useMemo(
    () => factures.filter((f) => correspond(f.numero, f.numeroCommande, f.clientNom, f.blNumero)),
    [factures, correspond]
  );

  const actives = factures.filter((f) => f.actif);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <Receipt className="h-6 w-6 text-primary" />
          Factures
        </h1>
        <p className="text-sm text-muted-foreground">
          Commandes soldées à facturer, et factures émises (PDF)
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button type="button" className="text-left" onClick={() => setOnglet("a_facturer")}>
          <Card className={cn("cmyk-border-top transition-colors", onglet === "a_facturer" && "border-primary")}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Soldées, à facturer</p>
              <p className="text-2xl font-bold">{aFacturer.length}</p>
            </CardContent>
          </Card>
        </button>
        <button type="button" className="text-left" onClick={() => setOnglet("emises")}>
          <Card className={cn("cmyk-border-top transition-colors", onglet === "emises" && "border-primary")}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Factures actives</p>
              <p className="text-2xl font-bold">{actives.length}</p>
              <p className="text-xs text-muted-foreground">{formatDA(actives.reduce((s, f) => s + f.montantTtc, 0))} TTC</p>
            </CardContent>
          </Card>
        </button>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="flex rounded-md border p-0.5">
            {(
              [
                ["emises", `Factures émises (${factures.length})`],
                ["a_facturer", `À facturer (${aFacturer.length})`],
              ] as const
            ).map(([id, label]) => (
              <Button key={id} size="sm" variant={onglet === id ? "default" : "ghost"} className="h-8" onClick={() => setOnglet(id)}>
                {label}
              </Button>
            ))}
          </div>
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={onglet === "emises" ? "Rechercher par n° facture, commande, client, BL…" : "Rechercher par n° commande, client, BL…"}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {onglet === "a_facturer" ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Commande</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead className="hidden md:table-cell">Statut</TableHead>
                  <TableHead className="hidden md:table-cell">BL</TableHead>
                  <TableHead className="text-right">Montant</TableHead>
                  <TableHead>Facturation</TableHead>
                  <TableHead className="w-px" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <LigneMessage>Chargement…</LigneMessage>
                ) : erreur ? (
                  <LigneMessage className="text-destructive">{erreur}</LigneMessage>
                ) : commandesFiltrees.length === 0 ? (
                  <LigneMessage>Aucune commande soldée à facturer.</LigneMessage>
                ) : (
                  commandesFiltrees.map((c) => {
                    const manquantes = c.emission.conditions.filter((x) => !x.ok);
                    return (
                      <TableRow key={c.id}>
                        <TableCell>
                          <Link href={`/app/commandes/${c.id}`} className="font-mono text-xs font-medium text-primary hover:underline">
                            {c.numeroCommande}
                          </Link>
                          <p className="max-w-[220px] truncate text-xs text-muted-foreground">{c.nomFichier}</p>
                        </TableCell>
                        <TableCell>{c.clientNom || "—"}</TableCell>
                        <TableCell className="hidden md:table-cell">
                          <Badge variant="neutral" className="text-[10px]">{c.statut}</Badge>
                        </TableCell>
                        <TableCell className="hidden font-mono text-xs md:table-cell">{c.blNumero || "—"}</TableCell>
                        <TableCell className="text-right font-medium">{formatDA(c.prix)}</TableCell>
                        <TableCell className="text-xs">
                          {manquantes.length === 0 ? (
                            <Badge className="bg-green-100 text-green-800">Prête</Badge>
                          ) : (
                            <span className="text-amber-700" title={manquantes.map((x) => x.label).join(", ")}>
                              {manquantes[0].label}
                              {manquantes.length > 1 ? ` (+${manquantes.length - 1})` : ""}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end">
                            <Button
                              size="sm"
                              className="h-8"
                              variant={manquantes.length === 0 ? "default" : "outline"}
                              disabled={!c.emission.autorise}
                              title={c.emission.autorise ? undefined : `Réservé à : ${c.emission.roles.join(", ")}`}
                              onClick={() => setEmission(c)}
                            >
                              Émettre la facture
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>N° facture</TableHead>
                  <TableHead>Commande</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead className="hidden md:table-cell">Émise le</TableHead>
                  <TableHead className="hidden text-right lg:table-cell">HT</TableHead>
                  <TableHead className="hidden text-right lg:table-cell">TVA</TableHead>
                  <TableHead className="text-right">TTC</TableHead>
                  <TableHead>État</TableHead>
                  <TableHead className="w-px" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <LigneMessage colSpan={9}>Chargement…</LigneMessage>
                ) : erreur ? (
                  <LigneMessage colSpan={9} className="text-destructive">{erreur}</LigneMessage>
                ) : facturesFiltrees.length === 0 ? (
                  <LigneMessage colSpan={9}>Aucune facture émise.</LigneMessage>
                ) : (
                  facturesFiltrees.map((f) => (
                    <TableRow key={f.id} className={f.actif ? undefined : "opacity-60"}>
                      <TableCell className="font-mono text-xs font-medium">{f.numero}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-x-2">
                          {(f.commandes ?? [{ id: f.commandeId, numeroCommande: f.numeroCommande }]).map((c) => (
                            <Link
                              key={c.id}
                              href={`/app/commandes/${c.id}`}
                              className="font-mono text-xs font-medium text-primary underline-offset-2 hover:underline"
                              title={`Ouvrir la commande ${c.numeroCommande}`}
                            >
                              {c.numeroCommande}
                            </Link>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell>{f.clientNom || "—"}</TableCell>
                      <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                        {formatDate(f.dateEmission)}
                        {f.emisPar ? ` · ${f.emisPar}` : ""}
                      </TableCell>
                      <TableCell className="hidden text-right lg:table-cell">{formatDA(f.montantHt)}</TableCell>
                      <TableCell className="hidden text-right text-xs lg:table-cell">
                        {formatDA(f.montantTva)} <span className="text-muted-foreground">({f.tauxTva} %)</span>
                      </TableCell>
                      <TableCell className="text-right font-medium">{formatDA(f.montantTtc)}</TableCell>
                      <TableCell>
                        {f.actif ? (
                          <Badge className="bg-green-100 text-green-800">Active</Badge>
                        ) : (
                          <span title={f.motifAnnulation ?? undefined}>
                            <Badge variant="neutral">Annulée</Badge>
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end">
                          <LienImpression href={cheminImpression.facture(f.id)} titre={`Ouvrir ${f.numero} en PDF (imprimer ou enregistrer)`}>
                            PDF
                          </LienImpression>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {emission && (
        <ActionDialog
          commandeId={emission.id}
          action={emission.emission}
          onClose={() => setEmission(null)}
          onDone={() => {
            setEmission(null);
            setOnglet("emises");
            load();
          }}
        />
      )}
    </div>
  );
}

function LigneMessage({ children, colSpan = 7, className }: { children: React.ReactNode; colSpan?: number; className?: string }) {
  return (
    <TableRow>
      <TableCell colSpan={colSpan} className={cn("py-8 text-center text-muted-foreground", className)}>
        {children}
      </TableCell>
    </TableRow>
  );
}
