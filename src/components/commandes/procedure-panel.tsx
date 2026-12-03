"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CarteEnChargement } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { Check, FileText, Lock, Route, Truck } from "lucide-react";
import { cn } from "@/lib/utils";
import { ETAPES, ROLE_LABELS, STATUTS, type Role } from "@/lib/workflow";
import { ActionDialog, AvertissementsListe, ConditionsListe, type ActionProposee } from "./action-dialog";

/** Émission du BL : remplacée par la page « Bons de livraison » (BL groupé, décision du 2026-10-04). */
const BL = "emettre_bl";

export interface EtatProcedure {
  statut: string;
  etape: number;
  actions: ActionProposee[];
}

/** Actions affichées en cartes (hors « forcer », « annuler » et actions réservées au pipeline / au BL). */
function actionsPrincipales(etat: EtatProcedure) {
  return etat.actions.filter((a) => !["forcer", "annuler", "deplacer", "changer_mode"].includes(a.id));
}

/** Pas encore de brouillon de devis : le devis se compose dans la section Devis. */
export function devisAPreparer(etat: EtatProcedure) {
  return (
    etat.statut === STATUTS.RECUE &&
    etat.etape <= 2 &&
    !etat.actions.some((a) => ["soumettre_devis", "valider_devis", "ajuster_devis"].includes(a.id))
  );
}

/**
 * Action mise en avant (carte soulignée, bouton principal de l'en-tête de la fiche) :
 * la première que l'utilisateur peut faire tout de suite, sinon la première de son rôle.
 * Une action destructive (annuler la facture…) n'est jamais mise en avant.
 */
export function actionPrincipale(etat: EtatProcedure): ActionProposee | null {
  const principales = actionsPrincipales(etat).filter((a) => a.variante !== "destructive");
  return (
    principales.find((a) => a.autorise && a.conditions.every((c) => c.ok)) ??
    principales.find((a) => a.autorise) ??
    null
  );
}

/**
 * Frise des 11 étapes + actions possibles à l'étape courante (lib/workflow).
 * `actionInitiale` (lien depuis « Ma file ») : son formulaire s'ouvre dès le chargement si l'action est faisable.
 */
export function ProcedurePanel({
  commandeId,
  onChange,
  actionInitiale,
  onActionInitialeLue,
  onEtat,
  dates,
}: {
  commandeId: number | string;
  onChange: () => void;
  actionInitiale?: string | null;
  onActionInitialeLue?: () => void;
  /** État chargé (l'en-tête de la fiche en tire son bouton principal). */
  onEtat?: (etat: EtatProcedure) => void;
  /** Date affichée sous chaque étape (numéro d'étape → libellé). */
  dates?: Record<number, string | null>;
}) {
  const [etat, setEtat] = useState<EtatProcedure | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouverte, setOuverte] = useState<ActionProposee | null>(null);

  const charger = useCallback(async () => {
    const res = await fetch(`/api/commandes/${commandeId}/actions`).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    if (res?.ok) {
      setEtat(d);
      onEtat?.(d);
      setErreur(null);
    } else {
      setErreur(d.error || "Impossible de charger la procédure");
    }
  }, [commandeId, onEtat]);

  useEffect(() => {
    charger();
  }, [charger]);

  // Une seule fois : le parent oublie l'action demandée dès qu'elle a été lue
  useEffect(() => {
    if (!etat || !actionInitiale) return;
    const a = etat.actions.find((x) => x.id === actionInitiale);
    if (a && a.id !== BL && a.autorise && a.conditions.every((c) => c.ok)) setOuverte(a);
    onActionInitialeLue?.();
  }, [etat, actionInitiale, onActionInitialeLue]);

  if (!etat && erreur) {
    return (
      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Route className="h-5 w-5" />
            Procédure
          </CardTitle>
          <CardDescription className="text-destructive">{erreur}</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  if (!etat) return <CarteEnChargement icone={<Route className="h-5 w-5" />} titre="Procédure" />;

  const annulee = etat.statut === STATUTS.ANNULEE;
  // « Forcer » reste accessible mais discret, en bas du panneau
  // « deplacer » : réservé au pipeline ; « changer_mode » : le mode se règle sur le bon de livraison
  const principales = actionsPrincipales(etat);
  const secondaires = etat.actions.filter((a) => a.id === "forcer" || a.id === "annuler");
  const devisPrepa = devisAPreparer(etat);
  // Le devis à préparer passe avant tout ; sinon l'action faisable en premier est soulignée
  const enAvant = devisPrepa ? null : actionPrincipale(etat);

  return (
    <Card className="cmyk-border-top">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Route className="h-5 w-5" />
          Procédure
        </CardTitle>
        <CardDescription>
          {annulee
            ? "Commande annulée"
            : etat.etape >= 12
              ? "Procédure terminée — commande clôturée"
              : `Étape ${etat.etape} / 11 — ${ETAPES[etat.etape - 1]?.titre ?? ""}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Frise des étapes */}
        <ol className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-11">
          {ETAPES.map((e) => {
            const faite = !annulee && etat.etape > e.num;
            const courante = !annulee && etat.etape === e.num;
            const date = dates?.[e.num];
            return (
              <li
                key={e.num}
                className="flex flex-col items-center gap-1 text-center"
                title={date ? `${e.titre} — ${date}` : e.titre}
              >
                <span
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-full border-2 text-xs font-bold",
                    faite && "border-green-600 bg-green-600 text-white",
                    courante && "border-primary bg-primary text-primary-foreground",
                    !faite && !courante && "border-border text-muted-foreground"
                  )}
                >
                  {faite ? <Check className="h-4 w-4" /> : e.num}
                </span>
                <span className={cn("text-[10px] leading-tight", courante ? "font-semibold" : "text-muted-foreground")}>
                  {e.titre}
                </span>
                {date && (faite || courante) && (
                  <span className="text-[10px] leading-tight text-muted-foreground tabular-nums">{date}</span>
                )}
              </li>
            );
          })}
        </ol>

        {/* Actions de l'étape */}
        {(principales.length > 0 || devisPrepa) && (
          <div className="grid gap-3 md:grid-cols-2">
            {devisPrepa && (
              <div className="flex flex-col gap-2 rounded-md border border-primary/40 bg-primary/5 p-3">
                <div>
                  <p className="text-sm font-semibold">Préparer le devis</p>
                  <p className="text-xs text-muted-foreground">
                    Composez les lignes du devis puis enregistrez le brouillon : il pourra ensuite être soumis au gérant.
                  </p>
                </div>
                <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                  <span className="text-[10px] text-muted-foreground">
                    {ROLE_LABELS.administration} · {ROLE_LABELS.gerant}
                  </span>
                  <Button
                    size="sm"
                    onClick={() =>
                      document.getElementById("section-devis")?.scrollIntoView({ behavior: "smooth", block: "start" })
                    }
                  >
                    <FileText />
                    Préparer le devis
                  </Button>
                </div>
              </div>
            )}
            {principales.map((a) => {
              const bloque = a.conditions.some((c) => !c.ok);
              const enTete = a.id === enAvant?.id;
              return (
                <div
                  key={a.id}
                  className={cn(
                    "flex flex-col gap-2 rounded-md border p-3",
                    enTete && "border-primary/40 bg-primary/5"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">{a.label}</p>
                      <p className="text-xs text-muted-foreground">{a.description}</p>
                    </div>
                    {a.vers && <Badge variant="neutral" className="shrink-0 text-[10px]">→ {a.vers}</Badge>}
                  </div>
                  <ConditionsListe conditions={a.conditions} />
                  <AvertissementsListe avertissements={a.avertissements} />
                  <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                    <span className="text-[10px] text-muted-foreground">
                      {a.roles.map((r) => ROLE_LABELS[r as Role] ?? r).join(" · ")}
                    </span>
                    {a.id === BL ? (
                      // Le bon de livraison se crée dans « Bons de livraison » (plusieurs commandes d'un client possibles)
                      <Button size="sm" variant={enTete ? "default" : "outline"} asChild>
                        <Link href={`/app/livraisons?commande=${commandeId}`}>
                          <Truck />
                          Créer le bon de livraison
                        </Link>
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant={a.variante === "destructive" ? "destructive" : enTete ? "default" : "outline"}
                        disabled={!a.autorise || bloque}
                        onClick={() => setOuverte(a)}
                        title={!a.autorise ? "Votre rôle ne permet pas cette action" : undefined}
                      >
                        {!a.autorise && <Lock />}
                        {a.label}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {secondaires.some((a) => a.autorise) && (
          <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
            {secondaires
              .filter((a) => a.autorise)
              .map((a) => (
                <Button key={a.id} size="sm" variant="ghost" className={a.variante === "destructive" ? "text-destructive" : ""} onClick={() => setOuverte(a)}>
                  {a.label}
                </Button>
              ))}
          </div>
        )}
      </CardContent>

      <ActionDialog
        commandeId={commandeId}
        action={ouverte}
        onClose={() => setOuverte(null)}
        onDone={() => {
          setOuverte(null);
          charger();
          onChange();
        }}
      />
    </Card>
  );
}
