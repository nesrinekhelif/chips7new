"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  Plus,
  Search,
  FileText,
  Printer,
  Pencil,
  Trash2,
} from "lucide-react";
import {
  formatDA,
  formatDate,
  STATUTS_COMMANDE,
  STATUT_BADGE,
} from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import { BadgeFinancier } from "@/components/commandes/finance-panel";
import { LISTE_STATUTS_FINANCIERS } from "@/lib/finance-statut";
import { auStadeDevis, STATUTS } from "@/lib/workflow";
import { BoutonFacturerSelection, peutFacturer, type CommandeFacturable } from "@/components/commandes/facturation-groupee";

/** Statuts d'une commande proprement dite : les dossiers « Reçue » et « Devis envoyé » sont des devis. */
const STATUTS_LISTE = STATUTS_COMMANDE.filter((s) => s !== STATUTS.RECUE && s !== STATUTS.DEVIS_ENVOYE);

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
  origine: string;
  date_confirmation: string | null;
  /** Lot 5 : statut financier calculé par l'API (lib/finance-statut). */
  statut_financier?: string | null;
  /** Facture active (API /api/commandes). */
  facture_active?: boolean;
}

/** Raccourcis de filtre (un clic) : combinés à la recherche et aux listes déroulantes. */
const RACCOURCIS: { id: string; label: string; aide: string; test: (c: Commande) => boolean }[] = [
  { id: "toutes", label: "Toutes", aide: "Toutes les commandes, y compris clôturées et annulées", test: () => true },
  {
    id: "en_cours",
    label: "En cours",
    aide: "Ni clôturées ni annulées",
    test: (c) => c.statut !== STATUTS.CLOTUREE && c.statut !== STATUTS.ANNULEE,
  },
  {
    id: "production",
    label: "Technique & production",
    aide: "Confirmées (service technique) ou en production",
    test: (c) => c.statut === STATUTS.CONFIRMEE || c.statut === STATUTS.EN_PRODUCTION,
  },
  {
    id: "a_livrer",
    label: "À livrer",
    aide: "Prêtes pour livraison, bon de livraison émis ou expédiées",
    test: (c) =>
      c.statut === STATUTS.PRETE_LIVRAISON || c.statut === STATUTS.BL_EMIS || c.statut === STATUTS.EXPEDIEE,
  },
  {
    id: "impayees",
    label: "Impayées",
    aide: "Reste à payer supérieur à 0 (hors annulées)",
    test: (c) => c.statut !== STATUTS.ANNULEE && Number(c.reste_a_payer) > 0,
  },
  {
    id: "a_facturer",
    label: "À facturer",
    aide: "Soldées, sans facture : à cocher pour une facture groupée",
    test: (c) =>
      peutFacturer({
        statut: c.statut,
        prix: Number(c.prix_chip7),
        reste: Number(c.reste_a_payer),
        factureActive: Boolean(c.facture_active),
      }),
  },
  { id: "cloturees", label: "Clôturées", aide: "Clôturées et soldées", test: (c) => c.statut === STATUTS.CLOTUREE },
  { id: "annulees", label: "Annulées", aide: "Commandes annulées", test: (c) => c.statut === STATUTS.ANNULEE },
];

export default function CommandesPage() {
  const [commandes, setCommandes] = useState<Commande[]>([]);
  const [search, setSearch] = useState("");
  // Par défaut : les commandes en cours (ni clôturées ni annulées)
  const [raccourci, setRaccourci] = useState("en_cours");
  const [statutFilter, setStatutFilter] = useState("all");
  const [financeFilter, setFinanceFilter] = useState("all");
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  // Commandes cochées pour une facture groupée
  const [selection, setSelection] = useState<number[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    const cmdData = await fetch("/api/commandes").then((r) => r.json());
    // Un dossier n'est une commande qu'une fois le devis accepté : le reste est dans « Devis »
    setCommandes(
      Array.isArray(cmdData)
        ? cmdData.filter(
            (c: Commande) =>
              !auStadeDevis({ statut: c.statut, dateConfirmation: c.date_confirmation, origine: c.origine })
          )
        : []
    );
    setSelection([]);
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
    const matchRaccourci = RACCOURCIS.find((r) => r.id === raccourci)?.test(c) ?? true;
    return matchSearch && matchStatut && matchFinance && matchRaccourci;
  });

  // L'API retire les montants à qui ne doit pas les voir (rbac.voitMontants)
  const voit = commandes.length === 0 || commandes[0].prix_chip7 !== undefined;
  const raccourciActif = RACCOURCIS.find((r) => r.id === raccourci);
  const filtresActifs = raccourci !== "toutes" || statutFilter !== "all" || financeFilter !== "all" || !!search;
  function toutAfficher() {
    setRaccourci("toutes");
    setStatutFilter("all");
    setFinanceFilter("all");
    setSearch("");
  }

  // Un raccourci remplace les listes déroulantes (sinon leur combinaison donne souvent une liste vide)
  function choisirRaccourci(id: string) {
    setRaccourci(id);
    setStatutFilter("all");
    setFinanceFilter("all");
  }

  // Statuts financiers présents dans la liste (valeurs calculées par l'API), dans l'ordre de lib/finance-statut
  const statutsFinanciers = LISTE_STATUTS_FINANCIERS.filter((s) => commandes.some((c) => c.statut_financier === s));

  const facturable = (c: Commande): CommandeFacturable => ({
    id: c.id,
    numeroCommande: c.numero_commande,
    clientId: c.client_id,
    statut: c.statut,
    prix: Number(c.prix_chip7),
    reste: Number(c.reste_a_payer),
    factureActive: Boolean(c.facture_active),
  });
  const selectionnees = commandes.filter((c) => selection.includes(c.id)).map(facturable);
  const basculer = (id: number) => setSelection((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  async function handleDelete(id: number, numero: string) {
    if (!confirm(`Supprimer définitivement la commande ${numero} ? Ses fichiers et son historique seront perdus.`)) return;
    const res = await fetch(`/api/commandes/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast({ title: `Commande ${numero} supprimée`, variant: "success" });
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
            {loading
              ? "Chargement…"
              : filtresActifs
                ? `${filtered.length} affichée${filtered.length > 1 ? "s" : ""} sur ${commandes.length}`
                : `${commandes.length} commande${commandes.length > 1 ? "s" : ""}`}
            {" · "}une commande naît d&apos;un devis accepté par le client
          </p>
        </div>
        <div className="flex gap-2">
          <BoutonFacturerSelection selection={selectionnees} onDone={load} />
          {/* Pas encore branchés : désactivés plutôt que des boutons qui ne font rien */}
          <span title="Pas encore disponible">
            <Button variant="outline" size="sm" disabled>
              <Printer className="h-4 w-4" />
              Situation du jour
            </Button>
          </span>
          <span title="Pas encore disponible">
            <Button variant="outline" size="sm" disabled>
              <FileText className="h-4 w-4" />
              Fiche technique
            </Button>
          </span>
          <Button asChild>
            <Link href="/app/devis/nouveau" title="Une commande naît d'un devis accepté par le client">
              <Plus className="h-4 w-4" />
              Nouveau devis
            </Link>
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <div className="flex flex-wrap gap-2 border-b p-4 pb-3" role="group" aria-label="Filtres rapides">
          {RACCOURCIS.map((r) => {
            const nb = commandes.filter(r.test).length;
            // Raccourci sans commande : masqué, sauf « Toutes », « En cours » (défaut) et celui choisi
            if (nb === 0 && r.id !== "toutes" && r.id !== "en_cours" && r.id !== raccourci) return null;
            const actif = raccourci === r.id;
            return (
              <Button
                key={r.id}
                size="sm"
                variant={actif ? "default" : "outline"}
                aria-pressed={actif}
                title={r.aide}
                className="h-8 rounded-full"
                onClick={() => choisirRaccourci(r.id)}
              >
                {r.label}
                <span
                  className={`rounded-full px-1.5 text-xs tabular-nums ${
                    actif ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {nb}
                </span>
              </Button>
            );
          })}
        </div>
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
            onChange={(e) => {
              setStatutFilter(e.target.value);
              setRaccourci("toutes");
            }}
            className="h-11 rounded-md border border-input bg-background px-3 text-sm"
            aria-label="Statut de la commande"
          >
            <option value="all">Tous les statuts</option>
            {STATUTS_LISTE.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          {statutsFinanciers.length > 0 && (
            <select
              value={financeFilter}
              onChange={(e) => {
                setFinanceFilter(e.target.value);
                setRaccourci("toutes");
              }}
              className="h-11 rounded-md border border-input bg-background px-3 text-sm"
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
                <TableHead className="w-8" title="Cocher des commandes soldées d'un même client pour les facturer ensemble">
                  <span className="sr-only">Facturer</span>
                </TableHead>
                <TableHead>N° commande</TableHead>
                <TableHead>Fichier</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Statut</TableHead>
                {voit && (<>
                <TableHead>Finance</TableHead>
                <TableHead className="text-right">Montant dû</TableHead>
                <TableHead className="text-right">Versé</TableHead>
                <TableHead className="text-right">Reste</TableHead>
                </>)}
                <TableHead className="text-center">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={11} className="text-center text-muted-foreground py-8">
                    Chargement…
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={11} className="py-8 text-center text-muted-foreground">
                    {commandes.length === 0 ? (
                      "Aucune commande pour l'instant : une commande apparaît ici quand un devis est accepté par le client."
                    ) : (
                      <div className="space-y-2">
                        <p>
                          Aucune commande
                          {raccourci !== "toutes" && raccourciActif ? ` « ${raccourciActif.label} »` : ""}
                          {statutFilter !== "all" ? ` au statut « ${statutFilter} »` : ""}
                          {financeFilter !== "all" ? ` en « ${financeFilter} »` : ""}
                          {search ? ` ne correspond à « ${search} »` : ""}.
                        </p>
                        <Button variant="outline" size="sm" onClick={toutAfficher}>
                          Afficher les {commandes.length} commandes
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((cmd) => (
                  <TableRow key={cmd.id}>
                    <TableCell>
                      {peutFacturer(facturable(cmd)) && (
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-input"
                          checked={selection.includes(cmd.id)}
                          onChange={() => basculer(cmd.id)}
                          aria-label={`Facturer ${cmd.numero_commande}`}
                          title="Soldée, sans facture : cochez pour la regrouper sur une facture"
                        />
                      )}
                    </TableCell>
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
                          <Badge
                            variant="neutral"
                            className="text-[10px]"
                            title={`${cmd.nb_fichiers} fichier${cmd.nb_fichiers > 1 ? "s" : ""} joint${cmd.nb_fichiers > 1 ? "s" : ""}`}
                          >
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
                    {voit && (<>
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
                    </>)}
                    <TableCell>
                      <div className="flex items-center justify-center gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
                          <Link
                            href={`/app/commandes/${cmd.id}/modifier`}
                            aria-label={`Modifier ${cmd.numero_commande}`}
                            title="Modifier"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Link>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive"
                          aria-label={`Supprimer ${cmd.numero_commande}`}
                          title="Supprimer"
                          onClick={() => handleDelete(cmd.id, cmd.numero_commande)}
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
    </div>
  );
}
