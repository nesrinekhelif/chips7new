"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Search, X } from "lucide-react";
import { cn, formatDA } from "@/lib/utils";
import type { CreanceRow } from "@/types";

// Balance âgée des clients (lib/finances `creances`), filtrée et triée côté navigateur.

const selectClass = "flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm";
const EPS = 0.004;

const SITUATIONS = {
  tous: "Toutes les situations",
  debiteurs: "Clients débiteurs",
  crediteurs: "Clients créditeurs",
  soldes: "Clients soldés",
} as const;

const RETARDS = {
  tous: "Toute ancienneté",
  "30": "Retard > 30 j",
  "60": "Retard > 60 j",
  "90": "Retard > 90 j",
} as const;

const TRIS = {
  balance: "Balance décroissante",
  nom: "Nom du client",
  anciennete: "Créance la plus ancienne",
  retard: "Montant > 90 j",
} as const;

type Situation = keyof typeof SITUATIONS;
type Retard = keyof typeof RETARDS;
type Tri = keyof typeof TRIS;

/** Montant en retard au-delà du seuil (tranches de 30 jours). */
function enRetard(l: CreanceRow, seuil: Retard): number {
  if (seuil === "30") return l.t2 + l.t3 + l.t4;
  if (seuil === "60") return l.t3 + l.t4;
  if (seuil === "90") return l.t4;
  return 0;
}

export function BalanceAgee({ lignes }: { lignes: CreanceRow[] }) {
  const [q, setQ] = useState("");
  const [situation, setSituation] = useState<Situation>("tous");
  const [retard, setRetard] = useState<Retard>("tous");
  const [tri, setTri] = useState<Tri>("balance");

  const filtrees = useMemo(() => {
    const recherche = q.trim().toLowerCase();
    const res = lignes.filter((l) => {
      if (recherche && !l.nom.toLowerCase().includes(recherche) && !(l.telephone || "").includes(recherche)) return false;
      if (situation === "debiteurs" && l.balance <= EPS) return false;
      if (situation === "crediteurs" && l.balance >= -EPS) return false;
      if (situation === "soldes" && Math.abs(l.balance) > EPS) return false;
      if (retard !== "tous" && enRetard(l, retard) <= EPS) return false;
      return true;
    });
    return res.sort((a, b) => {
      if (tri === "nom") return a.nom.localeCompare(b.nom, "fr");
      if (tri === "anciennete") return (b.plusAncienne ?? -1) - (a.plusAncienne ?? -1);
      if (tri === "retard") return b.t4 - a.t4;
      return b.balance - a.balance;
    });
  }, [lignes, q, situation, retard, tri]);

  const totaux = useMemo(() => {
    const s = (f: (l: CreanceRow) => number) => filtrees.reduce((t, l) => t + f(l), 0);
    return {
      facture: s((l) => l.facture),
      verse: s((l) => l.verse),
      avoirs: s((l) => l.avoirs),
      balance: s((l) => l.balance),
      t1: s((l) => l.t1),
      t2: s((l) => l.t2),
      t3: s((l) => l.t3),
      t4: s((l) => l.t4),
    };
  }, [filtrees]);

  const modifie = q !== "" || situation !== "tous" || retard !== "tous" || tri !== "balance";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Balance âgée des clients</CardTitle>
        <CardDescription>
          Vieillissement des créances par tranche de 30 jours — {filtrees.length} client{filtrees.length > 1 ? "s" : ""} sur{" "}
          {lignes.length}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 px-4 pb-4">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Rechercher un client (nom, téléphone)…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-10" />
          </div>
          <select className={selectClass} value={situation} onChange={(e) => setSituation(e.target.value as Situation)} aria-label="Situation">
            {Object.entries(SITUATIONS).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
          <select className={selectClass} value={retard} onChange={(e) => setRetard(e.target.value as Retard)} aria-label="Ancienneté">
            {Object.entries(RETARDS).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
          <div className="flex gap-2">
            <select className={selectClass} value={tri} onChange={(e) => setTri(e.target.value as Tri)} aria-label="Tri">
              {Object.entries(TRIS).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
            {modifie && (
              <Button
                variant="outline"
                className="h-11 shrink-0 px-3"
                title="Réinitialiser les filtres"
                onClick={() => {
                  setQ("");
                  setSituation("tous");
                  setRetard("tous");
                  setTri("balance");
                }}
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      </CardContent>
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Client</TableHead>
              <TableHead className="text-right">Facturé</TableHead>
              <TableHead className="text-right">Versé</TableHead>
              <TableHead className="text-right">Avoirs</TableHead>
              <TableHead className="text-right">Balance</TableHead>
              <TableHead className="text-right">0-30j</TableHead>
              <TableHead className="text-right">31-60j</TableHead>
              <TableHead className="text-right">61-90j</TableHead>
              <TableHead className="text-right">&gt;90j</TableHead>
              <TableHead className="w-px" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtrees.map((l) => (
              <TableRow key={l.id}>
                <TableCell>
                  <p className="font-medium">{l.nom}</p>
                  <p className="text-xs text-muted-foreground">
                    {l.telephone || ""}
                    {l.nbOuvertes > 0 && ` · ${l.nbOuvertes} commande${l.nbOuvertes > 1 ? "s" : ""} ouverte${l.nbOuvertes > 1 ? "s" : ""}`}
                  </p>
                </TableCell>
                <TableCell className="text-right font-mono text-xs">{formatDA(l.facture, 0)}</TableCell>
                <TableCell className="text-right font-mono text-xs text-green-600">{formatDA(l.verse, 0)}</TableCell>
                <TableCell className="text-right font-mono text-xs text-amber-600">{formatDA(l.avoirs, 0)}</TableCell>
                <TableCell className="text-right font-mono text-xs">
                  <span className={l.balance > 0 ? "text-destructive font-semibold" : l.balance < 0 ? "text-blue-600 font-semibold" : "text-muted-foreground"}>
                    {formatDA(l.balance, 0)}
                  </span>
                </TableCell>
                <TableCell className="text-right font-mono text-xs">{formatDA(l.t1, 0)}</TableCell>
                <TableCell className="text-right font-mono text-xs">{formatDA(l.t2, 0)}</TableCell>
                <TableCell className="text-right font-mono text-xs">{formatDA(l.t3, 0)}</TableCell>
                <TableCell className="text-right font-mono text-xs">
                  {l.t4 > 0 ? <span className="text-destructive font-semibold">{formatDA(l.t4, 0)}</span> : "—"}
                </TableCell>
                <TableCell className="py-1">
                  <div className="flex justify-end gap-1 whitespace-nowrap">
                    <Button asChild size="sm" variant="outline" className="h-8">
                      <Link href={`/app/finances/versements?clientId=${l.id}`}>Versements</Link>
                    </Button>
                    {/* Seulement pour un client qui doit encore quelque chose */}
                    {l.balance > EPS && (
                      <Button asChild size="sm" className="h-8" title={`Reste dû : ${formatDA(l.balance)}`}>
                        <Link href={`/app/finances/versements/nouveau?client=${l.id}`}>Encaisser</Link>
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {filtrees.length === 0 && (
              <TableRow>
                <TableCell colSpan={10} className={cn("py-8 text-center text-muted-foreground")}>
                  {lignes.length === 0 ? "Aucune créance." : "Aucun client ne correspond aux filtres."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
          {filtrees.length > 0 && (
            <tfoot>
              <TableRow className="border-t-2 border-border font-semibold">
                <TableCell>Total</TableCell>
                <TableCell className="text-right font-mono text-xs">{formatDA(totaux.facture, 0)}</TableCell>
                <TableCell className="text-right font-mono text-xs text-green-600">{formatDA(totaux.verse, 0)}</TableCell>
                <TableCell className="text-right font-mono text-xs text-amber-600">{formatDA(totaux.avoirs, 0)}</TableCell>
                <TableCell className="text-right font-mono text-xs text-destructive">{formatDA(totaux.balance, 0)}</TableCell>
                <TableCell className="text-right font-mono text-xs">{formatDA(totaux.t1, 0)}</TableCell>
                <TableCell className="text-right font-mono text-xs">{formatDA(totaux.t2, 0)}</TableCell>
                <TableCell className="text-right font-mono text-xs">{formatDA(totaux.t3, 0)}</TableCell>
                <TableCell className="text-right font-mono text-xs">{formatDA(totaux.t4, 0)}</TableCell>
                <TableCell />
              </TableRow>
            </tfoot>
          )}
        </Table>
      </CardContent>
    </Card>
  );
}
