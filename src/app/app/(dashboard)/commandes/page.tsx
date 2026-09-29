"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Plus,
  Search,
  FileText,
  Printer,
  Pencil,
  Trash2,
  Filter,
} from "lucide-react";
import {
  formatDA,
  formatDate,
  STATUTS_COMMANDE,
  STATUT_BADGE,
} from "@/lib/utils";
import { CAS_B } from "@/lib/workflow";
import { useToast } from "@/components/ui/toast";
import { BadgeFinancier } from "@/components/commandes/finance-panel";
import { LISTE_STATUTS_FINANCIERS } from "@/lib/finance-statut";

interface Commande {
  id: number;
  numero_commande: string;
  client_id: number | null;
  client_nom: string | null;
  nom_fichier: string;
  date_commande: string;
  statut: string;
  prix_chip7: number;
  verse: number;
  reste_a_payer: number;
  fichier_recu: boolean;
  nb_fichiers: number;
  delai_enlevement_j: number;
  type_carton: string | null;
  type_machine: string | null;
  longueur_mm: number | null;
  largeur_mm: number | null;
  surface_m2: number | null;
  observation: string | null;
  code_fichier: string | null;
  type_entree: string;
  avec_facture: boolean;
  /** Lot 5 : statut financier calculé par l'API (lib/finance-statut). */
  statut_financier?: string | null;
}

const TYPES_ENTREE = [
  { value: "TRACE_FOURNI", label: "Cas A — tracé fourni" },
  { value: CAS_B, label: "Cas B — modèle à convertir" },
];

interface Client {
  id: number;
  nom: string;
}

export default function CommandesPage() {
  const [commandes, setCommandes] = useState<Commande[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState("");
  const [statutFilter, setStatutFilter] = useState("all");
  const [financeFilter, setFinanceFilter] = useState("all");
  const [editing, setEditing] = useState<Commande | null>(null);
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const [cmdRes, cliRes] = await Promise.all([
      fetch("/api/commandes"),
      fetch("/api/clients"),
    ]);
    const cmdData = await cmdRes.json();
    const cliData = await cliRes.json();
    setCommandes(Array.isArray(cmdData) ? cmdData : []);
    setClients(Array.isArray(cliData) ? cliData : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = commandes.filter((c) => {
    const matchSearch =
      !search ||
      c.numero_commande.toLowerCase().includes(search.toLowerCase()) ||
      (c.code_fichier || "").toLowerCase().includes(search.toLowerCase()) ||
      c.nom_fichier.toLowerCase().includes(search.toLowerCase()) ||
      (c.client_nom || "").toLowerCase().includes(search.toLowerCase());
    const matchStatut = statutFilter === "all" || c.statut === statutFilter;
    const matchFinance = financeFilter === "all" || c.statut_financier === financeFilter;
    return matchSearch && matchStatut && matchFinance;
  });

  // Statuts financiers présents dans la liste (valeurs calculées par l'API), dans l'ordre de lib/finance-statut
  const statutsFinanciers = LISTE_STATUTS_FINANCIERS.filter((s) => commandes.some((c) => c.statut_financier === s));

  async function handleUpdate(id: number, data: any) {
    const res = await fetch(`/api/commandes/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const result = await res.json();
    if (!res.ok) {
      toast({ title: "Erreur", description: result.error, variant: "error" });
      return;
    }
    toast({ title: "Commande mise à jour", variant: "success" });
    setEditing(null);
    load();
  }

  async function handleDelete(id: number) {
    if (!confirm("Supprimer cette commande ? Cette action est irréversible.")) return;
    const res = await fetch(`/api/commandes/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast({ title: "Commande supprimée", variant: "success" });
      load();
    } else {
      const result = await res.json().catch(() => ({}));
      toast({ title: "Suppression impossible", description: result.error, variant: "error" });
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Commandes</h1>
          <p className="text-sm text-muted-foreground">
            {commandes.length} commande(s) au total
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm">
            <Printer className="h-4 w-4" />
            Situation du jour
          </Button>
          <Button variant="outline" size="sm">
            <FileText className="h-4 w-4" />
            Fiche technique
          </Button>
          <Button asChild>
            <Link href="/app/commandes/nouvelle">
              <Plus className="h-4 w-4" />
              Nouvelle commande
            </Link>
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Rechercher par n° commande, code fichier, fichier, client…"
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
            {STATUTS_COMMANDE.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          {statutsFinanciers.length > 0 && (
            <select
              value={financeFilter}
              onChange={(e) => setFinanceFilter(e.target.value)}
              className="h-11 rounded-md border border-input bg-white px-3 text-sm"
              aria-label="Statut financier"
            >
              <option value="all">Tous les statuts financiers</option>
              {statutsFinanciers.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>N° commande</TableHead>
                <TableHead>Fichier</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead>Finance</TableHead>
                <TableHead className="text-right">Prix</TableHead>
                <TableHead className="text-right">Versé</TableHead>
                <TableHead className="text-right">Reste</TableHead>
                <TableHead className="text-center">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={10} className="text-center text-muted-foreground py-8">
                    Chargement…
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={10} className="text-center text-muted-foreground py-8">
                    Aucune commande trouvée.
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((cmd) => (
                  <TableRow key={cmd.id}>
                    <TableCell className="font-mono text-xs font-medium">
                      <Link href={`/app/commandes/${cmd.id}`} className="text-primary hover:underline">
                        {cmd.numero_commande}
                      </Link>
                      {cmd.code_fichier && (
                        <p className="text-[10px] text-muted-foreground" title="Code fichier">{cmd.code_fichier}</p>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[200px] truncate" title={cmd.nom_fichier}>
                      <div className="flex items-center gap-1.5">
                        {cmd.nom_fichier}
                        {cmd.nb_fichiers > 0 && (
                          <Badge variant="neutral" className="text-[10px]">
                            {cmd.nb_fichiers} 📎
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>{cmd.client_nom || "—"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDate(cmd.date_commande)}
                    </TableCell>
                    <TableCell>
                      <Badge className={STATUT_BADGE[cmd.statut] || "badge-neutral"}>
                        {cmd.statut}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <BadgeFinancier statut={cmd.statut_financier} />
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      {formatDA(cmd.prix_chip7, 0)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs text-green-600">
                      {formatDA(cmd.verse, 0)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      {/* Versement reçu avant le devis : pas de montant dû, donc pas de reste négatif */}
                      {Number(cmd.prix_chip7) <= 0 && Number(cmd.verse) > 0 ? (
                        <span className="text-muted-foreground" title="Montant dû fixé à la validation du devis">—</span>
                      ) : (
                        <span className={cmd.reste_a_payer > 0 ? "text-destructive font-semibold" : "text-muted-foreground"}>
                          {formatDA(cmd.reste_a_payer, 0)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-center gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditing(cmd)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive"
                          onClick={() => handleDelete(cmd.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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

      {/* Edit Dialog — la création se fait sur /commandes/nouvelle */}
      <CommandeDialog
        open={!!editing}
        commande={editing}
        clients={clients}
        onClose={() => setEditing(null)}
        onSave={(data) => editing && handleUpdate(editing.id, data)}
      />
    </div>
  );
}

function CommandeDialog({
  open,
  commande,
  clients,
  onClose,
  onSave,
}: {
  open: boolean;
  commande: Commande | null;
  clients: Client[];
  onClose: () => void;
  onSave: (data: any) => void;
}) {
  const [form, setForm] = useState<any>({});
  useEffect(() => {
    setForm(
      commande
        ? {
            clientId: commande.client_id,
            nomFichier: commande.nom_fichier,
            dateCommande: commande.date_commande?.split("T")[0] || "",
            typeEntree: commande.type_entree,
            avecFacture: commande.avec_facture,
            typeCarton: commande.type_carton || "",
            typeMachine: commande.type_machine || "",
            longueurMm: commande.longueur_mm || "",
            largeurMm: commande.largeur_mm || "",
            prixChip7: commande.prix_chip7 || "",
            verse: commande.verse || "",
            delaiEnlevementJ: commande.delai_enlevement_j || 0,
            observation: commande.observation || "",
            fichierRecu: commande.fichier_recu,
          }
        : {
            dateCommande: new Date().toISOString().split("T")[0],
            delaiEnlevementJ: 0,
            fichierRecu: false,
          }
    );
  }, [commande, open]);

  const update = (key: string, value: any) => setForm({ ...form, [key]: value });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {commande ? "Modifier la commande" : "Nouvelle commande"}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Client</Label>
              <select
                value={form.clientId || ""}
                onChange={(e) => update("clientId", e.target.value ? Number(e.target.value) : null)}
                className="flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm"
              >
                <option value="">— Sans client —</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.nom}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label>Nom du fichier *</Label>
              <Input
                value={form.nomFichier || ""}
                onChange={(e) => update("nomFichier", e.target.value)}
                placeholder="ex. FORME-123"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Date</Label>
              <Input
                type="date"
                value={form.dateCommande || ""}
                onChange={(e) => update("dateCommande", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Type d'entrée</Label>
              <select
                value={form.typeEntree || "TRACE_FOURNI"}
                onChange={(e) => update("typeEntree", e.target.value)}
                className="flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm"
              >
                {TYPES_ENTREE.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Type carton</Label>
              <Input value={form.typeCarton || ""} onChange={(e) => update("typeCarton", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Type machine</Label>
              <Input value={form.typeMachine || ""} onChange={(e) => update("typeMachine", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Délai enlèvement (j)</Label>
              <Input
                type="number"
                value={form.delaiEnlevementJ || 0}
                onChange={(e) => update("delaiEnlevementJ", Number(e.target.value))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Longueur (mm)</Label>
              <Input type="number" value={form.longueurMm || ""} onChange={(e) => update("longueurMm", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Largeur (mm)</Label>
              <Input type="number" value={form.largeurMm || ""} onChange={(e) => update("largeurMm", e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Prix CHIP7 (DA)</Label>
              <Input type="number" step="0.01" value={form.prixChip7 || ""} onChange={(e) => update("prixChip7", Number(e.target.value))} />
              {commande && (
                <p className="text-xs text-muted-foreground">
                  Commande avec devis accepté : le montant vient du devis, il se modifie par un avenant (fiche commande).
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Versement initial (DA)</Label>
              <Input type="number" step="0.01" value={form.verse || ""} onChange={(e) => update("verse", Number(e.target.value))} disabled={!!commande} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Observation</Label>
            <textarea
              value={form.observation || ""}
              onChange={(e) => update("observation", e.target.value)}
              className="flex min-h-[60px] w-full rounded-md border border-input bg-white px-3 py-2 text-sm"
              rows={2}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.fichierRecu || false}
              onChange={(e) => update("fichierRecu", e.target.checked)}
              className="h-4 w-4 rounded border-input"
            />
            Fichier reçu
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.avecFacture || false}
              onChange={(e) => update("avecFacture", e.target.checked)}
              className="h-4 w-4 rounded border-input"
            />
            Avec facture (TVA) — décocher pour un paiement en espèces sans facture
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button
            onClick={() => {
              if (!commande) return onSave(form);
              const { prixChip7, ...reste } = form;
              const prixModifie = Number(prixChip7 || 0) !== Number(commande.prix_chip7 || 0);
              onSave(prixModifie ? form : reste);
            }}
          >
            {commande ? "Mettre à jour" : "Créer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
