"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Card, CardContent, CardHeader, CardTitle, CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Plus, Search, FileText, CheckCircle, Send, ArrowRight, XCircle, RotateCcw,
} from "lucide-react";
import { formatDA, formatDate, STATUTS_DEVIS, STATUT_BADGE } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";

interface Devis {
  id: number;
  numero_devis: string;
  client_nom: string | null;
  montant: number;
  statut: string;
  date_emission: string | null;
  prix_chip7: number;
  prix_vente: number;
  notes: string | null;
  client_id: number | null;
}

const WORKFLOW: Record<string, { next: string[]; icon: any; color: string }> = {
  "En attente": { next: ["Validé par gérant", "Refusé"], icon: CheckCircle, color: "text-primary" },
  "Validé par gérant": { next: ["Transmis au client", "Refusé"], icon: Send, color: "text-blue-500" },
  "Transmis au client": { next: ["Converti en commande", "Refusé"], icon: ArrowRight, color: "text-amber-500" },
  "Converti en commande": { next: [], icon: CheckCircle, color: "text-green-500" },
  "Refusé": { next: ["En attente"], icon: RotateCcw, color: "text-destructive" },
};

export default function DevisPage() {
  const [devis, setDevis] = useState<Devis[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [statutFilter, setStatutFilter] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const [dRes, cRes] = await Promise.all([fetch("/api/devis"), fetch("/api/clients")]);
    const dData = await dRes.json();
    const cData = await cRes.json();
    setDevis(Array.isArray(dData) ? dData : []);
    setClients(Array.isArray(cData) ? cData : []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = devis.filter((d) => {
    const ms = !search ||
      d.numero_devis.toLowerCase().includes(search.toLowerCase()) ||
      (d.client_nom || "").toLowerCase().includes(search.toLowerCase());
    const mf = statutFilter === "all" || d.statut === statutFilter;
    return ms && mf;
  });

  async function handleTransition(id: number, action: string) {
    const res = await fetch(`/api/devis/${id}/transition`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const result = await res.json();
    if (!res.ok) {
      toast({ title: "Erreur", description: result.error, variant: "error" });
      return;
    }
    toast({ title: "Succès", description: result.message, variant: "success" });
    if (result.commandeId) {
      toast({ title: "Commande créée", description: result.numeroCommande, variant: "success" });
    }
    load();
  }

  async function handleCreate(data: any) {
    const res = await fetch("/api/devis", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const result = await res.json();
    if (!res.ok) {
      toast({ title: "Erreur", description: result.error, variant: "error" });
      return;
    }
    toast({ title: "Devis créé", description: result.numero, variant: "success" });
    setShowCreate(false);
    load();
  }

  // KPIs by statut
  const kpis = STATUTS_DEVIS.map(s => ({
    statut: s,
    count: devis.filter(d => d.statut === s).length,
    total: devis.filter(d => d.statut === s).reduce((sum, d) => sum + Number(d.montant || 0), 0),
  }));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Devis</h1>
          <p className="text-sm text-muted-foreground">
            Workflow: En attente → Validé → Transmis → Converti / Refusé
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <Plus className="h-4 w-4" />
          Nouveau devis
        </Button>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {kpis.map(k => (
          <Card key={k.statut} className="cmyk-border-top">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{k.statut}</p>
              <p className="text-2xl font-bold">{k.count}</p>
              <p className="text-xs text-muted-foreground">{formatDA(k.total, 0)}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Rechercher par n° devis, client…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
          <select
            value={statutFilter}
            onChange={(e) => setStatutFilter(e.target.value)}
            className="h-11 rounded-md border border-input bg-white px-3 text-sm"
          >
            <option value="all">Tous les statuts</option>
            {STATUTS_DEVIS.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>N° Devis</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead className="text-right">Montant</TableHead>
                <TableHead className="text-center">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">Chargement…</TableCell></TableRow>
              ) : filtered.length === 0 ? (
                <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">Aucun devis trouvé.</TableCell></TableRow>
              ) : (
                filtered.map((d) => {
                  const wf = WORKFLOW[d.statut];
                  return (
                    <TableRow key={d.id}>
                      <TableCell className="font-mono text-xs font-medium">{d.numero_devis}</TableCell>
                      <TableCell>{d.client_nom || "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{formatDate(d.date_emission)}</TableCell>
                      <TableCell>
                        <Badge className={STATUT_BADGE[d.statut] || "badge-neutral"}>{d.statut}</Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">{formatDA(d.montant, 0)}</TableCell>
                      <TableCell>
                        <div className="flex items-center justify-center gap-1">
                          {wf?.next.map((action) => {
                            const Icon = action === "Refusé" ? XCircle : action === "Converti en commande" ? CheckCircle : wf.icon;
                            return (
                              <Button
                                key={action}
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() => handleTransition(d.id, action)}
                                title={action}
                              >
                                <Icon className="h-3 w-3" />
                                {action}
                              </Button>
                            );
                          })}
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

      <DevisDialog
        open={showCreate}
        clients={clients}
        onClose={() => setShowCreate(false)}
        onSave={handleCreate}
      />
    </div>
  );
}

function DevisDialog({ open, clients, onClose, onSave }: {
  open: boolean;
  clients: any[];
  onClose: () => void;
  onSave: (data: any) => void;
}) {
  const [form, setForm] = useState<any>({
    dateEmission: new Date().toISOString().split("T")[0],
    statut: "En attente",
    coefficient: 1,
  });

  const update = (k: string, v: any) => setForm({ ...form, [k]: v });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Nouveau devis</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="space-y-2">
            <Label>Client</Label>
            <select
              value={form.clientId || ""}
              onChange={(e) => update("clientId", e.target.value ? Number(e.target.value) : null)}
              className="flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm"
            >
              <option value="">— Sélectionner —</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Date d'émission</Label>
              <Input type="date" value={form.dateEmission || ""} onChange={(e) => update("dateEmission", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Montant (DA)</Label>
              <Input type="number" step="0.01" value={form.montant || ""} onChange={(e) => update("montant", Number(e.target.value))} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Prix CHIP7 (DA)</Label>
              <Input type="number" step="0.01" value={form.prixChip7 || ""} onChange={(e) => update("prixChip7", Number(e.target.value))} />
            </div>
            <div className="space-y-2">
              <Label>Coefficient marge</Label>
              <Input type="number" step="0.01" value={form.coefficient || 1} onChange={(e) => update("coefficient", Number(e.target.value))} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Notes</Label>
            <Textarea value={form.notes || ""} onChange={(e) => update("notes", e.target.value)} rows={3} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button onClick={() => {
            const prixVente = (Number(form.prixChip7 || 0) * Number(form.coefficient || 1)).toFixed(2);
            onSave({ ...form, prixVente: Number(prixVente) });
          }}>Créer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
