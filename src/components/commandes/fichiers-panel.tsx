"use client";

import { useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  CheckCircle2, CircleDashed, Download, Eye, FileText, Loader2, Tag, Trash2, Upload,
} from "lucide-react";
import { cn, formatBytes, formatDate } from "@/lib/utils";
import { CAS_B, STATUTS } from "@/lib/workflow";
import { TYPES_FICHIER, libelleTypeFichier, type TypeFichier } from "@/lib/fichiers";
import { useToast } from "@/components/ui/toast";
import { ApercuFichierDialog, apercuPossible, type FichierApercu } from "@/components/commandes/apercu-fichier-dialog";

// ─────────────────────────── Contrat d'API (GET /api/commandes/[id]/fichiers) ───────────────────────────

export interface FichierEntry {
  id: number;
  nom_original: string;
  cle_stockage: string;
  taille: number;
  content_type: string | null;
  depose_par: string | null;
  created_at: string;
  /** Type du fichier (lib/fichiers `TYPES_FICHIER`) ; « AUTRE » par défaut. */
  type?: string | null;
}

/** Données de la commande utiles à l'aide « fichier attendu » (fiche commande, snake_case). */
export interface CommandePourFichiers {
  id: number;
  statut: string;
  type_entree: string;
  origine: string;
  mode_reception: string | null;
  trace_valide_le: string | null;
}

// ─────────────────────────── Libellés ───────────────────────────

const TYPE_BADGE: Record<string, string> = {
  TRACE_CLIENT: "badge-info",
  MODELE: "badge-system",
  TRACE_CONVERTI: "badge-info",
  FICHIER_MACHINE: "badge-priority",
  PREUVE_CONFIRMATION: "badge-warning",
  BL_SIGNE: "badge-success",
  PREUVE_LIVRAISON: "badge-success",
  AUTRE: "badge-neutral",
};

const typeDe = (f: FichierEntry): string => f.type || "AUTRE";
const libelleType = (t: string): string => libelleTypeFichier(t);

const selectClass = "flex h-9 rounded-md border border-input bg-white px-2 text-sm";

// ─────────────────────────── Fichiers attendus à l'étape courante ───────────────────────────

interface Attendu {
  /** Type proposé au dépôt. */
  type: TypeFichier;
  /** Types qui satisfont l'attente (par défaut : `type`). */
  acceptes?: TypeFichier[];
  raison: string;
  /** Requis par une condition de la procédure (sinon : recommandé). */
  requis: boolean;
}

/** Aide contextuelle : fichiers que la procédure attend au statut courant (miroir de lib/workflow). */
export function fichiersAttendus(c: CommandePourFichiers): Attendu[] {
  if (c.origine === "IMPORT") return [];
  const casB = c.type_entree === CAS_B;
  const trace: TypeFichier = casB ? "TRACE_CONVERTI" : "TRACE_CLIENT";

  switch (c.statut) {
    case STATUTS.RECUE:
      if (casB) {
        const l: Attendu[] = [
          { type: "MODELE", raison: "Modèle, dessin ou photo fourni par le client, à convertir par le service technique.", requis: false },
        ];
        if (!c.trace_valide_le) {
          l.push({
            type: "TRACE_CONVERTI",
            raison: "Tracé converti par le technique — à déposer avant « Tracé validé » (la conversion peut précéder le devis définitif).",
            requis: false,
          });
        }
        return l;
      }
      return [
        { type: "TRACE_CLIENT", raison: "Tracé fourni par le client — vérifié par le service technique à l'étape 5.", requis: false },
      ];
    case STATUTS.DEVIS_ENVOYE:
      return [
        {
          type: "PREUVE_CONFIRMATION",
          raison: "Capture WhatsApp, email ou bon de commande signé attestant l'accord du client.",
          requis: false,
        },
      ];
    case STATUTS.CONFIRMEE: {
      const l: Attendu[] = [];
      if (!c.trace_valide_le) {
        l.push({
          type: trace,
          raison: casB
            ? "Tracé converti par le technique — requis pour « Tracé validé (technique) »."
            : "Tracé fourni par le client — requis pour « Tracé validé (technique) ».",
          requis: true,
        });
      }
      l.push({
        type: "FICHIER_MACHINE",
        raison: "Fichier de production au format machine — requis pour lancer la production.",
        requis: true,
      });
      return l;
    }
    case STATUTS.BL_EMIS:
      return c.mode_reception === "RETRAIT"
        ? [{ type: "BL_SIGNE", raison: "Bon de livraison signé par le client — requis pour la remise en retrait.", requis: true }]
        : [];
    case STATUTS.EXPEDIEE:
      return [
        { type: "BL_SIGNE", raison: "Exemplaire du BL signé rapporté par le livreur — requis pour confirmer la livraison.", requis: true },
        { type: "PREUVE_LIVRAISON", raison: "Photo ou accusé de réception du livreur.", requis: false },
      ];
    case STATUTS.LIVREE:
      return [
        {
          type: trace,
          acceptes: ["TRACE_CLIENT", "TRACE_CONVERTI"],
          raison: "Tracé archivé — requis pour la clôture.",
          requis: true,
        },
        { type: "BL_SIGNE", raison: "Bon de livraison signé archivé avec le dossier.", requis: false },
      ];
    default:
      return [];
  }
}

// ─────────────────────────── Composant ───────────────────────────

export function FichiersPanel({
  commande,
  fichiers,
  onChange,
}: {
  commande: CommandePourFichiers;
  fichiers: FichierEntry[];
  /** Appelé après un dépôt, une suppression ou un reclassement (les conditions de la procédure en dépendent). */
  onChange: () => void;
}) {
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [typeChoisi, setTypeChoisi] = useState<string | null>(null);
  const [filtre, setFiltre] = useState<string | null>(null);
  const [depot, setDepot] = useState(false);
  const [reclasse, setReclasse] = useState<number | null>(null);
  const [apercu, setApercu] = useState<FichierApercu | null>(null);

  const compte: Record<string, number> = {};
  for (const f of fichiers) compte[typeDe(f)] = (compte[typeDe(f)] ?? 0) + 1;
  const present = (a: Attendu) => (a.acceptes ?? [a.type]).some((t) => (compte[t] ?? 0) > 0);

  const attendus = fichiersAttendus(commande);
  const premierManquant = attendus.find((a) => !present(a));
  // Tant que l'utilisateur n'a rien choisi, le type proposé est celui du premier fichier attendu manquant
  const typeDepot = typeChoisi ?? premierManquant?.type ?? "AUTRE";

  const typesPresents = TYPES_FICHIER.filter((t) => (compte[t] ?? 0) > 0);
  const filtreActif = filtre && (compte[filtre] ?? 0) > 0 ? filtre : null;
  const affiches = filtreActif ? fichiers.filter((f) => typeDe(f) === filtreActif) : fichiers;

  async function deposer(liste: FileList) {
    const type = typeDepot;
    setDepot(true);
    let ok = 0;
    for (const file of Array.from(liste)) {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("type", type);
      try {
        const res = await fetch(`/api/commandes/${commande.id}/fichiers`, { method: "POST", body: formData });
        const data = await res.json().catch(() => ({}));
        if (res.ok) ok++;
        else toast({ title: `Dépôt refusé — ${file.name}`, description: data.error, variant: "error" });
      } catch {
        toast({ title: `Dépôt impossible — ${file.name}`, description: "Serveur injoignable", variant: "error" });
      }
    }
    setDepot(false);
    if (inputRef.current) inputRef.current.value = "";
    if (ok > 0) {
      toast({
        title: ok > 1 ? `${ok} fichiers déposés` : "Fichier déposé",
        description: libelleType(type),
        variant: "success",
      });
      setTypeChoisi(null);
      onChange();
    }
  }

  function deposerType(t: TypeFichier) {
    setTypeChoisi(t);
    inputRef.current?.click();
  }

  async function telecharger(fichierId: number) {
    const res = await fetch(`/api/commandes/${commande.id}/fichiers/${fichierId}`);
    const data = await res.json().catch(() => ({}));
    if (data.url) window.open(data.url, "_blank");
    else toast({ title: "Téléchargement impossible", description: data.error, variant: "error" });
  }

  async function supprimer(f: FichierEntry) {
    if (!confirm(`Supprimer le fichier « ${f.nom_original} » ?`)) return;
    const res = await fetch(`/api/commandes/${commande.id}/fichiers/${f.id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      toast({ title: "Fichier supprimé", variant: "success" });
      onChange();
    } else {
      toast({ title: "Suppression refusée", description: data.error, variant: "error" });
    }
  }

  async function reclasser(f: FichierEntry, type: string) {
    setReclasse(null);
    if (type === typeDe(f)) return;
    const res = await fetch(`/api/commandes/${commande.id}/fichiers/${f.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      toast({ title: "Fichier reclassé", description: `${f.nom_original} → ${libelleType(type)}`, variant: "success" });
      onChange();
    } else {
      toast({ title: "Reclassement refusé", description: data.error, variant: "error" });
    }
  }

  return (
    <Card className="cmyk-border-top">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Fichiers ({fichiers.length})
          </CardTitle>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <select
              aria-label="Type du fichier à déposer"
              className={cn(selectClass, "min-w-0 flex-1 sm:w-56 sm:flex-none")}
              value={typeDepot}
              onChange={(e) => setTypeChoisi(e.target.value)}
              disabled={depot}
            >
              {TYPES_FICHIER.map((t) => (
                <option key={t} value={t}>
                  {libelleType(t)}
                </option>
              ))}
            </select>
            <input
              ref={inputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) deposer(e.target.files);
              }}
            />
            <Button variant="outline" size="sm" disabled={depot} onClick={() => inputRef.current?.click()}>
              {depot ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              Déposer
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Aide contextuelle */}
        {attendus.length > 0 && (
          <div className="rounded-md border border-primary/30 bg-primary/5 p-3">
            <p className="mb-2 text-xs font-semibold">Fichier attendu à cette étape</p>
            <ul className="space-y-2">
              {attendus.map((a) => {
                const ok = present(a);
                return (
                  <li key={a.type + a.raison} className="flex items-start gap-2 text-xs">
                    {ok ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green-600" />
                    ) : (
                      <CircleDashed className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", a.requis ? "text-destructive" : "text-amber-600")} />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        {libelleType(a.type)}
                        {!ok && (
                          <span className={cn("ml-1.5 font-normal", a.requis ? "text-destructive" : "text-amber-700")}>
                            {a.requis ? "(requis)" : "(recommandé)"}
                          </span>
                        )}
                      </p>
                      <p className="text-muted-foreground">{a.raison}</p>
                    </div>
                    {!ok && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 shrink-0 px-2 text-xs"
                        disabled={depot}
                        onClick={() => deposerType(a.type)}
                      >
                        <Upload className="h-3 w-3" />
                        Déposer
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Filtre par type */}
        {typesPresents.length > 1 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrer par type">
            <FiltreBouton actif={!filtreActif} onClick={() => setFiltre(null)}>
              Tous ({fichiers.length})
            </FiltreBouton>
            {typesPresents.map((t) => (
              <FiltreBouton key={t} actif={filtreActif === t} onClick={() => setFiltre(t)}>
                {libelleType(t)} ({compte[t]})
              </FiltreBouton>
            ))}
          </div>
        )}

        {/* Liste */}
        {fichiers.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Aucun fichier déposé</p>
        ) : (
          <div className="space-y-2">
            {affiches.map((f) => {
              const t = typeDe(f);
              return (
                <div key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border p-2">
                  <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium" title={f.nom_original}>
                      {f.nom_original}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatBytes(f.taille)} · par {f.depose_par || "—"} · {formatDate(f.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {reclasse === f.id ? (
                      <select
                        autoFocus
                        aria-label={`Reclasser ${f.nom_original}`}
                        className={cn(selectClass, "h-8 max-w-[220px] text-xs")}
                        defaultValue={t}
                        onChange={(e) => reclasser(f, e.target.value)}
                        onBlur={() => setReclasse(null)}
                        onKeyDown={(e) => e.key === "Escape" && setReclasse(null)}
                      >
                        {TYPES_FICHIER.map((x) => (
                          <option key={x} value={x}>
                            {libelleType(x)}
                          </option>
                        ))}
                        {!(TYPES_FICHIER as readonly string[]).includes(t) && <option value={t}>{t}</option>}
                      </select>
                    ) : (
                      <Badge className={cn("max-w-[220px] truncate", TYPE_BADGE[t] || "badge-neutral")} title={libelleType(t)}>
                        {libelleType(t)}
                      </Badge>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      title="Reclasser (changer le type)"
                      aria-label="Reclasser"
                      onClick={() => setReclasse(reclasse === f.id ? null : f.id)}
                    >
                      <Tag className="h-3.5 w-3.5" />
                    </Button>
                    {apercuPossible(f.nom_original) && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8"
                        title="Ouvrir le visualiseur"
                        onClick={() => setApercu({ commandeId: commande.id, fichierId: f.id, nom: f.nom_original })}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Aperçu
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      title="Télécharger"
                      aria-label="Télécharger"
                      onClick={() => telecharger(f.id)}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive"
                      title="Supprimer"
                      aria-label="Supprimer"
                      onClick={() => supprimer(f)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

      <ApercuFichierDialog fichier={apercu} onClose={() => setApercu(null)} onDownload={telecharger} />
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
        "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
        actif ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-muted"
      )}
    >
      {children}
    </button>
  );
}
