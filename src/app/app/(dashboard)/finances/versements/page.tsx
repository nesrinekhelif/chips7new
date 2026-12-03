"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowLeft, ChevronLeft, ChevronRight, Plus, Search, Wallet, X } from "lucide-react";
import { cn, formatDA, formatDate } from "@/lib/utils";
import { MODES } from "@/lib/modes";
import { LienImpression, cheminImpression } from "@/components/impression/lien-impression";
import { TYPE_VERSEMENT_LABELS } from "@/components/commandes/finance-panel";
import { ClientCombobox, type ClientOption } from "@/components/finances/client-combobox";

// Liste de tous les encaissements clients — GET /api/finances/versements (filtres côté serveur, paginés).

const selectClass = "flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm";

interface LigneVersement {
  id: number;
  numeroRecu: string | null;
  type: string;
  dateVersement: string;
  montant: number;
  mode: string | null;
  reference: string | null;
  note: string | null;
  saisiPar: string | null;
  annule: boolean;
  annuleMotif: string | null;
  client: { id: number; nom: string };
  affecte: number;
  commandes: { id: number; numeroCommande: string }[];
}

interface Reponse {
  versements: LigneVersement[];
  total: number;
  page: number;
  pages: number;
  totaux: { versement: number; avoir: number; remboursement: number; net: number };
}

// clientId : liste client avec recherche, ou arrivée depuis la balance âgée (?clientId=<id>)
const FILTRES_VIDES = { q: "", type: "", mode: "", statut: "", du: "", au: "", clientId: "" };
type Filtres = typeof FILTRES_VIDES;

export default function VersementsPage() {
  const [filtres, setFiltres] = useState<Filtres>(FILTRES_VIDES);
  // Premier chargement après lecture de l'URL
  const [pret, setPret] = useState(false);
  const [clients, setClients] = useState<ClientOption[]>([]);
  // Recherche texte appliquée après une courte pause de frappe
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Reponse | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Tout changement de filtre ramène à la première page
  const filtrer = useCallback((modif: Partial<Filtres>) => {
    setFiltres((f) => {
      const suivant = { ...f, ...modif };
      return Object.entries(suivant).every(([k, v]) => f[k as keyof Filtres] === v) ? f : suivant;
    });
    setPage(1);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => filtrer({ q }), 300);
    return () => clearTimeout(t);
  }, [q, filtrer]);

  const charger = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page) });
    for (const [k, v] of Object.entries(filtres)) if (v) params.set(k, v);
    try {
      const res = await fetch(`/api/finances/versements?${params}`);
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        setErreur(d?.error || "Impossible de charger les versements");
      } else {
        setErreur(null);
        setData(d as Reponse);
      }
    } catch {
      setErreur("Serveur injoignable");
    }
    setLoading(false);
  }, [filtres, page]);

  useEffect(() => {
    fetch("/api/clients")
      .then((r) => r.json())
      .then((d) => setClients(Array.isArray(d) ? d : []))
      .catch(() => setClients([]));
    const clientId = new URLSearchParams(window.location.search).get("clientId");
    if (clientId) setFiltres((f) => ({ ...f, clientId }));
    setPret(true);
  }, []);

  useEffect(() => {
    if (pret) charger();
  }, [charger, pret]);

  const maj = (cle: keyof Filtres) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    filtrer({ [cle]: e.target.value });
  const actifs = Object.values(filtres).some(Boolean);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/app/finances" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3 w-3" /> Finances
          </Link>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Wallet className="h-6 w-6 text-primary" />
            Versements clients
          </h1>
          <p className="text-sm text-muted-foreground">Versements, avoirs et remboursements de tous les clients</p>
        </div>
        <Button asChild>
          <Link href="/app/finances/versements/nouveau">
            <Plus className="h-4 w-4" />
            Nouveau versement
          </Link>
        </Button>
      </div>

      {/* Totaux des lignes filtrées (hors annulées) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Total label="Versements" valeur={data?.totaux.versement} className="text-green-600" />
        <Total label="Avoirs" valeur={data?.totaux.avoir} className="text-amber-600" />
        <Total label="Remboursements" valeur={data?.totaux.remboursement} className="text-blue-600" />
        <Total label="Net encaissé + avoirs" valeur={data?.totaux.net} />
      </div>

      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Rechercher par n° reçu, référence, note…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="pl-10"
              />
            </div>
            <ClientCombobox
              clients={clients}
              value={Number(filtres.clientId) || null}
              onChange={(id) => filtrer({ clientId: id ? String(id) : "" })}
              placeholder="Tous les clients — rechercher (nom, téléphone)…"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <Champ label="Type">
              <select className={selectClass} value={filtres.type} onChange={maj("type")}>
                <option value="">Tous</option>
                {Object.entries(TYPE_VERSEMENT_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </Champ>
            <Champ label="Mode">
              <select className={selectClass} value={filtres.mode} onChange={maj("mode")}>
                <option value="">Tous</option>
                {MODES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </Champ>
            <Champ label="Statut">
              <select className={selectClass} value={filtres.statut} onChange={maj("statut")}>
                <option value="">Tous</option>
                <option value="actif">Actifs</option>
                <option value="annule">Annulés</option>
              </select>
            </Champ>
            <Champ label="Du">
              <Input type="date" value={filtres.du} onChange={maj("du")} />
            </Champ>
            <Champ label="Au">
              <Input type="date" value={filtres.au} onChange={maj("au")} />
            </Champ>
            <div className="flex items-end">
              <Button
                variant="outline"
                className="h-11 w-full"
                disabled={!actifs && !q}
                onClick={() => {
                  setQ("");
                  filtrer(FILTRES_VIDES);
                }}
              >
                <X className="h-4 w-4" />
                Réinitialiser
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>N° reçu</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="hidden md:table-cell">Mode</TableHead>
                <TableHead className="hidden lg:table-cell">Commandes</TableHead>
                <TableHead className="text-right">Montant</TableHead>
                <TableHead className="w-px" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {erreur ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-8 text-center text-destructive">{erreur}</TableCell>
                </TableRow>
              ) : !data ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">Chargement…</TableCell>
                </TableRow>
              ) : data.versements.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                    {actifs ? "Aucun versement ne correspond aux filtres." : "Aucun versement enregistré."}
                  </TableCell>
                </TableRow>
              ) : (
                data.versements.map((v) => (
                  <TableRow key={v.id} className={cn(v.annule && "text-muted-foreground", loading && "opacity-60")}>
                    <TableCell className="whitespace-nowrap font-mono text-xs">
                      <Link href={`/app/finances/versements/${v.id}`} className={cn("text-primary hover:underline", v.annule && "line-through")}>
                        {v.numeroRecu || `#${v.id}`}
                      </Link>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs">{formatDate(v.dateVersement)}</TableCell>
                    <TableCell className="font-medium">{v.client.nom}</TableCell>
                    <TableCell className="text-xs">
                      <span className="inline-flex flex-wrap items-center gap-1">
                        {TYPE_VERSEMENT_LABELS[v.type] ?? v.type}
                        {v.annule && <Badge variant="danger">Annulé</Badge>}
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-xs md:table-cell">
                      {v.mode || "—"}
                      {v.reference && <span className="block text-[11px] text-muted-foreground">{v.reference}</span>}
                    </TableCell>
                    <TableCell className="hidden font-mono text-xs lg:table-cell">
                      {v.commandes.length === 0 ? (
                        <span className="text-muted-foreground">Non affecté</span>
                      ) : (
                        <div className="flex flex-wrap gap-x-2">
                          {v.commandes.map((c) => (
                            <Link key={c.id} href={`/app/commandes/${c.id}`} className="text-primary hover:underline">
                              {c.numeroCommande}
                            </Link>
                          ))}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right font-mono text-xs">
                      <span className={cn(v.annule ? "line-through" : v.type === "versement" && "text-green-600")}>
                        {formatDA(v.montant)}
                      </span>
                    </TableCell>
                    <TableCell className="py-1">
                      <div className="flex justify-end gap-1">
                        {v.numeroRecu && !v.annule && (
                          <LienImpression href={cheminImpression.recu(v.id)} titre={`Imprimer le reçu ${v.numeroRecu}`}>
                            Reçu
                          </LienImpression>
                        )}
                        <Button asChild size="sm" variant="outline" className="h-8">
                          <Link href={`/app/finances/versements/${v.id}`}>Détail</Link>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {data && data.pages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <p className="text-muted-foreground">
            {data.total} versement{data.total > 1 ? "s" : ""} — page {data.page} / {data.pages}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft className="h-4 w-4" /> Précédente
            </Button>
            <Button variant="outline" size="sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>
              Suivante <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Champ({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

function Total({ label, valeur, className }: { label: string; valeur: number | undefined; className?: string }) {
  return (
    <Card className="cmyk-border-top">
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn("text-xl font-bold", className)}>{valeur === undefined ? "…" : formatDA(valeur, 0)}</p>
      </CardContent>
    </Card>
  );
}
