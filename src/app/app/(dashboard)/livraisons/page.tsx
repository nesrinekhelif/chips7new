"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Loader2, Plus, Search, Truck } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { cn, formatDate } from "@/lib/utils";
import { LienImpression, cheminImpression } from "@/components/impression/lien-impression";
import { MODE_RECEPTION_LABELS } from "@/components/impression/documents";
import {
  ETATS_BON,
  ETAT_BON_BADGE,
  actionsBon,
  type ActionBon,
  type BonLivraisonDTO,
  type CommandeLivrableDTO,
  type EtatBon,
} from "@/lib/bons-livraison";

const selectClass = "flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm";
const TOUS = "all";

export default function LivraisonsPage() {
  const [bons, setBons] = useState<BonLivraisonDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [etatFilter, setEtatFilter] = useState<string>(TOUS);
  // Création (null = fermée ; sinon commande à présélectionner, 0 si aucune)
  const [creation, setCreation] = useState<number | null>(null);
  const [ouvert, setOuvert] = useState<BonLivraisonDTO | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/bons-livraison");
    const data = await res.json().catch(() => null);
    if (!res.ok) setErreur(data?.error || "Impossible de charger les bons de livraison");
    setBons(Array.isArray(data) ? data : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Arrivée depuis une fiche commande (?commande=<id>) : création avec cette commande présélectionnée
  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get("commande"));
    if (id > 0) {
      setCreation(id);
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bons.filter(
      (b) =>
        (etatFilter === TOUS || b.etat === etatFilter) &&
        (!q ||
          b.numero.toLowerCase().includes(q) ||
          (b.client?.nom || "").toLowerCase().includes(q) ||
          b.lignes.some((l) => l.numeroCommande.toLowerCase().includes(q)))
    );
  }, [bons, search, etatFilter]);

  const kpis = Object.values(ETATS_BON).map((e) => ({ etat: e, count: bons.filter((b) => b.etat === e).length }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Truck className="h-6 w-6 text-primary" />
            Bons de livraison
          </h1>
          <p className="text-sm text-muted-foreground">
            Un bon regroupe une ou plusieurs commandes d'un même client — émis → (livreur) → livré
          </p>
        </div>
        <Button onClick={() => setCreation(0)}>
          <Plus className="h-4 w-4" />
          Nouveau bon de livraison
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {kpis.map((k) => (
          <button
            key={k.etat}
            type="button"
            className="text-left"
            onClick={() => setEtatFilter(etatFilter === k.etat ? TOUS : k.etat)}
          >
            <Card className={cn("cmyk-border-top transition-colors", etatFilter === k.etat && "border-primary")}>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">{k.etat}</p>
                <p className="text-2xl font-bold">{k.count}</p>
              </CardContent>
            </Card>
          </button>
        ))}
      </div>

      <Card>
        <CardContent className="p-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Rechercher par n° BL, client, n° commande…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>N° BL</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Commandes</TableHead>
                <TableHead className="hidden md:table-cell">Mode</TableHead>
                <TableHead>État</TableHead>
                <TableHead className="hidden md:table-cell">Émis le</TableHead>
                <TableHead className="w-px" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">Chargement…</TableCell>
                </TableRow>
              ) : erreur ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-destructive">{erreur}</TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">Aucun bon de livraison.</TableCell>
                </TableRow>
              ) : (
                filtered.map((b) => (
                  <TableRow key={b.id} className={b.etat === ETATS_BON.ANNULE ? "opacity-60" : undefined}>
                    <TableCell className="font-mono text-xs font-medium">{b.numero}</TableCell>
                    <TableCell>{b.client?.nom || "—"}</TableCell>
                    <TableCell className="font-mono text-xs">
                      <div className="flex flex-wrap gap-x-2">
                        {b.lignes.map((l) => (
                          <Link key={l.documentId} href={`/app/commandes/${l.commandeId}`} className="text-primary hover:underline">
                            {l.numeroCommande}
                          </Link>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-xs md:table-cell">{MODE_RECEPTION_LABELS[b.modeReception] ?? b.modeReception}</TableCell>
                    <TableCell>
                      <Badge className={ETAT_BON_BADGE[b.etat]}>{b.etat}</Badge>
                    </TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground md:table-cell">{formatDate(b.emisLe)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <LienImpression href={cheminImpression.bonLivraison(b.id)} titre={`Imprimer ${b.numero}`} />
                        <Button size="sm" variant="outline" className="h-8" onClick={() => setOuvert(b)}>
                          Gérer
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

      {creation !== null && (
        <NouveauBonDialog
          commandeInitiale={creation || null}
          onClose={() => setCreation(null)}
          onCree={(bon) => {
            setCreation(null);
            load();
            if (bon) setOuvert(bon);
          }}
        />
      )}
      {ouvert && (
        <BonDialog
          bon={ouvert}
          onClose={() => setOuvert(null)}
          onChange={(b) => {
            setOuvert(b);
            load();
          }}
        />
      )}
    </div>
  );
}

// ─────────────────────────── Création : choix du client et des commandes à regrouper ───────────────────────────

function NouveauBonDialog({
  commandeInitiale,
  onClose,
  onCree,
}: {
  commandeInitiale: number | null;
  onClose: () => void;
  onCree: (bon: BonLivraisonDTO | null) => void;
}) {
  const { toast } = useToast();
  const [livrables, setLivrables] = useState<CommandeLivrableDTO[] | null>(null);
  const [client, setClient] = useState<string>("");
  const [choisies, setChoisies] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState("RETRAIT");
  const [adresse, setAdresse] = useState("");
  const [observation, setObservation] = useState("");
  const [envoi, setEnvoi] = useState(false);

  // Clé de regroupement : le client (« sans » pour les commandes sans client)
  const cleClient = (c: CommandeLivrableDTO) => String(c.clientId ?? "sans");

  const choisirClient = useCallback((cle: string, liste: CommandeLivrableDTO[], seule?: number | null) => {
    setClient(cle);
    const duClient = liste.filter((c) => cleClient(c) === cle);
    setChoisies(new Set(seule ? [seule] : duClient.map((c) => c.id)));
    const premiere = duClient.find((c) => c.id === seule) ?? duClient[0];
    setMode(premiere?.modeReception === "LIVRAISON" ? "LIVRAISON" : "RETRAIT");
    setAdresse(premiere?.adresseLivraison || premiere?.clientAdresse || "");
  }, []);

  useEffect(() => {
    fetch("/api/bons-livraison/livrables")
      .then((r) => r.json())
      .then((d) => {
        const liste: CommandeLivrableDTO[] = Array.isArray(d) ? d : [];
        setLivrables(liste);
        const initiale = commandeInitiale ? liste.find((c) => c.id === commandeInitiale) : null;
        if (initiale) choisirClient(cleClient(initiale), liste, initiale.id);
        else if (commandeInitiale) toast({ title: "Commande déjà sur un bon actif ou pas encore livrable", variant: "error" });
      })
      .catch(() => setLivrables([]));
  }, [commandeInitiale, choisirClient, toast]);

  // Clients ayant au moins une commande livrable
  const clients = useMemo(() => {
    const m = new Map<string, { nom: string; n: number }>();
    for (const c of livrables ?? []) {
      const k = cleClient(c);
      const e = m.get(k) ?? { nom: c.clientNom || "Sans client", n: 0 };
      e.n += 1;
      m.set(k, e);
    }
    return [...m.entries()].sort((a, b) => a[1].nom.localeCompare(b[1].nom));
  }, [livrables]);

  const duClient = (livrables ?? []).filter((c) => cleClient(c) === client);

  function basculer(id: number) {
    setChoisies((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function valider() {
    setEnvoi(true);
    const res = await fetch("/api/bons-livraison", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        commandeIds: [...choisies],
        modeReception: mode,
        adresseLivraison: adresse,
        observation,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setEnvoi(false);
    if (!res.ok) {
      toast({ title: "Bon de livraison refusé", description: data.error, variant: "error" });
      return;
    }
    toast({
      title: `${data.numero} émis`,
      description: `${choisies.size} commande(s) → « Bon de livraison émis »`,
      variant: "success",
    });
    const bon = await fetch(`/api/bons-livraison/${data.id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    onCree(bon);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nouveau bon de livraison</DialogTitle>
          <DialogDescription>
            Choisissez le client puis les commandes à livrer ensemble. Elles passent à « Bon de livraison émis ».
          </DialogDescription>
        </DialogHeader>

        {livrables === null ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Chargement…
          </p>
        ) : livrables.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucune commande à livrer : elles sont toutes déjà sur un bon actif, parties ou pas encore confirmées.
          </p>
        ) : (
          <div className="grid gap-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="bl-client">Client</Label>
              <select
                id="bl-client"
                value={client}
                onChange={(e) => choisirClient(e.target.value, livrables)}
                className={selectClass}
              >
                <option value="">— Choisir —</option>
                {clients.map(([k, c]) => (
                  <option key={k} value={k}>
                    {c.nom} ({c.n} commande{c.n > 1 ? "s" : ""})
                  </option>
                ))}
              </select>
            </div>

            {client && (
              <>
                <div className="space-y-1 rounded-md border p-2">
                  <p className="px-1 text-xs font-semibold">Commandes à regrouper</p>
                  {duClient.map((c) => (
                    <label key={c.id} className="flex cursor-pointer items-center gap-3 rounded px-1 py-1.5 text-sm hover:bg-muted/50">
                      <input
                        type="checkbox"
                        checked={choisies.has(c.id)}
                        onChange={() => basculer(c.id)}
                        className="h-4 w-4 rounded border-input"
                      />
                      <span className="font-mono text-xs">{c.numeroCommande}</span>
                      <span className="min-w-0 flex-1 truncate">{c.nomFichier}</span>
                      <span className="text-xs text-muted-foreground">×{c.quantite}</span>
                      <Badge variant="neutral" className="text-[10px]">{c.statut}</Badge>
                    </label>
                  ))}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="bl-mode">Mode de réception</Label>
                    <select id="bl-mode" value={mode} onChange={(e) => setMode(e.target.value)} className={selectClass}>
                      <option value="RETRAIT">{MODE_RECEPTION_LABELS.RETRAIT}</option>
                      <option value="LIVRAISON">{MODE_RECEPTION_LABELS.LIVRAISON}</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="bl-adresse">Adresse de livraison{mode === "LIVRAISON" ? " *" : ""}</Label>
                    <Textarea id="bl-adresse" rows={2} value={adresse} onChange={(e) => setAdresse(e.target.value)} />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="bl-obs">Observation</Label>
                  <Textarea id="bl-obs" rows={2} value={observation} onChange={(e) => setObservation(e.target.value)} />
                </div>
              </>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button
            onClick={valider}
            disabled={envoi || choisies.size === 0 || (mode === "LIVRAISON" && !adresse.trim())}
          >
            {envoi && <Loader2 className="animate-spin" />}
            Émettre le bon ({choisies.size})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────── Suivi d'un bon : livreur, livraison, annulation ───────────────────────────

const ACTIONS: Record<ActionBon, { label: string; variante: "default" | "outline" | "destructive"; champs: { cle: string; label: string; requis?: boolean; long?: boolean }[] }> = {
  expedier: {
    label: "Remis au livreur",
    variante: "default",
    champs: [
      { cle: "livreur", label: "Livreur (nom / entreprise)", requis: true },
      { cle: "creneau", label: "Créneau de livraison" },
      { cle: "consignes", label: "Consignes au livreur", long: true },
    ],
  },
  livrer: { label: "Livré / remis au client", variante: "default", champs: [{ cle: "recuPar", label: "Reçu par (nom)", requis: true }] },
  annuler: { label: "Annuler le bon", variante: "destructive", champs: [{ cle: "motif", label: "Motif", requis: true, long: true }] },
};

function BonDialog({
  bon,
  onClose,
  onChange,
}: {
  bon: BonLivraisonDTO;
  onClose: () => void;
  onChange: (b: BonLivraisonDTO) => void;
}) {
  const { toast } = useToast();
  const [action, setAction] = useState<ActionBon | null>(null);
  const [saisie, setSaisie] = useState<Record<string, string>>({});
  const [envoi, setEnvoi] = useState(false);
  const possibles = actionsBon(bon);
  const def = action ? ACTIONS[action] : null;
  const manque = def?.champs.some((c) => c.requis && !saisie[c.cle]?.trim()) ?? true;

  async function valider() {
    if (!action) return;
    setEnvoi(true);
    const res = await fetch(`/api/bons-livraison/${bon.id}/actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...saisie }),
    });
    const data = await res.json().catch(() => ({}));
    setEnvoi(false);
    if (!res.ok) {
      toast({ title: "Action refusée", description: data.error, variant: "error" });
      return;
    }
    toast({ title: `${bon.numero} : ${ACTIONS[action].label}`, variant: "success" });
    setAction(null);
    setSaisie({});
    onChange(data as BonLivraisonDTO);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{bon.numero}</span>
            <Badge className={ETAT_BON_BADGE[bon.etat as EtatBon]}>{bon.etat}</Badge>
          </DialogTitle>
          <DialogDescription>
            {bon.client?.nom || "Sans client"} · {MODE_RECEPTION_LABELS[bon.modeReception] ?? bon.modeReception} · émis le{" "}
            {formatDate(bon.emisLe)}
            {bon.emisPar ? ` par ${bon.emisPar}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-md border">
            {bon.lignes.map((l) => (
              <div key={l.documentId} className="flex items-center gap-3 border-b px-3 py-2 text-sm last:border-0">
                <Link href={`/app/commandes/${l.commandeId}`} className="font-mono text-xs text-primary hover:underline">
                  {l.numeroCommande}
                </Link>
                <span className="min-w-0 flex-1 truncate">{l.designation}</span>
                <span className="text-xs text-muted-foreground">×{l.quantite}</span>
                <Badge variant="neutral" className="text-[10px]">{l.statut}</Badge>
              </div>
            ))}
          </div>

          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {bon.adresseLivraison && <Info label="Adresse" valeur={bon.adresseLivraison} />}
            {bon.observation && <Info label="Observation" valeur={bon.observation} />}
            {bon.livreurNom && <Info label="Livreur" valeur={`${bon.livreurNom}${bon.creneau ? ` — ${bon.creneau}` : ""}`} />}
            {bon.expedieLe && <Info label="Remis au livreur le" valeur={formatDate(bon.expedieLe)} />}
            {bon.livreLe && <Info label="Livré le" valeur={`${formatDate(bon.livreLe)} — reçu par ${bon.recuParNom ?? "—"}`} />}
            {bon.annuleLe && <Info label="Annulé le" valeur={`${formatDate(bon.annuleLe)} — ${bon.motifAnnulation ?? ""}`} />}
          </dl>

          {def && action ? (
            <div className="space-y-3 rounded-md bg-muted/50 p-3">
              <p className="text-sm font-semibold">{def.label}</p>
              {def.champs.map((c) => (
                <div key={c.cle} className="space-y-1">
                  <Label htmlFor={`bon-${c.cle}`}>
                    {c.label}
                    {c.requis ? " *" : ""}
                  </Label>
                  {c.long ? (
                    <Textarea
                      id={`bon-${c.cle}`}
                      rows={2}
                      value={saisie[c.cle] ?? ""}
                      onChange={(e) => setSaisie((s) => ({ ...s, [c.cle]: e.target.value }))}
                    />
                  ) : (
                    <Input
                      id={`bon-${c.cle}`}
                      value={saisie[c.cle] ?? ""}
                      onChange={(e) => setSaisie((s) => ({ ...s, [c.cle]: e.target.value }))}
                    />
                  )}
                </div>
              ))}
              <p className="text-xs text-muted-foreground">S'applique aux {bon.lignes.length} commande(s) du bon.</p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setAction(null)}>
                  Retour
                </Button>
                <Button size="sm" variant={def.variante === "destructive" ? "destructive" : "default"} disabled={envoi || manque} onClick={valider}>
                  {envoi && <Loader2 className="animate-spin" />}
                  Confirmer
                </Button>
              </div>
            </div>
          ) : (
            possibles.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {possibles.map((a) => (
                  <Button
                    key={a}
                    size="sm"
                    variant={ACTIONS[a].variante === "destructive" ? "outline" : "default"}
                    className={ACTIONS[a].variante === "destructive" ? "text-destructive" : undefined}
                    onClick={() => {
                      setSaisie(a === "expedier" && bon.livreurNom ? { livreur: bon.livreurNom } : {});
                      setAction(a);
                    }}
                  >
                    {ACTIONS[a].label}
                  </Button>
                ))}
              </div>
            )
          )}
        </div>

        <DialogFooter>
          <LienImpression href={cheminImpression.bonLivraison(bon.id)} className="h-10" titre={`Imprimer ${bon.numero}`}>
            Imprimer le bon
          </LienImpression>
          <Button variant="outline" onClick={onClose}>
            Fermer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Info({ label, valeur }: { label: string; valeur: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-line">{valeur}</dd>
    </div>
  );
}
