"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { CheckCircle2, ChevronRight, Clock, Inbox, ListTodo, Loader2, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn, formatDA, formatDate } from "@/lib/utils";
import { ROLE_LABELS, STATUT_INFO, type Role, type Statut } from "@/lib/workflow";
import {
  aTraiter,
  estPrete,
  grouperParRole,
  rolesAffiches,
  surDevis,
  titreEtape,
  type ActionFile,
  type ElementFile,
} from "@/lib/file-travail";

const TOUS = "tous";

/**
 * Lien vers la fiche : une action faisable ouvre directement son formulaire (?action=),
 * sauf celles qui portent sur le devis (page du devis, à voir avant de valider) ; les autres lignes mènent à la section où se fait le travail (?section=). `retour=file` ramène ici ensuite.
 */
function lienFiche(e: ElementFile, a?: ActionFile): string {
  const base = `/app/commandes/${e.commandeId}?retour=file`;
  if (!a) return base;
  // Les actions sur le devis se traitent sur la page du devis, pas sur la fiche commande
  if (surDevis(a)) return `/app/devis/${e.commandeId}?retour=file`;
  return a.procedure && a.etat === "prete" && a.ancre === "procedure"
    ? `${base}&action=${encodeURIComponent(a.id)}`
    : `${base}&section=${a.ancre}`;
}

export default function MaFilePage() {
  const { data: session, status } = useSession();
  const [elements, setElements] = useState<ElementFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [filtre, setFiltre] = useState<string>(TOUS);

  const user = (session?.user ?? {}) as { role?: string; roles?: string[] };
  const estAdmin = user.role === "admin";
  // Clé stable : la session renvoie un nouveau tableau à chaque rendu
  const rolesCle = Array.isArray(user.roles) ? user.roles.join(",") : "";
  const roles = useMemo(() => rolesAffiches(rolesCle ? rolesCle.split(",") : [], estAdmin), [rolesCle, estAdmin]);

  const load = useCallback(async () => {
    setLoading(true);
    setErreur(null);
    try {
      const res = await fetch("/api/file");
      const data = await res.json().catch(() => null);
      if (!res.ok) setErreur(data?.error || "Impossible de charger la file de travail");
      setElements(Array.isArray(data?.elements) ? data.elements : []);
    } catch {
      setErreur("Serveur injoignable");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const sections = useMemo(() => grouperParRole(elements, roles), [elements, roles]);
  const affichees = filtre === TOUS ? sections : sections.filter((s) => s.role === filtre);
  const pretes = elements.filter(estPrete);
  const enRetard = pretes.filter((e) => e.enRetard).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Ma file</h1>
          <p className="text-sm text-muted-foreground">
            Ce que vous avez à faire, commande par commande, les plus urgentes d&apos;abord.
            {!loading && !erreur && elements.length > 0 && (
              <>
                {" "}
                <span className="font-medium text-foreground">
                  {pretes.length} commande{pretes.length > 1 ? "s" : ""} à traiter
                </span>{" "}
                sur {elements.length}
                {enRetard > 0 && (
                  <>
                    , dont <span className="font-medium text-destructive">{enRetard} en retard</span>
                  </>
                )}
                .
              </>
            )}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          {loading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          Actualiser
        </Button>
      </div>

      {/* Filtre par rôle (plusieurs rôles) */}
      {roles.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrer par rôle">
          <FiltreBouton actif={filtre === TOUS} onClick={() => setFiltre(TOUS)}>
            Tous les rôles
          </FiltreBouton>
          {sections.map((s) => (
            <FiltreBouton key={s.role} actif={filtre === s.role} onClick={() => setFiltre(s.role)}>
              {ROLE_LABELS[s.role]} ({s.elements.filter(estPrete).length})
            </FiltreBouton>
          ))}
        </div>
      )}

      {loading || status === "loading" ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Chargement…
          </CardContent>
        </Card>
      ) : erreur ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-destructive">{erreur}</CardContent>
        </Card>
      ) : roles.length === 0 ? (
        <EtatVide
          titre="Aucun rôle métier"
          texte="Aucun rôle de la procédure ne vous est attribué : demandez à un administrateur de vous en affecter un."
        />
      ) : elements.length === 0 ? (
        <EtatVide titre="Rien à faire pour le moment" texte="Aucune commande en cours n'attend une action de votre part." />
      ) : (
        affichees.map((s) => <SectionRole key={s.role} role={s.role} elements={s.elements} />)
      )}
    </div>
  );
}

function SectionRole({ role, elements }: { role: Role; elements: ElementFile[] }) {
  const pretes = elements.filter(estPrete);
  const enAttente = elements.filter((e) => !estPrete(e));

  return (
    <Card className="cmyk-border-top">
      <CardHeader className="pb-3">
        <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
          {ROLE_LABELS[role]}
          <Badge variant={pretes.length > 0 ? "success" : "neutral"}>{pretes.length} à traiter</Badge>
          {enAttente.length > 0 && <Badge variant="neutral">{enAttente.length} en attente</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {elements.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Aucune commande pour ce rôle.</p>
        ) : (
          <>
            {pretes.length > 0 ? (
              <ul className="space-y-2">
                {pretes.map((e) => (
                  <LigneCommande key={e.commandeId} e={e} />
                ))}
              </ul>
            ) : (
              <p className="py-2 text-center text-sm text-muted-foreground">Rien à traiter pour le moment.</p>
            )}
            {/* Replié : ces commandes dépendent d'un autre rôle ou d'une étape précédente */}
            {enAttente.length > 0 && (
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground">
                  <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" />
                  <Clock className="h-3.5 w-3.5" />
                  En attente ({enAttente.length})
                </summary>
                <ul className="mt-2 space-y-2">
                  {enAttente.map((e) => (
                    <LigneCommande key={e.commandeId} e={e} />
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function LigneCommande({ e }: { e: ElementFile }) {
  const info = STATUT_INFO[e.statut as Statut];
  // Le retard ne se signale que sur ce qui se traite maintenant
  const retard = e.enRetard && estPrete(e);
  // Que des actions sur le devis (ex. validation par le gérant) : la ligne présente le devis, pas la commande
  const devis = e.devis && e.actions.length > 0 && e.actions.every(surDevis) ? e.devis : null;
  const etape = devis ? Math.min(...e.actions.map((a) => a.etape)) : e.etape;
  return (
    <li className={cn("rounded-md border p-3", retard && "border-destructive/50 bg-destructive/5")}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {devis ? (
              <>
                <Link
                  href={`/app/devis/${e.commandeId}?retour=file`}
                  className="font-mono text-sm font-semibold text-primary hover:underline"
                >
                  Devis {devis.numero}
                  {devis.version > 1 && ` (v${devis.version})`}
                </Link>
                {devis.montant !== undefined && (
                  <span className="font-mono text-sm font-semibold">{formatDA(devis.montant)}</span>
                )}
              </>
            ) : (
              <Link href={lienFiche(e)} className="font-mono text-sm font-semibold text-primary hover:underline">
                {e.numeroCommande}
              </Link>
            )}
            <span className="truncate text-sm">{e.clientNom || "Client non renseigné"}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>
              Étape {etape} — {devis ? titreEtape(etape) : e.etapeTitre}
            </span>
            {devis ? (
              <>
                <Badge variant="neutral" className="text-[10px]">
                  Devis {devis.statut.toLowerCase()}
                </Badge>
                <span>Commande {e.numeroCommande}</span>
              </>
            ) : (
              <>
                <Badge className={cn("text-[10px]", info?.badge || "badge-neutral")}>{e.statut}</Badge>
                <span>Commande du {formatDate(e.dateCommande)}</span>
              </>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-xs">
          <span className="text-muted-foreground" title={`Dernière action le ${formatDate(e.depuis)}`}>
            {e.ageJ === 0 ? "aujourd'hui" : `depuis ${e.ageJ} j`}
          </span>
          {retard && (
            <Badge variant="danger" title={`Échéance : ${formatDate(e.echeance)}`}>
              en retard{e.retardJ > 0 ? ` de ${e.retardJ} j` : ""}
            </Badge>
          )}
        </div>
      </div>

      <ul className="mt-2 space-y-1.5">
        {e.actions.map((a) => (
          <LigneAction key={a.id} e={e} a={a} />
        ))}
      </ul>
    </li>
  );
}

function LigneAction({ e, a }: { e: ElementFile; a: ActionFile }) {
  // Conditions qui ne dépendent pas d'un simple dépôt ou d'une saisie de l'utilisateur
  const bloquantes = a.manquantes.filter((m) => !a.consignes.includes(m));

  if (!aTraiter(a)) {
    return (
      <li className="flex flex-wrap items-center gap-2 text-sm">
        <Clock className="h-4 w-4 shrink-0 text-amber-600" />
        <span className="font-medium text-muted-foreground">{a.label}</span>
        <Badge variant="warning" className="max-w-full whitespace-normal font-normal">
          bloquée : {bloquantes.join(" · ")}
        </Badge>
        {a.attend.length > 0 && (
          <span className="text-xs text-muted-foreground">
            attend : {a.attend.map((r) => ROLE_LABELS[r]).join(", ")}
          </span>
        )}
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      {a.etat === "prete" ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600" />
      ) : (
        <ListTodo className="h-4 w-4 shrink-0 text-primary" />
      )}
      <Link href={lienFiche(e, a)} className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline">
        {a.label}
        <ChevronRight className="h-3.5 w-3.5" />
      </Link>
      {a.montant !== undefined && <span className="font-mono text-xs font-semibold">{formatDA(a.montant)}</span>}
      {a.pour && <span className="text-xs text-muted-foreground">pour « {a.pour} »</span>}
      {a.etat === "a_faire" && (
        <Badge className="max-w-full whitespace-normal font-normal">à faire : {a.consignes.join(" · ")}</Badge>
      )}
    </li>
  );
}

function EtatVide({ titre, texte }: { titre: string; texte: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
        <Inbox className="h-10 w-10 text-muted-foreground" />
        <p className="font-semibold">{titre}</p>
        <p className="max-w-md text-sm text-muted-foreground">{texte}</p>
      </CardContent>
    </Card>
  );
}

function FiltreBouton({ actif, onClick, children }: { actif: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={actif}
      className={cn(
        "rounded-full border px-3 py-1 text-xs transition-colors",
        actif ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-muted"
      )}
    >
      {children}
    </button>
  );
}
