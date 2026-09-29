"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { CheckCircle2, ChevronRight, Clock, Inbox, Loader2, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn, formatDate } from "@/lib/utils";
import { ROLE_LABELS, STATUT_INFO, type Role, type Statut } from "@/lib/workflow";
import { estPrete, grouperParRole, rolesAffiches, type ElementFile } from "@/lib/file-travail";

const TOUS = "tous";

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
  const pretes = elements.filter(estPrete).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Ma file</h1>
          <p className="text-sm text-muted-foreground">
            Les actions de la procédure qui vous reviennent, commande par commande.
            {!loading && !erreur && elements.length > 0 && (
              <>
                {" "}
                <span className="font-medium text-foreground">
                  {pretes} commande{pretes > 1 ? "s" : ""} prête{pretes > 1 ? "s" : ""}
                </span>{" "}
                sur {elements.length}.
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
              {ROLE_LABELS[s.role]} ({s.elements.length})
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
          <Badge variant={pretes.length > 0 ? "success" : "neutral"}>
            {pretes.length} prête{pretes.length > 1 ? "s" : ""}
          </Badge>
          {enAttente.length > 0 && <Badge variant="neutral">{enAttente.length} en attente</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {elements.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Aucune commande pour ce rôle.</p>
        ) : (
          <>
            {pretes.length > 0 && (
              <ul className="space-y-2">
                {pretes.map((e) => (
                  <LigneCommande key={e.commandeId} e={e} />
                ))}
              </ul>
            )}
            {enAttente.length > 0 && (
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" />
                  En attente d&apos;une condition
                </p>
                <ul className="space-y-2">
                  {enAttente.map((e) => (
                    <LigneCommande key={e.commandeId} e={e} />
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function LigneCommande({ e }: { e: ElementFile }) {
  const info = STATUT_INFO[e.statut as Statut];
  return (
    <li className="rounded-md border p-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/app/commandes/${e.commandeId}`} className="font-mono text-sm font-semibold text-primary hover:underline">
              {e.numeroCommande}
            </Link>
            <span className="truncate text-sm">{e.clientNom || "Client non renseigné"}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>
              Étape {e.etape} — {e.etapeTitre}
            </span>
            <Badge className={cn("text-[10px]", info?.badge || "badge-neutral")}>{e.statut}</Badge>
            <span>Commande du {formatDate(e.dateCommande)}</span>
          </div>
        </div>
        <Button asChild variant="ghost" size="sm" className="shrink-0">
          <Link href={`/app/commandes/${e.commandeId}`}>
            Ouvrir
            <ChevronRight />
          </Link>
        </Button>
      </div>

      <ul className="mt-2 space-y-1.5">
        {e.actions.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-2 text-sm">
            {a.bloquee ? (
              <Clock className="h-4 w-4 shrink-0 text-amber-600" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600" />
            )}
            <span className={cn("font-medium", a.bloquee && "text-muted-foreground")}>{a.label}</span>
            {a.bloquee ? (
              <Badge variant="warning" className="max-w-full whitespace-normal font-normal">
                bloquée : {a.manquantes.join(" · ")}
              </Badge>
            ) : (
              <Badge variant="success">prête</Badge>
            )}
          </li>
        ))}
      </ul>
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
