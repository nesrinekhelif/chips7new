import {
  Card, CardContent, CardHeader, CardTitle, CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowRight, BookOpen, Lock, Users } from "lucide-react";
import {
  ETAPES, ROLE_LABELS, STATUTS, STATUTS_COMMANDE, STATUT_INFO, getAction,
  type ActionDef, type Phase, type Role,
} from "@/lib/workflow";
import { actionsEtape, champsRequis, conditionsDecrites, responsabilites } from "@/lib/processus";

// Page générée depuis lib/workflow (étapes, actions, rôles, conditions, statuts) :
// elle reste conforme à ce que l'application applique. Seuls les encarts métier sont rédigés ici.

const PHASE_COULEUR: Record<Phase, string> = {
  Commerciale: "border-l-blue-500",
  Technique: "border-l-teal-500",
  Production: "border-l-green-600",
  Logistique: "border-l-amber-500",
  Clôture: "border-l-orange-600",
};

const PHASES = Array.from(new Set(ETAPES.map((e) => e.phase)));
const roles = (liste: readonly Role[]) => liste.map((r) => ROLE_LABELS[r]).join(", ") || "Administrateur seul";

/** Statuts de départ d'une action (tous : « tout statut »). */
function depuis(a: ActionDef): string {
  return a.de.length === STATUTS_COMMANDE.length ? "tout statut" : a.de.join(", ");
}

function ActionLigne({ a }: { a: ActionDef }) {
  const conditions = conditionsDecrites(a);
  const champs = champsRequis(a);
  return (
    <li className="rounded-md bg-background/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{a.label}</span>
        {a.vers ? (
          <span className="flex items-center gap-1 text-xs">
            <ArrowRight className="h-3 w-3" />
            <Badge className={STATUT_INFO[a.vers].badge}>{a.vers}</Badge>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">(statut inchangé)</span>
        )}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{a.description}</p>
      <dl className="mt-2 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[auto_1fr]">
        <dt className="font-medium text-muted-foreground">Rôles</dt>
        <dd>{roles(a.roles)}</dd>
        <dt className="font-medium text-muted-foreground">Depuis</dt>
        <dd>{depuis(a)}</dd>
        {champs.length > 0 && (
          <>
            <dt className="font-medium text-muted-foreground">À saisir</dt>
            <dd>{champs.join(" · ")}</dd>
          </>
        )}
        {conditions.length > 0 && (
          <>
            <dt className="font-medium text-muted-foreground">Conditions</dt>
            <dd>
              <ul className="space-y-0.5">
                {conditions.map((c) => (
                  <li key={c} className="flex items-start gap-1.5">
                    <Lock className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" />
                    {c}
                  </li>
                ))}
              </ul>
            </dd>
          </>
        )}
      </dl>
    </li>
  );
}

export default function ProcessusPage() {
  const transverses = actionsEtape(0);
  const cloture = getAction("cloturer");
  const regleOr = cloture ? conditionsDecrites(cloture) : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Processus</h1>
        <p className="text-sm text-muted-foreground">
          Procédure de gestion des commandes CHIP7-PROC-CMD-001 — {ETAPES.length} étapes, {PHASES.length} phases,{" "}
          {STATUTS_COMMANDE.length} statuts
        </p>
      </div>

      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle>Principe directeur</CardTitle>
          <CardDescription>
            Aucune commande ne circule sans document associé. Une commande n&apos;avance que par les
            actions de la procédure : chaque action vérifie ses conditions et le rôle de l&apos;utilisateur
            (un administrateur a tous les droits), puis est tracée dans l&apos;historique.
          </CardDescription>
        </CardHeader>
      </Card>

      {/* Étapes */}
      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle>Procédure détaillée</CardTitle>
          <CardDescription>
            Actions de chaque étape : rôles autorisés, statuts de départ, saisie obligatoire, conditions bloquantes et statut atteint
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {ETAPES.map((etape) => (
            <div key={etape.num} className={`rounded-md border-l-4 ${PHASE_COULEUR[etape.phase]} bg-muted/30 p-3 sm:p-4`}>
              <div className="mb-2 flex flex-wrap items-center gap-2 sm:gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                  {etape.num}
                </span>
                <h3 className="font-semibold">{etape.titre}</h3>
                <Badge variant="neutral">Phase {etape.phase.toLowerCase()}</Badge>
                <span className="text-xs text-muted-foreground">Responsable : {roles(etape.roles)}</span>
              </div>
              <ul className="space-y-2 text-sm">
                {actionsEtape(etape.num).map((a) => (
                  <ActionLigne key={a.id} a={a} />
                ))}
              </ul>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Actions hors étape */}
      {transverses.length > 0 && (
        <Card className="cmyk-border-top">
          <CardHeader>
            <CardTitle>Actions transverses</CardTitle>
            <CardDescription>Avenant, annulation et corrections : possibles à plusieurs étapes</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {transverses.map((a) => (
                <ActionLigne key={a.id} a={a} />
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Glossaire des statuts */}
      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle>Glossaire des statuts de commande</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-2">
            {STATUTS_COMMANDE.map((s) => (
              <div key={s} className="flex items-start gap-3 text-sm">
                <Badge className={`${STATUT_INFO[s].badge} shrink-0`}>{s}</Badge>
                <span className="text-muted-foreground">
                  {STATUT_INFO[s].description}
                  {STATUT_INFO[s].phase && <span className="text-xs"> — phase {STATUT_INFO[s].phase?.toLowerCase()}</span>}
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Rôles */}
      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            Rôles et responsabilités
          </CardTitle>
          <CardDescription>Un utilisateur peut cumuler plusieurs rôles ; un administrateur a tous les droits</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            {responsabilites().map((r) => (
              <div key={r.role} className="rounded-md border p-3 text-sm">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">{ROLE_LABELS[r.role]}</h3>
                  {r.etapes.length > 0 && (
                    <span className="text-xs text-muted-foreground">
                      Responsable des étapes {r.etapes.join(", ")}
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">{r.actions.join(" · ") || "Aucune action"}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Encarts métier */}
      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" />
            Règles métier
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <h4 className="font-semibold">Règle d&apos;or de clôture</h4>
              <p className="text-xs text-muted-foreground">
                Passage à « {STATUTS.CLOTUREE} » seulement si toutes ces conditions sont remplies (sinon la commande reste en cours) :
              </p>
              <ul className="space-y-1 text-muted-foreground">
                {regleOr.map((c) => (
                  <li key={c}>• {c}</li>
                ))}
              </ul>
            </div>
            <div className="space-y-2">
              <h4 className="font-semibold">Facture et TVA</h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• Commande « avec facture » : montants HT, TVA et TTC ; facture émise après le bon de livraison</li>
                <li>• Client qui paie en espèces : sans facture, donc sans TVA</li>
                <li>• Une facture n&apos;est jamais supprimée : elle est annulée (motif) puis réémise</li>
                <li>• Montant modifié après confirmation : avenant validé par le gérant</li>
              </ul>
            </div>
            <div className="space-y-2">
              <h4 className="font-semibold">Numérotation</h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• Code commande à 5 chiffres par année : 01545/26</li>
                <li>• Le devis reprend ce numéro préfixé D ; l’ordre de production et le bon de livraison reprennent ce code (D12/2026, OP / BL C12/2026)</li>
                <li>• Factures et reçus ont leur propre suite, sans trou (FAC 00012/26, REC 00031/26)</li>
              </ul>
            </div>
            <div className="space-y-2">
              <h4 className="font-semibold">Gestion financière</h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• Les versements suivent le principe FIFO (plus ancienne commande d&apos;abord)</li>
                <li>• Les affectations ne sont jamais supprimées, seulement « retirées »</li>
                <li>• Un avoir nécessite obligatoirement un motif</li>
              </ul>
            </div>
            <div className="space-y-2 md:col-span-2">
              <h4 className="font-semibold">Traçabilité du tracé (11b)</h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• Tracés client, convertis et fichiers machine restent archivés avec leur commande (Base de tracés)</li>
                <li>
                  • Recommande rapide (administration, gérant) : nouvelle commande « {STATUTS.RECUE} » pour le même client,
                  mêmes caractéristiques et copie des tracés (cas A) ; le devis est refait
                </li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
