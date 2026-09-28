"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Card, CardContent, CardHeader, CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  ArrowLeft, ArrowRight, Upload, Download, Trash2, CheckCircle, XCircle,
  FileText, History, Wallet,
} from "lucide-react";
import {
  formatDA, formatDate, formatBytes, STATUT_BADGE,
} from "@/lib/utils";
import { CAS_B } from "@/lib/workflow";
import { ProcedurePanel } from "@/components/commandes/procedure-panel";
import { DevisPanel } from "@/components/commandes/devis-panel";
import { useToast } from "@/components/ui/toast";

interface CommandeDetail {
  id: number;
  numero_commande: string;
  client_nom: string | null;
  client_id: number | null;
  client_tel: string | null;
  nom_fichier: string;
  date_commande: string;
  statut: string;
  fichier_recu: boolean;
  saisi_par: string;
  prix_chip7: number;
  prix_public: number;
  verse: number;
  reste_a_payer: number;
  observation: string | null;
  delai_enlevement_j: number;
  type_carton: string | null;
  type_machine: string | null;
  longueur_mm: number | null;
  largeur_mm: number | null;
  surface_m2: number | null;
  metrage_coupant_mm: number;
  metrage_rainant_mm: number;
  metrage_perforant_mm: number;
  metrage_mousse_noire_mm: number;
  metrage_mousse_mm: number;
  effet_miroir: boolean;
  largeur_contour_mm: number;
  date_reception_technique: string | null;
  date_production: string | null;
  date_recuperation: string | null;
  date_logistique: string | null;
  date_livraison: string | null;
  code_fichier: string | null;
  origine: string;
  canal_reception: string | null;
  type_entree: string;
  avec_facture: boolean;
  quantite: number;
  recu_par: string | null;
  devis_valide_le: string | null;
  devis_valide_par: string | null;
  date_devis_envoye: string | null;
  date_confirmation: string | null;
  preuve_confirmation: string | null;
  trace_valide_le: string | null;
  trace_valide_client_le: string | null;
  date_fin_production: string | null;
  mode_reception: string | null;
  adresse_livraison: string | null;
  livreur_nom: string | null;
  recu_par_nom: string | null;
  date_expedition: string | null;
  date_cloture: string | null;
  date_annulation: string | null;
  motif_annulation: string | null;
}

interface HistoriqueEntry {
  id: number;
  ancien_statut: string | null;
  nouveau_statut: string | null;
  date_changement: string;
  commentaire: string | null;
  par: string | null;
}

interface FichierEntry {
  id: number;
  nom_original: string;
  cle_stockage: string;
  taille: number;
  content_type: string | null;
  depose_par: string | null;
  created_at: string;
}

export default function CommandeDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const { toast } = useToast();

  const [commande, setCommande] = useState<CommandeDetail | null>(null);
  const [historique, setHistorique] = useState<HistoriqueEntry[]>([]);
  const [fichiers, setFichiers] = useState<FichierEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPaiement, setShowPaiement] = useState(false);
  // Incrémenté après un dépôt / une suppression de fichier : les conditions de la procédure en dépendent
  const [version, setVersion] = useState(0);
  // Incrémenté après une action de procédure : la section Devis se recharge (statut, versions…)
  const [devisRefresh, setDevisRefresh] = useState(0);

  const load = useCallback(async () => {
    const [cmdRes, fichRes] = await Promise.all([
      fetch(`/api/commandes/${id}`),
      fetch(`/api/commandes/${id}/fichiers`),
    ]);
    if (cmdRes.ok) {
      const cmdData = await cmdRes.json();
      setCommande(cmdData);
      setHistorique(Array.isArray(cmdData.historique) ? cmdData.historique : []);
    } else {
      setCommande(null);
    }
    const fichData = await fichRes.json();
    setFichiers(Array.isArray(fichData) ? fichData : []);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    if (id) load();
  }, [id, load]);

  async function handleSolder() {
    const res = await fetch(`/api/commandes/${id}/paiement`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "solder" }),
    });
    const data = await res.json();
    if (res.ok) {
      toast({ title: "Commande soldee", description: data.message, variant: "success" });
      setShowPaiement(false);
      load();
    } else {
      toast({ title: "Erreur", description: data.error, variant: "error" });
    }
  }

  async function handleDetacher(motif: string) {
    const res = await fetch(`/api/commandes/${id}/paiement`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "detacher", motif }),
    });
    const data = await res.json();
    if (res.ok) {
      toast({ title: "Commande remise en non payee", variant: "success" });
      setShowPaiement(false);
      load();
    } else {
      toast({ title: "Erreur", description: data.error, variant: "error" });
    }
  }

  async function handleFileUpload(file: File) {
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch(`/api/commandes/${id}/fichiers`, {
      method: "POST",
      body: formData,
    });
    const data = await res.json();
    if (res.ok) {
      toast({ title: "Fichier depose", variant: "success" });
      load();
      setVersion((v) => v + 1);
    } else {
      toast({ title: "Erreur", description: data.error, variant: "error" });
    }
  }

  async function handleFileDownload(fichierId: number) {
    const res = await fetch(`/api/commandes/${id}/fichiers/${fichierId}`);
    const data = await res.json();
    if (data.url) {
      window.open(data.url, "_blank");
    }
  }

  async function handleFileDelete(fichierId: number) {
    if (!confirm("Supprimer ce fichier ?")) return;
    const res = await fetch(`/api/commandes/${id}/fichiers/${fichierId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast({ title: "Fichier supprime", variant: "success" });
      load();
      setVersion((v) => v + 1);
    }
  }

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!commande) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">Commande introuvable</p>
        <Button onClick={() => router.push("/app/commandes")} className="mt-4">
          Retour aux commandes
        </Button>
      </div>
    );
  }

  const solde = commande.reste_a_payer <= 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => router.push("/app/commandes")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight font-mono">
              {commande.numero_commande}
            </h1>
            <p className="text-sm text-muted-foreground">
              {commande.client_nom || "Sans client"} - {formatDate(commande.date_commande)}
              {commande.code_fichier && (
                <>
                  {" · "}Code fichier <span className="font-mono">{commande.code_fichier}</span>
                </>
              )}
            </p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Badge variant={commande.type_entree === CAS_B ? "warning" : "neutral"}>
                {commande.type_entree === CAS_B ? "Cas B — modèle à convertir" : "Cas A — tracé fourni"}
              </Badge>
              <Badge variant="neutral">{commande.avec_facture ? "Avec facture (TVA)" : "Sans facture (espèces)"}</Badge>
              {commande.origine === "IMPORT" && <Badge variant="neutral">Importée</Badge>}
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          {solde ? (
            <Button variant="outline" size="sm" className="text-amber-600" onClick={() => setShowPaiement(true)}>
              <XCircle className="h-4 w-4" />
              Remettre impaye
            </Button>
          ) : (
            <Button size="sm" onClick={() => setShowPaiement(true)}>
              <CheckCircle className="h-4 w-4" />
              Marquer payee
            </Button>
          )}
        </div>
      </div>

      {/* Status badge + KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Card className="cmyk-border-top">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Statut</p>
            <Badge className={STATUT_BADGE[commande.statut] || "badge-neutral"}>
              {commande.statut}
            </Badge>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Prix CHIP7</p>
            <p className="text-xl font-bold">{formatDA(commande.prix_chip7, 0)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Verse</p>
            <p className="text-xl font-bold text-green-600">{formatDA(commande.verse, 0)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Reste</p>
            <p className={`text-xl font-bold ${commande.reste_a_payer > 0 ? "text-destructive" : "text-muted-foreground"}`}>
              {formatDA(commande.reste_a_payer, 0)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Delai enlev.</p>
            <p className="text-xl font-bold">{commande.delai_enlevement_j}j</p>
          </CardContent>
        </Card>
      </div>

      {commande.motif_annulation && (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <span className="font-semibold text-destructive">Annulée le {formatDate(commande.date_annulation)} :</span>{" "}
          {commande.motif_annulation}
        </div>
      )}

      <ProcedurePanel
        key={version}
        commandeId={id}
        onChange={() => {
          load();
          setDevisRefresh((v) => v + 1);
        }}
      />

      <DevisPanel
        commande={commande}
        refresh={devisRefresh}
        onSaved={() => setVersion((v) => v + 1)}
      />

      <div className="grid md:grid-cols-2 gap-6">
        {/* Technical details */}
        <Card className="cmyk-border-top">
          <CardHeader>
            <CardTitle>Details techniques</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div><span className="text-muted-foreground">Fichier:</span> {commande.nom_fichier}</div>
              {commande.code_fichier && (
                <div><span className="text-muted-foreground">Code fichier:</span> <span className="font-mono">{commande.code_fichier}</span></div>
              )}
              <div><span className="text-muted-foreground">Canal:</span> {commande.canal_reception || "—"}</div>
              <div><span className="text-muted-foreground">Reçue par:</span> {commande.recu_par || commande.saisi_par}</div>
              <div><span className="text-muted-foreground">Quantité:</span> {commande.quantite}</div>
              <div>
                <span className="text-muted-foreground">Réception:</span>{" "}
                {commande.mode_reception === "RETRAIT" ? "Retrait client" : commande.mode_reception === "LIVRAISON" ? "Livraison" : "—"}
              </div>
              {commande.livreur_nom && (
                <div><span className="text-muted-foreground">Livreur:</span> {commande.livreur_nom}</div>
              )}
              {commande.recu_par_nom && (
                <div><span className="text-muted-foreground">Remis à:</span> {commande.recu_par_nom}</div>
              )}
              <div><span className="text-muted-foreground">Type carton:</span> {commande.type_carton || "—"}</div>
              <div><span className="text-muted-foreground">Type machine:</span> {commande.type_machine || "—"}</div>
              <div><span className="text-muted-foreground">Longueur:</span> {commande.longueur_mm ? `${commande.longueur_mm} mm` : "—"}</div>
              <div><span className="text-muted-foreground">Largeur:</span> {commande.largeur_mm ? `${commande.largeur_mm} mm` : "—"}</div>
              <div><span className="text-muted-foreground">Surface:</span> {commande.surface_m2 ? `${commande.surface_m2} m2` : "—"}</div>
              <div><span className="text-muted-foreground">Effet miroir:</span> {commande.effet_miroir ? "Oui" : "Non"}</div>
            </div>
            <div className="border-t pt-3">
              <p className="font-medium mb-2">Metrages</p>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>Coupant: {commande.metrage_coupant_mm} mm</div>
                <div>Rainant: {commande.metrage_rainant_mm} mm</div>
                <div>Perforant: {commande.metrage_perforant_mm} mm</div>
                <div>Mousse noire: {commande.metrage_mousse_noire_mm} mm</div>
                <div>Mousse: {commande.metrage_mousse_mm} mm</div>
                <div>Contour: {commande.largeur_contour_mm} mm</div>
              </div>
            </div>
            {commande.observation && (
              <div className="border-t pt-3">
                <p className="font-medium mb-1">Observation</p>
                <p className="text-muted-foreground">{commande.observation}</p>
              </div>
            )}
            {/* Timeline dates */}
            <div className="border-t pt-3">
              <p className="font-medium mb-2">Timeline</p>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                <div>Réception: {formatDate(commande.date_commande)}</div>
                <div>Devis validé: {formatDate(commande.devis_valide_le)}</div>
                <div>Devis envoyé: {formatDate(commande.date_devis_envoye)}</div>
                <div>Confirmée: {formatDate(commande.date_confirmation)}</div>
                <div>Tracé validé: {formatDate(commande.trace_valide_le)}</div>
                {commande.type_entree === CAS_B && (
                  <div>Tracé validé client: {formatDate(commande.trace_valide_client_le)}</div>
                )}
                <div>Début production: {formatDate(commande.date_production)}</div>
                <div>Fin production: {formatDate(commande.date_fin_production)}</div>
                <div>Transfert admin: {formatDate(commande.date_recuperation)}</div>
                <div>BL émis: {formatDate(commande.date_logistique)}</div>
                {commande.mode_reception === "LIVRAISON" && (
                  <div>Expédiée: {formatDate(commande.date_expedition)}</div>
                )}
                <div>Livrée: {formatDate(commande.date_livraison)}</div>
                <div>Clôturée: {formatDate(commande.date_cloture)}</div>
              </div>
              {commande.preuve_confirmation && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Preuve de confirmation : {commande.preuve_confirmation}
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Files */}
        <Card className="cmyk-border-top">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Fichiers ({fichiers.length})
              </CardTitle>
              <label className="cursor-pointer">
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f);
                  }}
                />
                <Button variant="outline" size="sm" asChild>
                  <span>
                    <Upload className="h-3.5 w-3.5" />
                    Deposer
                  </span>
                </Button>
              </label>
            </div>
          </CardHeader>
          <CardContent>
            {fichiers.length === 0 ? (
              <p className="text-center text-muted-foreground py-8 text-sm">Aucun fichier depose</p>
            ) : (
              <div className="space-y-2">
                {fichiers.map((f) => (
                  <div key={f.id} className="flex items-center gap-3 rounded-md border p-2">
                    <FileText className="h-5 w-5 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{f.nom_original}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatBytes(f.taille)} - par {f.depose_par || "—"} - {formatDate(f.created_at)}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleFileDownload(f.id)}>
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => handleFileDelete(f.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* History */}
      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-5 w-5" />
            Historique des statuts
          </CardTitle>
        </CardHeader>
        <CardContent>
          {historique.length === 0 ? (
            <p className="text-center text-muted-foreground py-4 text-sm">Aucun historique</p>
          ) : (
            <div className="space-y-3">
              {historique.map((h) => (
                <div key={h.id} className="flex items-start gap-3 text-sm">
                  <div className="flex flex-col items-center">
                    <div className="h-2 w-2 rounded-full bg-primary mt-1.5" />
                    <div className="w-px h-full bg-border" />
                  </div>
                  <div className="pb-3">
                    <div className="flex items-center gap-2">
                      {h.ancien_statut && h.ancien_statut !== h.nouveau_statut && (
                        <>
                          <Badge variant="neutral">{h.ancien_statut}</Badge>
                          <ArrowRight className="h-3 w-3 text-muted-foreground" />
                        </>
                      )}
                      {h.nouveau_statut && (
                        <Badge className={STATUT_BADGE[h.nouveau_statut] || "badge-info"}>
                          {h.nouveau_statut}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {formatDate(h.date_changement)}
                      {h.par ? ` · ${h.par}` : ""} — {h.commentaire}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Payment dialog */}
      <PaiementDialog
        open={showPaiement}
        solde={solde}
        reste={commande.reste_a_payer}
        onClose={() => setShowPaiement(false)}
        onSolder={handleSolder}
        onDetacher={handleDetacher}
      />
    </div>
  );
}

function PaiementDialog({ open, solde, reste, onClose, onSolder, onDetacher }: {
  open: boolean;
  solde: boolean;
  reste: number;
  onClose: () => void;
  onSolder: () => void;
  onDetacher: (motif: string) => void;
}) {
  const [motif, setMotif] = useState("");
  const [mode, setMode] = useState("Especes");
  const [reference, setReference] = useState("");

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wallet className="h-5 w-5" />
            {solde ? "Remettre en non payee" : "Marquer comme payee"}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          {!solde ? (
            <>
              <div className="rounded-md bg-muted p-3 text-sm">
                <p className="text-muted-foreground">Reste a payer: <span className="font-bold text-destructive">{formatDA(reste, 0)}</span></p>
                <p className="text-xs text-muted-foreground mt-1">
                  Un versement sera enregistre et affecte a cette commande. Le credit client sera utilise en priorite.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Mode de paiement</Label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value)}
                  className="flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm"
                >
                  <option value="Especes">Espece</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Virement">Virement</option>
                  <option value="Autre">Autre</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label>Reference (optionnel)</Label>
                <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="N° cheque, etc." />
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <Label>Motif (obligatoire)</Label>
              <Textarea
                value={motif}
                onChange={(e) => setMotif(e.target.value)}
                rows={3}
                placeholder="Raison de la remise en non payee..."
              />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          {solde ? (
            <Button
              variant="destructive"
              onClick={() => motif.trim() && onDetacher(motif)}
              disabled={!motif.trim()}
            >
              <XCircle className="h-4 w-4" />
              Confirmer
            </Button>
          ) : (
            <Button onClick={onSolder}>
              <CheckCircle className="h-4 w-4" />
              Marquer payee ({formatDA(reste, 0)})
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
