"use client";

import { useState, useEffect, useCallback, type DragEvent } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn, formatDA } from "@/lib/utils";
import { STATUTS, STATUTS_PIPELINE, STATUT_INFO, auStadeDevis, type Statut } from "@/lib/workflow";
import { cheminImpression } from "@/components/impression/lien-impression";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSession } from "next-auth/react";
import { AlertTriangle, GripVertical, FileText, Loader2, Upload } from "lucide-react";

interface Commande {
  id: number;
  numero_commande: string;
  code_fichier: string | null;
  client_nom: string | null;
  nom_fichier: string;
  statut: string;
  origine: string;
  date_confirmation: string | null;
  prix_chip7: number;
  reste_a_payer: number;
  ordre_kanban: number | null;
}

// Bon de livraison actif d'une commande (carte du pipeline)
interface BonCarte {
  id: number;
  numero: string;
}

// Point de dépôt : colonne et position d'insertion (parmi les cartes, la carte déplacée exclue)
interface Survol {
  statut: Statut;
  index: number;
}

// Cartes non classées (nouvelles arrivées dans la colonne) en tête, puis l'ordre choisi ;
// à égalité, l'ordre de l'API (plus récentes d'abord) est conservé (tri stable)
function trierColonne(items: Commande[]) {
  return [...items].sort((a, b) => (a.ordre_kanban ?? -1) - (b.ordre_kanban ?? -1));
}

/** Onglet « Vue globale » du Pipeline : tous les statuts, déplacement libre (droit « pipeline »). */
export function PipelineGlobal() {
  const [commandes, setCommandes] = useState<Commande[]>([]);
  const [dragged, setDragged] = useState<Commande | null>(null);
  const [survol, setSurvol] = useState<Survol | null>(null);
  const [bons, setBons] = useState<Map<number, BonCarte>>(new Map());
  // Commande arrivée en « Prête pour livraison » : fenêtre de dépôt du tracé de la société (tracé converti)
  const [traceCmd, setTraceCmd] = useState<Commande | null>(null);
  const [traceFichier, setTraceFichier] = useState<File | null>(null);
  const [traceEnCours, setTraceEnCours] = useState(false);
  // Déplacement en attente de confirmation (changement de statut)
  const [aConfirmer, setAConfirmer] = useState<{ cmd: Commande; cible: Survol } | null>(null);
  const [deplacementEnCours, setDeplacementEnCours] = useState(false);
  const { toast } = useToast();
  // Déplacement libre réservé à l'administrateur (l'API le refuse aux autres) : lecture seule sinon
  const { data: session } = useSession();
  const peutDeplacer = session?.user?.role === "admin";

  async function confirmerDeplacement() {
    if (!aConfirmer) return;
    setDeplacementEnCours(true);
    await deplacer(aConfirmer.cmd, aConfirmer.cible);
    setDeplacementEnCours(false);
    setAConfirmer(null);
  }

  function fermerTrace() {
    setTraceCmd(null);
    setTraceFichier(null);
  }

  async function deposerTrace() {
    if (!traceCmd || !traceFichier) return;
    setTraceEnCours(true);
    const formData = new FormData();
    formData.append("file", traceFichier);
    formData.append("type", "TRACE_CONVERTI");
    try {
      const res = await fetch(`/api/commandes/${traceCmd.id}/fichiers`, { method: "POST", body: formData });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast({ title: `Tracé déposé — ${traceCmd.numero_commande}`, description: traceFichier.name, variant: "success" });
        fermerTrace();
      } else {
        toast({ title: "Dépôt refusé", description: data.error, variant: "error" });
      }
    } catch {
      toast({ title: "Dépôt impossible", description: "Serveur injoignable", variant: "error" });
    }
    setTraceEnCours(false);
  }

  const load = useCallback(async () => {
    const [res, resBons] = await Promise.all([fetch("/api/commandes"), fetch("/api/bons-livraison")]);
    const data = await res.json();
    const listeBons = await resBons.json().catch(() => []);
    const parCommande = new Map<number, BonCarte>();
    if (Array.isArray(listeBons)) {
      // Bons récents d'abord : on garde le plus récent non annulé de chaque commande
      for (const b of listeBons) {
        if (b.annuleLe) continue;
        for (const l of b.lignes) if (!parCommande.has(l.commandeId)) parCommande.set(l.commandeId, { id: b.id, numero: b.numero });
      }
    }
    setBons(parCommande);
    // Les devis (reçus, envoyés, refusés) ne sont pas dans le pipeline
    setCommandes(
      Array.isArray(data)
        ? data.filter(
            (c: Commande) =>
              !auStadeDevis({ statut: c.statut, dateConfirmation: c.date_confirmation, origine: c.origine })
          )
        : []
    );
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Cartes d'une colonne dans l'ordre affiché, sans la carte en cours de déplacement
  function colonneSans(statut: Statut, exclu: Commande | null) {
    return trierColonne(commandes.filter((c) => c.statut === statut && c.id !== exclu?.id));
  }

  // Survol d'une carte : insertion avant ou après selon la moitié survolée
  function survolCarte(e: DragEvent<HTMLDivElement>, statut: Statut, cmd: Commande) {
    e.preventDefault();
    e.stopPropagation();
    if (!dragged || cmd.id === dragged.id) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const i = colonneSans(statut, dragged).findIndex((c) => c.id === cmd.id);
    const index = i + (e.clientY > rect.top + rect.height / 2 ? 1 : 0);
    if (survol?.statut !== statut || survol.index !== index) setSurvol({ statut, index });
  }

  // Arrivée en « Bon de livraison émis » : crée le bon de la commande (mode et adresse déjà connus,
  // sinon retrait client) ; le bon apparaît ensuite sur la carte
  async function emettreBon(cmd: Commande) {
    const livrables = await fetch("/api/bons-livraison/livrables")
      .then((r) => r.json())
      .catch(() => []);
    const l = Array.isArray(livrables) ? livrables.find((x: { id: number }) => x.id === cmd.id) : null;
    if (!l) return; // déjà sur un bon actif
    const adresse = l.adresseLivraison || l.clientAdresse || null;
    const livraison = l.modeReception === "LIVRAISON" && adresse;
    const res = await fetch("/api/bons-livraison", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        commandeIds: [cmd.id],
        modeReception: livraison ? "LIVRAISON" : "RETRAIT",
        adresseLivraison: livraison ? adresse : null,
        observation: null,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast({ title: "Bon de livraison non créé", description: data.error, variant: "error" });
      return;
    }
    toast({ title: `Bon de livraison ${data.numero} créé`, variant: "success" });
  }

  // Déposer une carte : un changement de colonne attend la confirmation ; un simple reclassement
  // dans la même colonne s'applique aussitôt
  function handleDrop() {
    const cmd = dragged;
    const cible = survol;
    setDragged(null);
    setSurvol(null);
    if (!cmd || !cible) return;
    if (cmd.statut === cible.statut) void deplacer(cmd, cible);
    else setAConfirmer({ cmd, cible });
  }

  // Changement de statut libre (action « deplacer », sans condition, tracé dans l'historique)
  // si la colonne change, puis enregistrement de l'ordre de la colonne cible
  async function deplacer(cmd: Commande, cible: Survol) {
    const ordre = colonneSans(cible.statut, cmd);
    ordre.splice(cible.index, 0, cmd);
    const position = new Map(ordre.map((c, i) => [c.id, i]));
    const avant = commandes;
    setCommandes((liste) =>
      liste.map((c) =>
        position.has(c.id) ? { ...c, statut: c.id === cmd.id ? cible.statut : c.statut, ordre_kanban: position.get(c.id)! } : c
      )
    );

    if (cmd.statut !== cible.statut) {
      const res = await fetch(`/api/commandes/${cmd.id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "deplacer", saisie: { statut: cible.statut } }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCommandes(avant);
        toast({ title: "Déplacement refusé", description: data.error, variant: "error" });
        return;
      }
      toast({ title: `${cmd.numero_commande} : ${cmd.statut} → ${cible.statut}`, variant: "success" });
      if (cible.statut === STATUTS.PRETE_LIVRAISON) setTraceCmd(cmd);
      if (cible.statut === STATUTS.BL_EMIS) await emettreBon(cmd);
    }

    const res = await fetch("/api/commandes/ordre-kanban", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: ordre.map((c) => c.id) }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast({ title: "Position non enregistrée", description: data.error, variant: "error" });
    }
    load();
  }

  return (
    <div className="space-y-6">
      {peutDeplacer ? (
        <div role="note" className="flex gap-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden />
          <p>
            Ici, une commande change de statut <strong>sans les contrôles de la procédure</strong>. Glissez-la vers
            une autre colonne, ou choisissez « Déplacer vers… » sur sa carte : chaque changement est confirmé, puis
            noté dans l&apos;historique. Glissez-la plus haut ou plus bas dans sa colonne pour changer sa position.
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Vue en lecture seule : seul l&apos;administrateur peut déplacer une commande ici. Pour la faire avancer,
          passez par l&apos;onglet de votre métier ou par la fiche de la commande.
        </p>
      )}

      <div className="flex gap-4 overflow-x-auto pb-4">
        {STATUTS_PIPELINE.map((statut) => {
          const items = trierColonne(commandes.filter((c) => c.statut === statut));
          const total = items.reduce((s, c) => s + Number(c.prix_chip7 || 0), 0);
          const info = STATUT_INFO[statut];
          const cibleIci = dragged && survol?.statut === statut ? survol.index : null;
          // Position de chaque carte parmi celles de la colonne, la carte déplacée exclue
          const rang = new Map(items.filter((c) => c.id !== dragged?.id).map((c, i) => [c.id, i]));
          const indicateur = <div className="h-0.5 rounded-full bg-primary" />;
          return (
            <div
              key={statut}
              className="flex min-w-[260px] flex-1 flex-col"
              onDragOver={(e) => {
                e.preventDefault();
                if (dragged && survol?.statut !== statut) setSurvol({ statut, index: rang.size });
              }}
              onDragLeave={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                setSurvol((s) => (s?.statut === statut ? null : s));
              }}
              onDrop={handleDrop}
            >
              <Card
                className={cn("flex-1 border-t-[3px] transition-colors", cibleIci !== null && "bg-primary/5")}
                style={{ borderTopColor: info.couleur }}
              >
                <CardContent className="p-3">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-sm font-semibold">{statut}</span>
                    <Badge variant="neutral">{items.length}</Badge>
                  </div>
                  <p className="mb-3 text-[10px] uppercase tracking-wide text-muted-foreground">
                    {info.phase ?? "Hors flux"}
                    {total > 0 && ` · ${formatDA(total, 0)}`}
                  </p>
                  <div className="space-y-2">
                    {items.map((cmd) => (
                      <div key={cmd.id} className="space-y-2">
                      {cibleIci !== null && rang.get(cmd.id) === cibleIci && indicateur}
                      <div
                        draggable={peutDeplacer}
                        onDragStart={() => setDragged(cmd)}
                        onDragEnd={() => {
                          setDragged(null);
                          setSurvol(null);
                        }}
                        onDragOver={(e) => survolCarte(e, statut, cmd)}
                        className={cn(
                          "rounded-md border border-border bg-card p-3 transition-all",
                          peutDeplacer && "cursor-grab hover:border-primary hover:shadow-level-1-hover active:cursor-grabbing",
                          dragged?.id === cmd.id && "opacity-40"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <Link
                              href={`/app/commandes/${cmd.id}`}
                              className="font-mono text-xs font-medium text-primary hover:underline"
                            >
                              {cmd.numero_commande}
                            </Link>
                            {cmd.code_fichier && (
                              <span className="ml-1.5 font-mono text-[10px] text-muted-foreground" title="Code fichier">
                                {cmd.code_fichier}
                              </span>
                            )}
                            <p className="mt-0.5 truncate text-sm">{cmd.nom_fichier}</p>
                            <p className="text-xs text-muted-foreground">{cmd.client_nom || "—"}</p>
                          </div>
                          {peutDeplacer && <GripVertical className="h-4 w-4 shrink-0 text-muted-foreground/50" aria-hidden />}
                        </div>
                        {peutDeplacer && (
                          // Alternative au glisser, au clavier : même confirmation, carte placée en tête de colonne
                          <select
                            name={`deplacer-${cmd.id}`}
                            value=""
                            onChange={(e) => {
                              const vers = e.target.value as Statut;
                              if (vers) setAConfirmer({ cmd, cible: { statut: vers, index: 0 } });
                            }}
                            aria-label={`Déplacer ${cmd.numero_commande} vers…`}
                            className="mt-2 h-8 w-full rounded-md border border-input bg-white px-2 text-xs text-muted-foreground"
                          >
                            <option value="">Déplacer vers…</option>
                            {STATUTS_PIPELINE.filter((s) => s !== statut).map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        )}
                        {bons.get(cmd.id) && (
                          <a
                            href={cheminImpression.bonLivraison(bons.get(cmd.id)!.id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            draggable={false}
                            className="mt-2 inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-primary hover:bg-primary/5"
                            title="Imprimer le bon de livraison"
                          >
                            <FileText className="h-3 w-3" />
                            BL {bons.get(cmd.id)!.numero}
                          </a>
                        )}
                      </div>
                      </div>
                    ))}
                    {cibleIci !== null && cibleIci === rang.size && items.length > 0 && indicateur}
                    {items.length === 0 && (
                      <div className="rounded-md border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                        {peutDeplacer ? "Aucune commande : déposez-en une ici" : "Aucune commande à ce statut"}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          );
        })}
      </div>

      <Dialog open={aConfirmer !== null} onOpenChange={(o) => !o && !deplacementEnCours && setAConfirmer(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Déplacer {aConfirmer?.cmd.numero_commande} ?</DialogTitle>
            <DialogDescription>
              {aConfirmer?.cmd.statut} → {aConfirmer?.cible.statut}. Ce changement contourne les contrôles de la
              procédure ; il sera noté dans l&apos;historique de la commande.
              {aConfirmer?.cible.statut === STATUTS.BL_EMIS && " Un bon de livraison sera émis pour cette commande."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAConfirmer(null)} disabled={deplacementEnCours}>
              Annuler
            </Button>
            <Button onClick={() => void confirmerDeplacement()} disabled={deplacementEnCours}>
              {deplacementEnCours && <Loader2 className="h-4 w-4 animate-spin" />}
              Déplacer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={traceCmd !== null} onOpenChange={(o) => !o && !traceEnCours && fermerTrace()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Tracé de la commande {traceCmd?.numero_commande}</DialogTitle>
            <DialogDescription>
              La commande est prête pour livraison : ajoutez le fichier tracé à son dossier.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <input
              type="file"
              aria-label="Fichier tracé"
              className="block w-full text-sm"
              disabled={traceEnCours}
              onChange={(e) => setTraceFichier(e.target.files?.[0] ?? null)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={fermerTrace} disabled={traceEnCours}>
              Plus tard
            </Button>
            <Button onClick={deposerTrace} disabled={!traceFichier || traceEnCours}>
              {traceEnCours ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              Déposer le tracé
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
