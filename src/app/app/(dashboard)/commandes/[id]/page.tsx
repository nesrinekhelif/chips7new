"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { autorise } from "@/lib/rbac";
import {
  Card, CardContent, CardHeader, CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ArrowLeft, ArrowRight, CheckCircle, XCircle, History, Wallet, Repeat, Pencil, Download,
  FileText, MoreHorizontal, Printer, Receipt, Truck,
} from "lucide-react";
import {
  formatDA, formatDate, STATUT_BADGE,
} from "@/lib/utils";
import { CAS_B } from "@/lib/workflow";
import type { DocumentDTO, TentativeDTO } from "@/lib/documents";
import {
  ProcedurePanel, actionPrincipale, devisAPreparer, type EtatProcedure,
} from "@/components/commandes/procedure-panel";
import { DevisPanel } from "@/components/commandes/devis-panel";
import { FichiersPanel, type FichierEntry } from "@/components/commandes/fichiers-panel";
import { DocumentsPanel } from "@/components/commandes/documents-panel";
import { LogistiquePanel } from "@/components/commandes/logistique-panel";
import { FinancePanel } from "@/components/commandes/finance-panel";
import { ArchivePanel } from "@/components/commandes/archive-panel";
import { useToast } from "@/components/ui/toast";
import { cheminImpression } from "@/components/impression/lien-impression";
import { RecommanderDialog, usePeutRecommander } from "@/components/traces/recommander-dialog";
import { aUnTrace } from "@/lib/traces";
import { MODES } from "@/lib/modes";

// Fichiers venant du client ou du technique (déposés à la création : type « AUTRE ») ; hors production et preuves
const FICHIERS_CLIENT = ["TRACE_CLIENT", "MODELE", "AUTRE"];
// Fichiers produits par la société (tracé converti, fichier machine)
const FICHIERS_SOCIETE = ["TRACE_CONVERTI", "FICHIER_MACHINE"];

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
  // Absents de la réponse quand l'utilisateur ne voit pas les montants (rbac.voitMontants)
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
  demande_trace_le: string | null;
  demande_trace_par: string | null;
  demande_trace_note: string | null;
  trace_valide_le: string | null;
  trace_valide_client_le: string | null;
  date_fin_production: string | null;
  mode_reception: string | null;
  adresse_livraison: string | null;
  livreur_nom: string | null;
  recu_par_nom: string | null;
  date_expedition: string | null;
  // Lots 3-4 : ordre de production, stockage, logistique
  delai_production_j: number | null;
  type_lame: string | null;
  matiere_support: string | null;
  nb_reprises: number | null;
  client_informe_anomalie_le: string | null;
  emplacement_stockage: string | null;
  creneau_retrait: string | null;
  creneau_livraison: string | null;
  consignes_livraison: string | null;
  bl_signe_le: string | null;
  preuve_livraison: string | null;
  date_cloture: string | null;
  date_annulation: string | null;
  motif_annulation: string | null;
  // Traçabilité (11b) : commande d'origine d'une recommande et recommandes de celle-ci
  commande_origine: { id: number; numeroCommande: string } | null;
  recommandes: { id: number; numeroCommande: string; dateCommande: string; statut: string }[];
}

interface HistoriqueEntry {
  id: number;
  ancien_statut: string | null;
  nouveau_statut: string | null;
  date_changement: string;
  commentaire: string | null;
  par: string | null;
}

export default function CommandeDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const { toast } = useToast();

  const [commande, setCommande] = useState<CommandeDetail | null>(null);
  const [historique, setHistorique] = useState<HistoriqueEntry[]>([]);
  const [fichiers, setFichiers] = useState<FichierEntry[]>([]);
  // Documents figés (OP / BL) et tentatives de livraison : null tant que non chargés
  const [documents, setDocuments] = useState<DocumentDTO[] | null>(null);
  const [tentatives, setTentatives] = useState<TentativeDTO[] | null>(null);
  const [erreurDocuments, setErreurDocuments] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showPaiement, setShowPaiement] = useState(false);
  const [showRecommande, setShowRecommande] = useState(false);
  const peutRecommander = usePeutRecommander();
  // Incrémenté après un dépôt / une suppression / un reclassement de fichier : les conditions de la procédure en dépendent
  const [version, setVersion] = useState(0);
  // Incrémenté après une action de procédure : la section Devis se recharge (statut, versions…)
  const [devisRefresh, setDevisRefresh] = useState(0);
  // Incrémenté à chaque rechargement de la fiche (action, paiement, fichier) : le bloc Finance se recharge
  const [financeRefresh, setFinanceRefresh] = useState(0);
  // État de la procédure (remonté par le panneau) : bouton principal de l'en-tête
  const [etatProcedure, setEtatProcedure] = useState<EtatProcedure | null>(null);
  // Facture active (remontée par le bloc Finance) : lien d'impression dans le menu « ⋯ »
  const [facture, setFacture] = useState<{ id: number; numero: string } | null>(null);

  const load = useCallback(async () => {
    const [cmdRes, fichRes, docRes] = await Promise.all([
      fetch(`/api/commandes/${id}`),
      fetch(`/api/commandes/${id}/fichiers`),
      fetch(`/api/commandes/${id}/documents`).catch(() => null),
    ]);
    if (cmdRes.ok) {
      const cmdData = await cmdRes.json();
      setCommande(cmdData);
      setHistorique(Array.isArray(cmdData.historique) ? cmdData.historique : []);
    } else {
      setCommande(null);
    }
    const fichData = await fichRes.json().catch(() => []);
    setFichiers(Array.isArray(fichData) ? fichData : []);
    const docData = docRes ? await docRes.json().catch(() => ({})) : {};
    if (docRes?.ok) {
      setDocuments(Array.isArray(docData.documents) ? docData.documents : []);
      setTentatives(Array.isArray(docData.tentatives) ? docData.tentatives : []);
      setErreurDocuments(null);
    } else {
      setDocuments([]);
      setTentatives([]);
      setErreurDocuments(docData.error || "Impossible de charger les documents");
    }
    setFinanceRefresh((v) => v + 1);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    if (id) load();
  }, [id, load]);

  // Arrivée depuis « Ma file » (?retour=file&action=… ou &section=…) : lue une fois au montage
  const [depuisFile, setDepuisFile] = useState(false);
  const [actionInitiale, setActionInitiale] = useState<string | null>(null);
  const [section, setSection] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setDepuisFile(q.get("retour") === "file");
    setActionInitiale(q.get("action"));
    setSection(q.get("section"));
  }, []);
  const oublierAction = useCallback(() => setActionInitiale(null), []);

  // Onglets permis à l'utilisateur, selon les droits de son rôle (module de chaque onglet)
  const { data: session } = useSession();
  const utilisateur = {
    estAdmin: session?.user?.role === "admin",
    roles: session?.user?.roles,
    droits: session?.user?.droits,
  };
  // L'atelier seul agit depuis « Technique et atelier » / « Ma file » : onglet masqué, panneau gardé pour ?action=
  const roles = Array.isArray(utilisateur.roles) ? (utilisateur.roles as string[]) : [];
  const atelierSeul = !utilisateur.estAdmin && roles.length > 0 && roles.every((r) => r === "atelier");
  const onglets = [
    { id: "procedure", label: "Procédure", permis: autorise(utilisateur, "procedure", "ecriture"), cache: atelierSeul },
    { id: "details", label: "Détails", permis: true },
    { id: "fichiers", label: "Fichiers", permis: autorise(utilisateur, "fichiers") },
    { id: "devis", label: "Devis", permis: autorise(utilisateur, "devis") },
    { id: "finance", label: "Finance", permis: autorise(utilisateur, "paiements") },
    { id: "livraison", label: "Livraison et documents", permis: autorise(utilisateur, "livraisons") },
    { id: "historique", label: "Historique", permis: true },
  ].filter((o) => o.permis);

  // Bouton de l'en-tête : ouvre l'onglet
  function allerA(cible: string) {
    setSection(cible);
  }

  // Action de procédure faite : retour à « Ma file » s'il ne reste rien à traiter sur cette commande
  async function apresAction() {
    load();
    setDevisRefresh((v) => v + 1);
    if (!depuisFile) return;
    const res = await fetch(`/api/file?commande=${id}&compte=1`).catch(() => null);
    const data = res?.ok ? await res.json().catch(() => null) : null;
    if (data?.total === 0) router.push("/app/file");
  }

  async function handleSolder(mode: string, reference: string) {
    const res = await fetch(`/api/commandes/${id}/paiement`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "solder", mode, reference: reference.trim() || undefined }),
    });
    const data = await res.json();
    if (res.ok) {
      toast({ title: "Commande soldée", description: data.message, variant: "success" });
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
      toast({ title: "Commande remise en non payée", variant: "success" });
      setShowPaiement(false);
      load();
    } else {
      toast({ title: "Erreur", description: data.error, variant: "error" });
    }
  }

  async function telechargerTrace(fichierId: number) {
    const res = await fetch(`/api/commandes/${id}/fichiers/${fichierId}`);
    const data = await res.json().catch(() => ({}));
    if (data.url) window.open(data.url, "_blank");
    else toast({ title: "Téléchargement impossible", description: data.error, variant: "error" });
  }

  // Fichiers modifiés : fiche + conditions de la procédure rechargées
  function fichiersModifies() {
    load();
    setVersion((v) => v + 1);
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

  const voitMontants = commande.prix_chip7 !== undefined;
  const voit = (o: string) => onglets.some((x) => x.id === o);
  // Onglet demandé (« Ma file », bouton de l'en-tête) s'il est permis, sinon le premier
  const visibles = onglets.filter((o) => !o.cache);
  const onglet = section && visibles.some((o) => o.id === section) ? section : visibles[0].id;
  const reste = commande.reste_a_payer ?? 0;
  const solde = reste <= 0;
  // Recommande rapide (11b) : seulement si un tracé de référence est archivé
  const recommandable = peutRecommander && aUnTrace(fichiers);
  const recommandes = Array.isArray(commande.recommandes) ? commande.recommandes : [];
  const casB = commande.type_entree === CAS_B;
  // Date de chaque étape de la procédure, affichée sous la frise
  const jour = (d: string | null) => (d ? formatDate(d) : null);
  const datesEtapes: Record<number, string | null> = {
    1: jour(commande.date_commande),
    2: jour(commande.devis_valide_le),
    3: jour(commande.date_devis_envoye),
    4: jour(commande.date_confirmation),
    5: jour(casB ? commande.trace_valide_client_le ?? commande.trace_valide_le : commande.trace_valide_le),
    6: jour(commande.date_fin_production ?? commande.date_production),
    7: jour(commande.date_recuperation),
    8: jour(commande.date_logistique),
    9: jour(commande.mode_reception === "LIVRAISON" ? commande.date_expedition : commande.date_livraison),
    10: jour(commande.date_livraison),
    11: jour(commande.date_cloture),
  };

  // Bouton principal de l'en-tête : la prochaine action faisable de la procédure
  const principale = etatProcedure ? actionPrincipale(etatProcedure) : null;
  const faisable = !!principale && principale.autorise && principale.conditions.every((c) => c.ok);
  let boutonPrincipal: React.ReactNode = null;
  if (etatProcedure && devisAPreparer(etatProcedure)) {
    boutonPrincipal = (
      <Button size="sm" onClick={() => allerA("devis")}>
        <FileText className="h-4 w-4" />
        Préparer le devis
      </Button>
    );
  } else if (principale?.id === "emettre_bl" && principale.autorise) {
    boutonPrincipal = (
      <Button size="sm" asChild>
        <Link href={`/app/livraisons?commande=${commande.id}`}>
          <Truck className="h-4 w-4" />
          Créer le bon de livraison
        </Link>
      </Button>
    );
  } else if (principale && faisable) {
    boutonPrincipal = (
      <Button
        size="sm"
        variant={principale.variante === "destructive" ? "destructive" : "default"}
        onClick={() => setActionInitiale(principale.id)}
      >
        {principale.label}
      </Button>
    );
  }

  // Bouton « Facture » : PDF de la facture active, sinon émission (commande soldée, rôle finance / gérant)
  const emettreFacture = etatProcedure?.actions.find((a) => a.id === "emettre_facture") ?? null;
  const conditionManquante = emettreFacture?.conditions.find((c) => !c.ok);
  let boutonFacture: React.ReactNode = null;
  if (facture) {
    boutonFacture = (
      <Button variant="outline" size="sm" asChild>
        <a
          href={cheminImpression.facture(facture.id)}
          target="_blank"
          rel="noopener noreferrer"
          title={`Imprimer ou enregistrer ${facture.numero} en PDF`}
        >
          <Receipt className="h-4 w-4" />
          {facture.numero} · PDF
        </a>
      </Button>
    );
  } else if (emettreFacture && principale?.id === "emettre_facture" && boutonPrincipal) {
    // L'émission est déjà l'action principale : un seul bouton, avec l'icône facture
    boutonPrincipal = (
      <Button size="sm" onClick={() => setActionInitiale(emettreFacture.id)}>
        <Receipt className="h-4 w-4" />
        Émettre la facture
      </Button>
    );
  } else if (emettreFacture) {
    const raison = !emettreFacture.autorise
      ? "Votre rôle ne permet pas cette action"
      : conditionManquante
        ? `Condition manquante : ${conditionManquante.label}`
        : undefined;
    // Infobulle portée par l'enveloppe : un bouton désactivé ne reçoit pas le survol
    boutonFacture = (
      <span title={raison}>
        <Button
          variant="outline"
          size="sm"
          disabled={!!raison}
          onClick={() => setActionInitiale(emettreFacture.id)}
        >
          <Receipt className="h-4 w-4" />
          Émettre la facture
        </Button>
      </span>
    );
  }

  const boutonPaiement = solde ? (
    <Button variant="outline" size="sm" className="text-amber-600" onClick={() => setShowPaiement(true)}>
      <XCircle className="h-4 w-4" />
      Remettre impayé
    </Button>
  ) : (
    <Button variant="outline" size="sm" onClick={() => setShowPaiement(true)}>
      <CheckCircle className="h-4 w-4" />
      Marquer payée
    </Button>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            title={depuisFile ? "Retour à Ma file" : "Retour aux commandes"}
            onClick={() => router.push(depuisFile ? "/app/file" : "/app/commandes")}
          >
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
              {commande.commande_origine && (
                <Link href={`/app/commandes/${commande.commande_origine.id}`} title="Ouvrir la commande d'origine">
                  <Badge variant="neutral" className="hover:underline">
                    <Repeat className="h-3 w-3" />
                    Recommande de {commande.commande_origine.numeroCommande}
                  </Badge>
                </Link>
              )}
            </div>
            {recommandes.length > 0 && (
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <span>Recommandée {recommandes.length} fois :</span>
                {recommandes.map((r) => (
                  <Link
                    key={r.id}
                    href={`/app/commandes/${r.id}`}
                    className="font-mono text-primary hover:underline"
                    title={`${formatDate(r.dateCommande)} — ${r.statut}`}
                  >
                    {r.numeroCommande}
                  </Link>
                ))}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {boutonFacture}
          {boutonPrincipal}
          {/* Non modal : le menu se ferme proprement avant l'ouverture d'une boîte de dialogue */}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" aria-label="Autres actions" title="Autres actions">
                <MoreHorizontal className="h-4 w-4" />
                {!boutonPrincipal && "Actions"}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuItem asChild>
                <Link href={`/app/commandes/${commande.id}/modifier`}>
                  <Pencil className="h-4 w-4" />
                  Modifier
                </Link>
              </DropdownMenuItem>
              {recommandable && (
                <DropdownMenuItem onSelect={() => setShowRecommande(true)}>
                  <Repeat className="h-4 w-4" />
                  Recommander
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <a href={cheminImpression.reception(commande.id)} target="_blank" rel="noopener noreferrer">
                  <Printer className="h-4 w-4" />
                  Fiche de réception
                </a>
              </DropdownMenuItem>
              {voitMontants && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => setShowPaiement(true)}
                    className={solde ? "text-amber-600" : undefined}
                  >
                    {solde ? <XCircle className="h-4 w-4" /> : <CheckCircle className="h-4 w-4" />}
                    {solde ? "Remettre impayé" : "Marquer payée"}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Status badge + KPIs */}
      <div className={`grid grid-cols-2 gap-3 ${voitMontants ? "md:grid-cols-5" : ""}`}>
        <Card className="cmyk-border-top">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Statut</p>
            <Badge className={STATUT_BADGE[commande.statut] || "badge-neutral"}>
              {commande.statut}
            </Badge>
          </CardContent>
        </Card>
        {voitMontants && (<>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Prix CHIP7</p>
            <p className="text-xl font-bold">{formatDA(commande.prix_chip7, 0)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Versé</p>
            <p className="text-xl font-bold text-green-600">{formatDA(commande.verse, 0)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Reste</p>
            <p className={`text-xl font-bold ${reste > 0 ? "text-destructive" : "text-muted-foreground"}`}>
              {formatDA(reste, 0)}
            </p>
          </CardContent>
        </Card>
        </>)}
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Délai d'enlèvement</p>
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

      {/* Onglets : chacun dépend d'un module des droits (Rôles et permissions), qui le masque par rôle */}
      <Tabs value={onglet} onValueChange={setSection}>
        <TabsList className="h-auto flex-wrap justify-start">
          {visibles.map((o) => (
            <TabsTrigger key={o.id} value={o.id}>{o.label}</TabsTrigger>
          ))}
        </TabsList>

        {/* forceMount : les panneaux restent chargés d'un onglet à l'autre (la procédure alimente l'en-tête) */}
        {voit("procedure") && (
          <TabsContent value="procedure" forceMount className="data-[state=inactive]:hidden">
            <ProcedurePanel
              key={version}
              commandeId={id}
              onChange={apresAction}
              actionInitiale={actionInitiale}
              onActionInitialeLue={oublierAction}
              onEtat={setEtatProcedure}
              dates={datesEtapes}
            />
          </TabsContent>
        )}

        <TabsContent value="details" forceMount className="data-[state=inactive]:hidden">
      {/* Technical details */}
      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle>Détails techniques</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div><span className="text-muted-foreground">Fichier:</span> {commande.nom_fichier}</div>
            {fichiers
              .filter((f) => FICHIERS_CLIENT.includes(f.type || "AUTRE") || FICHIERS_SOCIETE.includes(f.type ?? ""))
              .map((f) => (
                <div key={f.id} className="col-span-2 flex items-center gap-2">
                  <span className="shrink-0 text-muted-foreground">
                    {FICHIERS_SOCIETE.includes(f.type ?? "") ? "Fichier société:" : "Fichier client:"}
                  </span>
                  <span className="min-w-0 truncate" title={f.nom_original}>{f.nom_original}</span>
                  <Button variant="outline" size="sm" className="h-7 shrink-0" onClick={() => telechargerTrace(f.id)}>
                    <Download className="h-3.5 w-3.5" />
                    Télécharger
                  </Button>
                </div>
              ))}
            {commande.code_fichier && (
              <div><span className="text-muted-foreground">Code fichier:</span> <span className="font-mono">{commande.code_fichier}</span></div>
            )}
            <div><span className="text-muted-foreground">Canal:</span> {commande.canal_reception || "—"}</div>
            <div><span className="text-muted-foreground">Reçue par:</span> {commande.recu_par || commande.saisi_par}</div>
            <div><span className="text-muted-foreground">Quantité:</span> {commande.quantite}</div>
            <div><span className="text-muted-foreground">Type carton:</span> {commande.type_carton || "—"}</div>
            <div><span className="text-muted-foreground">Type machine:</span> {commande.type_machine || "—"}</div>
            <div><span className="text-muted-foreground">Longueur:</span> {commande.longueur_mm ? `${commande.longueur_mm} mm` : "—"}</div>
            <div><span className="text-muted-foreground">Largeur:</span> {commande.largeur_mm ? `${commande.largeur_mm} mm` : "—"}</div>
            <div><span className="text-muted-foreground">Surface:</span> {commande.surface_m2 ? `${commande.surface_m2} m²` : "—"}</div>
            <div><span className="text-muted-foreground">Effet miroir:</span> {commande.effet_miroir ? "Oui" : "Non"}</div>
          </div>
          <div className="border-t pt-3">
            <p className="font-medium mb-2">Métrages</p>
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
          {casB && commande.demande_trace_le && (
            <div className="border-t pt-3 text-sm">
              <p className="font-medium">Demande de conception du tracé</p>
              <p className="text-xs text-muted-foreground">
                Transmise au service technique le {formatDate(commande.demande_trace_le)}
                {commande.demande_trace_par ? ` par ${commande.demande_trace_par}` : ""}
              </p>
              {commande.demande_trace_note && <p className="mt-1 whitespace-pre-wrap">{commande.demande_trace_note}</p>}
            </div>
          )}
          {commande.preuve_confirmation && (
            <div className="border-t pt-3 text-xs text-muted-foreground">
              Preuve de confirmation : {commande.preuve_confirmation}
            </div>
          )}
        </CardContent>
      </Card>
        </TabsContent>

        {voit("fichiers") && (
          <TabsContent value="fichiers" forceMount className="space-y-6 data-[state=inactive]:hidden">
            <FichiersPanel commande={commande} fichiers={fichiers} onChange={fichiersModifies} />
            {/* Dossier d'archive (11a) : rechargé à chaque rechargement de la fiche, comme le bloc Finance */}
            <ArchivePanel commandeId={commande.id} version={financeRefresh} />
          </TabsContent>
        )}

        {voit("devis") && (
          <TabsContent value="devis" forceMount className="data-[state=inactive]:hidden">
            <DevisPanel
              commande={commande}
              refresh={devisRefresh}
              onSaved={() => setVersion((v) => v + 1)}
              onAction={setActionInitiale}
            />
          </TabsContent>
        )}

        {voit("finance") && (
          <TabsContent value="finance" forceMount className="data-[state=inactive]:hidden">
            <FinancePanel
              commande={commande}
              refresh={financeRefresh}
              actions={boutonPaiement}
              onFacture={setFacture}
            />
          </TabsContent>
        )}

        {voit("livraison") && (
          <TabsContent value="livraison" forceMount className="grid items-start gap-6 md:grid-cols-2 data-[state=inactive]:hidden">
            <LogistiquePanel commande={commande} tentatives={tentatives} />
            <DocumentsPanel documents={documents} erreur={erreurDocuments} />
          </TabsContent>
        )}

        <TabsContent value="historique" forceMount className="data-[state=inactive]:hidden">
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
        </TabsContent>
      </Tabs>

      {/* Payment dialog */}
      <PaiementDialog
        open={showPaiement}
        solde={solde}
        reste={reste}
        onClose={() => setShowPaiement(false)}
        onSolder={handleSolder}
        onDetacher={handleDetacher}
      />

      <RecommanderDialog
        commande={
          showRecommande
            ? { id: commande.id, numero: commande.numero_commande, designation: commande.nom_fichier }
            : null
        }
        onClose={() => setShowRecommande(false)}
      />
    </div>
  );
}

function PaiementDialog({ open, solde, reste, onClose, onSolder, onDetacher }: {
  open: boolean;
  solde: boolean;
  reste: number;
  onClose: () => void;
  onSolder: (mode: string, reference: string) => void;
  onDetacher: (motif: string) => void;
}) {
  const [motif, setMotif] = useState("");
  const [mode, setMode] = useState<string>(MODES[0]);
  const [reference, setReference] = useState("");
  // Chaque ouverture repart d'une saisie vierge
  useEffect(() => {
    if (!open) return;
    setMotif("");
    setMode(MODES[0]);
    setReference("");
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wallet className="h-5 w-5" />
            {solde ? "Remettre en non payée" : "Marquer comme payée"}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          {!solde ? (
            <>
              <div className="rounded-md bg-muted p-3 text-sm">
                <p className="text-muted-foreground">Reste à payer : <span className="font-bold text-destructive">{formatDA(reste, 0)}</span></p>
                <p className="text-xs text-muted-foreground mt-1">
                  Un versement sera enregistré et affecté à cette commande. Le crédit client sera utilisé en priorité.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Mode de paiement</Label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value)}
                  className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {MODES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label>Référence (optionnel)</Label>
                <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="N° de chèque, de virement…" />
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <Label>Motif (obligatoire)</Label>
              <Textarea
                value={motif}
                onChange={(e) => setMotif(e.target.value)}
                rows={3}
                placeholder="Raison de la remise en non payée…"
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
            <Button onClick={() => onSolder(mode, reference)}>
              <CheckCircle className="h-4 w-4" />
              Marquer payée ({formatDA(reste, 0)})
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
