"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Info, KanbanSquare, List, Loader2, RefreshCw, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { ActionDialog, type ActionProposee } from "@/components/commandes/action-dialog";
import { cn } from "@/lib/utils";

/** Ce que tout onglet métier du Pipeline reçoit de son API (liste déjà triée). */
export interface LigneSuivi {
  id: number;
  numero: string;
  client: string | null;
  colonne: string;
}

/** Bouton d'une colonne : une action de la procédure (ou un lien), visible des rôles listés. */
export interface Bouton<T> {
  id: string;
  label: string;
  icone: ReactNode;
  roles: string[];
  principal?: boolean;
  si?: (f: T) => boolean;
  href?: (f: T) => string;
}

/** Un onglet métier : ses colonnes, ses boutons et son affichage ; le reste est commun. */
export interface ConfigSuivi<T extends LigneSuivi> {
  url: string;
  cleVue: string;
  colonnes: readonly { id: string; titre: string; aide: string }[];
  boutons: Record<string, Bouton<T>[]>;
  /** Action de la procédure déclenchée en glissant `f` vers `vers` (null : refusé, avec messageDeplacement). */
  deplacement: (f: T, vers: string) => string | null;
  messageDeplacement: string;
  resume: (nb: (colonne: string) => number) => string;
  recherche: (f: T) => (string | null)[];
  placeholder: string;
  /** Colonnes propres au métier, entre « État » et les boutons. */
  colonnesTable: { titre: string; className?: string; cellule: (f: T) => ReactNode }[];
  etat: (f: T) => ReactNode;
  carte?: (f: T) => ReactNode;
  details: (f: T) => ReactNode;
  liensDetail?: (f: T) => ReactNode;
}

type Vue = "liste" | "kanban";

export function SuiviBoard<T extends LigneSuivi>({ config }: { config: ConfigSuivi<T> }) {
  const { toast } = useToast();
  const router = useRouter();
  const { data: session } = useSession();
  const user = (session?.user ?? {}) as { role?: string; roles?: string[] };
  // Chacun ne voit que les boutons de son rôle ; l'admin et le gérant voient tout
  const voit = (b: Bouton<T>, f: T) =>
    (!b.si || b.si(f)) && (user.role === "admin" || !!user.roles?.some((r) => r === "gerant" || b.roles.includes(r)));

  const [formes, setFormes] = useState<T[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [vue, setVue] = useState<Vue>("liste");
  const [ouverte, setOuverte] = useState<{ commandeId: number; action: ActionProposee } | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [detail, setDetail] = useState<T | null>(null);
  const [filtre, setFiltre] = useState<string | null>(null);
  const [recherche, setRecherche] = useState("");

  useEffect(() => {
    try {
      if (localStorage.getItem(config.cleVue) === "kanban") setVue("kanban");
    } catch {
      // Stockage indisponible : vue liste par défaut
    }
  }, [config.cleVue]);

  function choisirVue(v: Vue) {
    setVue(v);
    try {
      localStorage.setItem(config.cleVue, v);
    } catch {
      // sans effet : le choix vaut pour cette visite
    }
  }

  const charger = useCallback(async () => {
    const res = await fetch(config.url).catch(() => null);
    const d = res ? await res.json().catch(() => null) : null;
    if (res?.ok && Array.isArray(d)) {
      setFormes(d);
      setErreur(null);
    } else {
      setErreur(d?.error || "Impossible de charger le suivi");
    }
  }, [config.url]);

  useEffect(() => {
    void charger();
  }, [charger]);

  // Conditions et champs viennent de la procédure : même formulaire que la fiche commande
  async function ouvrir(f: T, actionId: string) {
    const lien = config.boutons[f.colonne]?.find((b) => b.id === actionId)?.href;
    if (lien) return router.push(lien(f));
    setDetail(null);
    setEnCours(`${f.id}:${actionId}`);
    const res = await fetch(`/api/commandes/${f.id}/actions`).catch(() => null);
    const d = res ? await res.json().catch(() => null) : null;
    setEnCours(null);
    const action = (d?.actions as ActionProposee[] | undefined)?.find((a) => a.id === actionId);
    if (!res?.ok || !action) {
      toast({ title: "Action indisponible", description: d?.error ?? "La commande a changé : la page est rechargée.", variant: "error" });
      void charger();
      return;
    }
    if (!action.autorise) {
      toast({ title: action.label, description: "Votre rôle ne permet pas cette action.", variant: "error" });
      return;
    }
    setOuverte({ commandeId: f.id, action });
  }

  function deposer(f: T, vers: string) {
    if (f.colonne === vers) return;
    const action = config.deplacement(f, vers);
    if (!action) {
      toast({ title: "Déplacement impossible", description: config.messageDeplacement, variant: "error" });
      return;
    }
    void ouvrir(f, action);
  }

  const boutons = (f: T, compact = false) =>
    (config.boutons[f.colonne] ?? [])
      .filter((b) => voit(b, f))
      .map((b) => {
        const classe = compact ? "h-11 px-3" : "h-12 px-5 text-base";
        const variante = b.principal ? "default" : "outline";
        if (b.href)
          return (
            <Button key={b.id} asChild variant={variante} className={classe}>
              <Link href={b.href(f)}>
                {b.icone}
                {b.label}
              </Link>
            </Button>
          );
        return (
          <Button
            key={b.id}
            variant={variante}
            className={classe}
            disabled={enCours === `${f.id}:${b.id}`}
            onClick={() => void ouvrir(f, b.id)}
          >
            {enCours === `${f.id}:${b.id}` ? <Loader2 className="h-5 w-5 animate-spin" /> : b.icone}
            {b.label}
          </Button>
        );
      });

  const nb = (c: string) => formes?.filter((f) => f.colonne === c).length ?? 0;
  const titre = (c: string) => config.colonnes.find((x) => x.id === c)?.titre ?? c;
  const q = recherche.trim().toLowerCase();
  const lignes = (formes ?? []).filter(
    (f) => (!filtre || f.colonne === filtre) && (!q || config.recherche(f).some((v) => v?.toLowerCase().includes(q)))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm text-muted-foreground">{formes ? config.resume(nb) : "Chargement…"}</p>
        <div className="flex gap-2">
          <div className="inline-flex rounded-md border p-0.5" role="group" aria-label="Affichage">
            {(
              [
                ["liste", "Liste", <List key="l" className="h-4 w-4" />],
                ["kanban", "Kanban", <KanbanSquare key="k" className="h-4 w-4" />],
              ] as const
            ).map(([v, label, icone]) => (
              <Button
                key={v}
                variant={vue === v ? "default" : "ghost"}
                className="h-10"
                aria-pressed={vue === v}
                onClick={() => choisirVue(v)}
              >
                {icone} {label}
              </Button>
            ))}
          </div>
          <Button variant="outline" className="h-11" onClick={() => void charger()} aria-label="Actualiser">
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {erreur && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          {erreur}
        </p>
      )}

      {!formes && !erreur ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Chargement" />
        </div>
      ) : formes && vue === "liste" ? (
        <>
          {/* Compteurs par étape (cliquables = filtre), comme la liste des devis */}
          <div
            className={cn(
              "grid grid-cols-2 gap-3 sm:grid-cols-3",
              config.colonnes.length > 4 ? "lg:grid-cols-6" : "lg:grid-cols-4"
            )}
          >
            {config.colonnes.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setFiltre(filtre === c.id ? null : c.id)}
                aria-pressed={filtre === c.id}
                title={`${c.aide}. Cliquer pour ne montrer que cette étape.`}
                className="group rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card
                  className={cn(
                    "cmyk-border-top h-full transition-colors group-hover:border-primary/60",
                    filtre === c.id && "border-primary bg-primary/5"
                  )}
                >
                  <CardContent className="flex h-full flex-col justify-between gap-1 p-4">
                    <p className="text-xs text-muted-foreground">{c.titre}</p>
                    <p className={cn("text-2xl font-bold tabular-nums", nb(c.id) === 0 && "text-muted-foreground/60")}>
                      {nb(c.id)}
                    </p>
                  </CardContent>
                </Card>
              </button>
            ))}
          </div>

          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 p-4">
              <div className="relative min-w-[200px] flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  name="recherche"
                  aria-label="Rechercher"
                  placeholder={config.placeholder}
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  className="pl-10"
                />
              </div>
              {filtre && (
                <Button variant="outline" className="h-11" onClick={() => setFiltre(null)}>
                  Étape : {titre(filtre)}
                  <X className="h-4 w-4" aria-label="Effacer le filtre" />
                </Button>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Commande</TableHead>
                    <TableHead>Client</TableHead>
                    <TableHead>Étape</TableHead>
                    <TableHead>État</TableHead>
                    {config.colonnesTable.map((c) => (
                      <TableHead key={c.titre} className={c.className}>
                        {c.titre}
                      </TableHead>
                    ))}
                    <TableHead className="w-px" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lignes.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5 + config.colonnesTable.length} className="py-8 text-center text-muted-foreground">
                        {filtre || q ? (
                          <>
                            Aucune commande ne correspond.{" "}
                            <button
                              type="button"
                              className="font-medium text-primary hover:underline"
                              onClick={() => {
                                setFiltre(null);
                                setRecherche("");
                              }}
                            >
                              Tout afficher
                            </button>
                          </>
                        ) : (
                          "Aucune commande en cours : rien à faire ici pour le moment."
                        )}
                      </TableCell>
                    </TableRow>
                  ) : (
                    lignes.map((f) => (
                      <TableRow key={f.id}>
                        <TableCell className="font-mono text-xs font-medium">
                          <Link href={`/app/commandes/${f.id}`} className="text-primary hover:underline">
                            {f.numero}
                          </Link>
                        </TableCell>
                        <TableCell>{f.client ?? "—"}</TableCell>
                        <TableCell className="text-xs">{titre(f.colonne)}</TableCell>
                        <TableCell>{config.etat(f)}</TableCell>
                        {config.colonnesTable.map((c) => (
                          <TableCell key={c.titre} className={cn("text-xs text-muted-foreground", c.className)}>
                            {c.cellule(f)}
                          </TableCell>
                        ))}
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            {boutons(f, true)}
                            <Button
                              variant="ghost"
                              className="h-11 w-11 p-0"
                              onClick={() => setDetail(f)}
                              aria-label={`Détails de ${f.numero}`}
                            >
                              <Info className="h-5 w-5" />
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
        </>
      ) : (
        formes && <Kanban config={config} formes={formes} boutons={(f) => boutons(f, true)} onDeposer={deposer} />
      )}

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-w-lg">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="font-mono text-2xl">{detail.numero}</DialogTitle>
                <DialogDescription>{detail.client ?? "—"}</DialogDescription>
              </DialogHeader>
              {config.details(detail)}
              <div className="flex flex-wrap gap-2">
                {boutons(detail)}
                {config.liensDetail?.(detail)}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ActionDialog
        commandeId={ouverte?.commandeId ?? 0}
        action={ouverte?.action ?? null}
        onClose={() => setOuverte(null)}
        onDone={() => {
          setOuverte(null);
          void charger();
        }}
      />
    </div>
  );
}

function Kanban<T extends LigneSuivi>({
  config,
  formes,
  boutons,
  onDeposer,
}: {
  config: ConfigSuivi<T>;
  formes: T[];
  boutons: (f: T) => ReactNode;
  onDeposer: (f: T, vers: string) => void;
}) {
  const [glissee, setGlissee] = useState<T | null>(null);
  const [survol, setSurvol] = useState<string | null>(null);

  return (
    <div className="flex gap-4 overflow-x-auto pb-4">
      {config.colonnes.map((c) => {
        const items = formes.filter((f) => f.colonne === c.id);
        return (
          <div
            key={c.id}
            className="flex min-w-[200px] flex-1 flex-col"
            onDragOver={(e) => {
              e.preventDefault();
              setSurvol(c.id);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setSurvol((s) => (s === c.id ? null : s));
            }}
            onDrop={() => {
              if (glissee) onDeposer(glissee, c.id);
              setGlissee(null);
              setSurvol(null);
            }}
          >
            <Card className={cn("flex-1 transition-colors", survol === c.id && glissee?.colonne !== c.id && "bg-primary/5")}>
              <CardContent className="p-3">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-sm font-semibold">{c.titre}</span>
                  <Badge variant="neutral">{items.length}</Badge>
                </div>
                <p className="mb-3 text-xs text-muted-foreground">{c.aide}</p>
                <div className="space-y-2">
                  {items.map((f) => (
                    <div
                      key={f.id}
                      draggable
                      onDragStart={() => setGlissee(f)}
                      onDragEnd={() => {
                        setGlissee(null);
                        setSurvol(null);
                      }}
                      className={cn(
                        "cursor-grab space-y-2 rounded-md border bg-card p-3 hover:border-primary active:cursor-grabbing",
                        glissee?.id === f.id && "opacity-40"
                      )}
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/app/commandes/${f.id}`}
                          draggable={false}
                          className="font-mono text-sm font-semibold text-primary hover:underline"
                        >
                          {f.numero}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground" title={f.client ?? undefined}>
                          {f.client ?? "—"}
                        </p>
                      </div>
                      <div>{config.etat(f)}</div>
                      {config.carte?.(f)}
                      <div className="flex flex-wrap gap-1.5">{boutons(f)}</div>
                      <DeplacerVers config={config} f={f} onDeposer={onDeposer} />
                    </div>
                  ))}
                  {items.length === 0 && (
                    <p className="rounded-md border border-dashed py-6 text-center text-xs text-muted-foreground">
                      Rien à cette étape
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        );
      })}
    </div>
  );
}

/** Alternative au glisser, au clavier : seules les étapes permises par la procédure sont proposées. */
function DeplacerVers<T extends LigneSuivi>({
  config,
  f,
  onDeposer,
}: {
  config: ConfigSuivi<T>;
  f: T;
  onDeposer: (f: T, vers: string) => void;
}) {
  const cibles = config.colonnes.filter((c) => c.id !== f.colonne && config.deplacement(f, c.id));
  if (cibles.length === 0) return null;
  return (
    <select
      name={`deplacer-${f.id}`}
      value=""
      onChange={(e) => e.target.value && onDeposer(f, e.target.value)}
      aria-label={`Déplacer ${f.numero} vers…`}
      className="h-8 w-full rounded-md border border-input bg-white px-2 text-xs text-muted-foreground"
    >
      <option value="">Déplacer vers…</option>
      {cibles.map((c) => (
        <option key={c.id} value={c.id}>
          {c.titre}
        </option>
      ))}
    </select>
  );
}

/** « 1 livrée », « 2 livrées » : accord du participe dans les résumés des onglets. */
export function accord(n: number, mot: string) {
  return `${n} ${mot}${n > 1 ? "s" : ""}`;
}

/** Pastille d'état commune aux onglets : verte quand c'est prêt, ambre quand on attend quelque chose. */
export function Pastille({ ton, children, title }: { ton: "ok" | "attente" | "retard" | "neutre"; children: ReactNode; title?: string }) {
  const couleurs = {
    ok: "bg-green-100 text-green-800",
    attente: "bg-amber-100 text-amber-900",
    retard: "bg-red-100 text-red-800",
    neutre: "bg-muted text-muted-foreground",
  };
  return (
    <span title={title} className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold", couleurs[ton])}>
      {children}
    </span>
  );
}
