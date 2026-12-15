"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CarteEnChargement } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import {
  AlertTriangle, Clock, FilePen, FileText, History, Info, Layers, Loader2, Lock, Plus, Save, Trash2,
} from "lucide-react";
import { cn, formatDA, formatDate } from "@/lib/utils";
import { CAS_B, STATUTS } from "@/lib/workflow";
import { DEVIS, arrondi2, calculerDevis, estAvenantEnCours, totalLigne } from "@/lib/devis";
import { prixCompose } from "@/lib/articles-composes";
import { useToast } from "@/components/ui/toast";
import { LienImpression, cheminImpression } from "@/components/impression/lien-impression";

// ─────────────────────────── Contrat d'API (GET/PUT /api/commandes/[id]/devis) ───────────────────────────

export interface DevisLigneDTO {
  id: number;
  articleId: number | null;
  designation: string;
  typeCalcul: string;
  quantite: number;
  prixUnitaire: number;
  totalLigne: number;
  /** Article composé : détail interne (le devis client n'affiche que la ligne). */
  composants?: Omit<DevisLigneDTO, "composants">[];
}

export interface DevisDTO {
  id: number;
  commandeId: number | null;
  numeroDevis: string;
  version: number;
  statut: string;
  montant: number;
  montantHt: number;
  tauxTva: number;
  montantTva: number;
  montantTtc: number;
  coefficient: number;
  delaiProductionJ: number | null;
  validiteJ: number;
  acomptePct: number;
  conditionsPaiement: string | null;
  notes: string | null;
  estimationPreliminaire: boolean;
  proposePar: string | null;
  proposeLe: string | null;
  validePar: string | null;
  motifAjustement: string | null;
  dateValidationGerant: string | null;
  dateReceptionClient: string | null;
  dateValidationClient: string | null;
  dateRefus: string | null;
  createdAt?: string | null;
  /** Lot 5 : version créée par l'action « Établir un avenant » (écart de montant après confirmation). */
  avenant?: boolean;
  motifAvenant?: string | null;
  lignes: DevisLigneDTO[];
  modifiable: boolean;
}

export interface EcheancesDevis {
  envoyerAvant: string | null;
  envoiEnRetard: boolean;
  valableJusquau: string | null;
  expire: boolean;
}

export interface ReponseDevis {
  courant: DevisDTO | null;
  versions: DevisDTO[];
  parametres: { tauxTva: number; validiteDevisJ: number; delaiEnvoiDevisH: number; acomptePctDefaut: number };
  echeances: EcheancesDevis | null;
  /** Coefficient de marge du client et avance déjà encaissée sur la commande. */
  commande?: { clientNom: string | null; coefficientClient: number | null; avance: number };
}

// ─────────────────────────── Libellés partagés ───────────────────────────

/** Classe de badge par statut de devis (lot 2). */
export const DEVIS_BADGE: Record<string, string> = {
  [DEVIS.BROUILLON]: "badge-neutral",
  [DEVIS.SOUMIS]: "badge-info",
  [DEVIS.VALIDE]: "badge-system",
  [DEVIS.ENVOYE]: "badge-warning",
  [DEVIS.ACCEPTE]: "badge-success",
  [DEVIS.REFUSE]: "badge-danger",
  [DEVIS.REMPLACE]: "badge-neutral",
};

export const TYPE_CALCUL_LABELS: Record<string, string> = {
  surface: "Surface (m²)",
  surface_mm: "Surface (mm²)",
  lineaire: "Linéaire (m)",
  lineaire_mm: "Linéaire (mm)",
  forfait: "Forfait / unité",
};

/** Date + heure (le délai d'envoi se compte en heures). */
export function formatDateHeure(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// ─────────────────────────── Formulaire ───────────────────────────

interface Article {
  id: number;
  designation: string;
  type_calcul: string;
  prixUnitaire: number;
  actif: boolean;
  compose?: boolean;
  /** Composants proposés d'un article composé (quantité de départ, 0 = à saisir). */
  composants?: { composantId: number; quantite: number; designation: string; typeCalcul: string; prixUnitaire: number }[];
}

interface ComposantForm {
  cle: string;
  articleId: number | null;
  designation: string;
  typeCalcul: string;
  quantite: string;
  prixUnitaire: string;
}

interface LigneForm extends ComposantForm {
  /** Article composé : composants et quantités de ce devis (null = ligne simple). */
  composants: ComposantForm[] | null;
}

interface Form {
  lignes: LigneForm[];
  coefficient: string;
  delaiProductionJ: string;
  validiteJ: string;
  acomptePct: string;
  conditionsPaiement: string;
  notes: string;
}

/** Données de la commande utiles au devis (fiche commande, champs snake_case). */
export interface CommandePourDevis {
  id: number;
  statut: string;
  avec_facture: boolean;
  type_entree: string;
  trace_valide_le: string | null;
  surface_m2: number | null;
  longueur_mm: number | null;
  largeur_mm: number | null;
}

const ROLES_EDITION = ["administration", "gerant"];
const selectClass = "flex h-10 w-full rounded-md border border-input bg-white px-2 text-sm disabled:opacity-50";
const r2 = arrondi2;
const num = (s: string) => {
  const n = parseFloat(String(s).replace(",", "."));
  return isFinite(n) ? n : 0;
};
let compteurCle = 0;
const nouvelleCle = () => `l${++compteurCle}`;

function formDepuis(d: DevisDTO | null, p: ReponseDevis["parametres"] | null, c?: ReponseDevis["commande"]): Form {
  if (!d) {
    return {
      lignes: [],
      // Coefficient de marge du client (vide sans client : le serveur applique 1)
      coefficient: c?.coefficientClient != null ? String(c.coefficientClient) : "",
      delaiProductionJ: "",
      validiteJ: p ? String(p.validiteDevisJ) : "",
      acomptePct: p ? String(p.acomptePctDefaut ?? 0) : "",
      conditionsPaiement: "",
      notes: "",
    };
  }
  return {
    lignes: d.lignes.map((l) => ({
      cle: nouvelleCle(),
      articleId: l.articleId,
      designation: l.designation,
      typeCalcul: l.typeCalcul,
      quantite: String(l.quantite),
      prixUnitaire: String(l.prixUnitaire),
      composants: l.composants?.length
        ? l.composants.map((c) => ({
            cle: nouvelleCle(),
            articleId: c.articleId,
            designation: c.designation,
            typeCalcul: c.typeCalcul,
            quantite: String(c.quantite),
            prixUnitaire: String(c.prixUnitaire),
          }))
        : null,
    })),
    coefficient: String(d.coefficient ?? 1),
    delaiProductionJ: d.delaiProductionJ != null ? String(d.delaiProductionJ) : "",
    validiteJ: String(d.validiteJ ?? ""),
    acomptePct: String(d.acomptePct ?? 0),
    conditionsPaiement: d.conditionsPaiement ?? "",
    notes: d.notes ?? "",
  };
}

/** Quantité proposée pour un article selon les dimensions de la commande. */
function quantiteProposee(typeCalcul: string, c: CommandePourDevis): string | null {
  const surfaceMm2 = c.longueur_mm && c.largeur_mm ? c.longueur_mm * c.largeur_mm : null;
  if (typeCalcul === "surface") {
    const m2 = c.surface_m2 ?? (surfaceMm2 ? surfaceMm2 / 1e6 : null);
    return m2 ? String(Math.round(m2 * 10000) / 10000) : null;
  }
  if (typeCalcul === "surface_mm") return surfaceMm2 ? String(Math.round(surfaceMm2)) : null;
  return null;
}

/** Prix unitaire d'une ligne : saisi, ou somme des composants pour un article composé. */
function prixLigne(l: LigneForm): number {
  return l.composants
    ? prixCompose(l.composants.map((c) => ({ quantite: num(c.quantite), prixUnitaire: num(c.prixUnitaire) })))
    : num(l.prixUnitaire);
}

/** Aperçu local (lib/devis `calculerDevis`) tant que le brouillon n'est pas enregistré. */
function apercu(form: Form, avecFacture: boolean, tauxTva: number) {
  const coefInconnu = form.coefficient.trim() === "";
  const calcul = calculerDevis({
    lignes: form.lignes.map((l) => ({ quantite: num(l.quantite), prixUnitaire: prixLigne(l) })),
    coefficient: coefInconnu ? 1 : num(form.coefficient),
    avecFacture,
    tauxTva,
  });
  return { ...calcul, coefInconnu };
}

// ─────────────────────────── Composant ───────────────────────────

export function DevisPanel({
  commande,
  refresh = 0,
  onSaved,
  onAction,
}: {
  commande: CommandePourDevis;
  /** Incrémenté par la page après une action de procédure : recharge le devis. */
  refresh?: number;
  /** Appelé après l'enregistrement du brouillon (les conditions de la procédure en dépendent). */
  onSaved?: () => void;
  /** Ouvre le formulaire d'une action de la procédure (validation du devis par le gérant). */
  onAction?: (actionId: string) => void;
}) {
  const { data: session } = useSession();
  const { toast } = useToast();
  const [data, setData] = useState<ReponseDevis | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [articles, setArticles] = useState<Article[]>([]);
  const [saving, setSaving] = useState(false);

  const user = (session?.user ?? {}) as { role?: string; roles?: string[] };
  const aLeRole =
    user.role === "admin" || (Array.isArray(user.roles) && user.roles.some((r) => ROLES_EDITION.includes(r)));

  const appliquer = useCallback((d: ReponseDevis) => {
    setData(d);
    setForm(formDepuis(d.courant, d.parametres, d.commande));
  }, []);

  const charger = useCallback(async () => {
    const res = await fetch(`/api/commandes/${commande.id}/devis`);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErreur(d.error || "Impossible de charger le devis");
      return;
    }
    setErreur(null);
    appliquer(d as ReponseDevis);
  }, [commande.id, appliquer]);

  useEffect(() => {
    charger();
  }, [charger, refresh]);

  const courant = data?.courant ?? null;
  const recue = commande.statut === STATUTS.RECUE;
  // Avenant (lot 5) : brouillon modifiable même après confirmation, si l'API le déclare modifiable
  const avenantEnCours = estAvenantEnCours(courant);
  const avenantModifiable =
    avenantEnCours && commande.statut !== STATUTS.CLOTUREE && commande.statut !== STATUTS.ANNULEE;
  // Vérification : le gérant corrige directement le devis soumis avant de le valider
  // Le coefficient de marge n'est montré qu'à l'admin (les autres gardent celui du client)
  const voitCoef = user.role === "admin";
  const estGerant = user.role === "admin" || (Array.isArray(user.roles) && user.roles.includes("gerant"));
  const verificationGerant = estGerant && recue && courant?.statut === DEVIS.SOUMIS;
  const editable =
    verificationGerant || (aLeRole && (courant ? courant.modifiable && (recue || avenantModifiable) : recue));

  // Articles actifs : chargés seulement si l'utilisateur peut éditer
  useEffect(() => {
    if (!editable || articles.length > 0) return;
    fetch("/api/articles")
      .then((r) => r.json())
      .then((a) => setArticles(Array.isArray(a) ? a.filter((x: Article) => x.actif) : []))
      .catch(() => setArticles([]));
  }, [editable, articles.length]);

  const initial = useMemo(() => (data ? formDepuis(data.courant, data.parametres, data.commande) : null), [data]);
  const modifie = useMemo(() => {
    if (!form || !initial) return false;
    const sansCle = (f: Form) =>
      JSON.stringify({
        ...f,
        lignes: f.lignes.map((l) => [
          l.articleId,
          l.designation,
          l.typeCalcul,
          l.quantite,
          l.composants ? null : l.prixUnitaire,
          l.composants?.map((c) => [c.articleId, c.designation, c.quantite, c.prixUnitaire]) ?? null,
        ]),
      });
    return sansCle(form) !== sansCle(initial);
  }, [form, initial]);

  if (erreur) {
    return (
      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Devis
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-destructive">{erreur}</p>
        </CardContent>
      </Card>
    );
  }
  if (!data || !form) return <CarteEnChargement icone={<FileText className="h-5 w-5" />} titre="Devis" />;

  const avecFacture = commande.avec_facture;
  const tauxTvaParam = data.parametres?.tauxTva ?? 19;
  const casBNonConverti = commande.type_entree === CAS_B && !commande.trace_valide_le;
  const preliminaire = courant?.estimationPreliminaire || (casBNonConverti && recue);
  const precedentes = data.versions.filter((v) => v.id !== courant?.id);
  const ech = data.echeances;
  // Version en vigueur pendant un avenant : la dernière version acceptée
  const enVigueur = avenantEnCours ? data.versions.find((v) => v.statut === DEVIS.ACCEPTE) ?? null : null;


  // ── Édition ──
  const majForm = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const majLigne = (cle: string, patch: Partial<LigneForm>) =>
    setForm((f) => (f ? { ...f, lignes: f.lignes.map((l) => (l.cle === cle ? { ...l, ...patch } : l)) } : f));
  const ligneVide = (): LigneForm => ({
    cle: nouvelleCle(),
    articleId: null,
    designation: "",
    typeCalcul: "forfait",
    quantite: "1",
    prixUnitaire: "",
    composants: null,
  });
  const ajouterLigne = () => majForm({ lignes: [...form.lignes, ligneVide()] });
  /** Ajoute directement une ligne pour l'article choisi (composé : composition ouverte sous la ligne). */
  function ajouterArticle(valeur: string) {
    const a = articles.find((x) => x.id === Number(valeur));
    if (!a) return;
    const vide = ligneVide();
    majForm({ lignes: [...form!.lignes, { ...vide, ...ligneDepuisArticle(a, vide) }] });
  }
  const retirerLigne = (cle: string) => majForm({ lignes: form.lignes.filter((l) => l.cle !== cle) });

  // Composants d'un article composé : articles simples uniquement
  const articlesSimples = articles.filter((a) => !a.compose);
  const majComposants = (ligne: LigneForm, composants: ComposantForm[]) => majLigne(ligne.cle, { composants });
  const majComposant = (ligne: LigneForm, cle: string, patch: Partial<ComposantForm>) =>
    majComposants(ligne, (ligne.composants ?? []).map((c) => (c.cle === cle ? { ...c, ...patch } : c)));

  /** Valeurs d'une ligne pour un article du catalogue. */
  function ligneDepuisArticle(a: Article, ligne: LigneForm): Partial<LigneForm> {
    if (a.compose) {
      // Composé dynamiquement : composants proposés, quantités à saisir pour ce devis
      // (quantité de départ du catalogue, sinon déduite des dimensions de la commande)
      return {
        articleId: a.id,
        designation: a.designation,
        typeCalcul: a.type_calcul,
        quantite: "1",
        prixUnitaire: "",
        composants: (a.composants ?? []).map((c) => {
          const actuel = articles.find((x) => x.id === c.composantId);
          return {
            cle: nouvelleCle(),
            articleId: c.composantId,
            designation: actuel?.designation ?? c.designation,
            typeCalcul: actuel?.type_calcul ?? c.typeCalcul,
            quantite: c.quantite > 0 ? String(c.quantite) : quantiteProposee(c.typeCalcul, commande) ?? "0",
            prixUnitaire: String(actuel?.prixUnitaire ?? c.prixUnitaire),
          };
        }),
      };
    }
    return {
      articleId: a.id,
      designation: a.designation,
      typeCalcul: a.type_calcul,
      prixUnitaire: String(a.prixUnitaire),
      quantite: quantiteProposee(a.type_calcul, commande) ?? ligne.quantite ?? "1",
      composants: null,
    };
  }

  function choisirArticle(ligne: LigneForm, valeur: string) {
    if (!valeur) {
      majLigne(ligne.cle, { articleId: null, composants: null });
      return;
    }
    const a = articles.find((x) => x.id === Number(valeur));
    if (a) majLigne(ligne.cle, ligneDepuisArticle(a, ligne));
  }

  function choisirComposant(ligne: LigneForm, c: ComposantForm, valeur: string) {
    const a = articlesSimples.find((x) => x.id === Number(valeur));
    if (!a) return;
    majComposant(ligne, c.cle, {
      articleId: a.id,
      designation: a.designation,
      typeCalcul: a.type_calcul,
      prixUnitaire: String(a.prixUnitaire),
      quantite: quantiteProposee(a.type_calcul, commande) ?? c.quantite ?? "1",
    });
  }

  const ajouterComposant = (ligne: LigneForm) =>
    majComposants(ligne, [
      ...(ligne.composants ?? []),
      { cle: nouvelleCle(), articleId: null, designation: "", typeCalcul: "forfait", quantite: "1", prixUnitaire: "" },
    ]);

  async function enregistrer() {
    if (!form) return;
    const vide = form.lignes.find((l) => !l.designation.trim());
    if (vide) {
      toast({ title: "Ligne incomplète", description: "Chaque ligne doit avoir une désignation.", variant: "error" });
      return;
    }
    const composeVide = form.lignes.find(
      (l) => l.composants && (l.composants.length === 0 || l.composants.some((c) => !c.designation.trim()))
    );
    if (composeVide) {
      toast({
        title: "Article composé incomplet",
        description: `« ${composeVide.designation} » : choisissez au moins un composant et un article pour chaque composant.`,
        variant: "error",
      });
      return;
    }
    const entier = (s: string) => (s.trim() === "" ? undefined : Math.round(num(s)));
    const decimal = (s: string) => (s.trim() === "" ? undefined : num(s));
    const corps = {
      lignes: form.lignes.map((l) => ({
        articleId: l.articleId ?? undefined,
        designation: l.designation.trim(),
        typeCalcul: l.typeCalcul,
        quantite: num(l.quantite),
        prixUnitaire: prixLigne(l),
        composants: l.composants?.map((c) => ({
          articleId: c.articleId ?? undefined,
          designation: c.designation.trim(),
          typeCalcul: c.typeCalcul,
          quantite: num(c.quantite),
          prixUnitaire: num(c.prixUnitaire),
        })),
      })),
      coefficient: decimal(form.coefficient),
      // null : délai effacé ; chaîne vide : conditions / notes effacées (le serveur les remet à null)
      delaiProductionJ: entier(form.delaiProductionJ) ?? null,
      validiteJ: entier(form.validiteJ),
      acomptePct: decimal(form.acomptePct),
      conditionsPaiement: form.conditionsPaiement.trim(),
      notes: form.notes.trim(),
    };
    setSaving(true);
    let res: Response;
    try {
      res = await fetch(`/api/commandes/${commande.id}/devis`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corps),
      });
    } catch {
      setSaving(false);
      toast({ title: "Enregistrement impossible", description: "Serveur injoignable", variant: "error" });
      return;
    }
    const d = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      toast({ title: "Enregistrement refusé", description: d.error, variant: "error" });
      return;
    }
    appliquer(d as ReponseDevis);
    const c = (d as ReponseDevis).courant;
    toast({
      title: c?.statut === DEVIS.SOUMIS ? "Corrections enregistrées" : "Brouillon enregistré",
      description: c ? `${c.numeroDevis} — ${formatDA(c.montant)}` : undefined,
      variant: "success",
    });
    onSaved?.();
  }

  // ── Récapitulatif ──
  const previsu = editable && modifie ? apercu(form, avecFacture, tauxTvaParam) : null;
  // Le récapitulatif suit la saisie (coefficient, lignes, acompte) dès que le coefficient est connu
  const live = previsu && !previsu.coefInconnu ? previsu : null;
  const recap = courant
    ? live
      ? {
          totalLignes: live.totalLignes,
          coefficient: num(form.coefficient),
          ht: live.ht,
          taux: live.tauxTva,
          tva: live.tva,
          ttc: live.ttc,
          du: live.du,
          acomptePct: num(form.acomptePct),
        }
      : {
          totalLignes: r2(courant.lignes.reduce((s, l) => s + Number(l.totalLigne || 0), 0)),
          coefficient: courant.coefficient,
          ht: courant.montantHt,
          taux: courant.tauxTva,
          tva: courant.montantTva,
          ttc: courant.montantTtc,
          du: courant.montant,
          acomptePct: courant.acomptePct,
        }
    : null;
  // Écart de l'avenant (montant enregistré, ou estimation si modifications en cours) avec la version en vigueur
  const ecartAvenant =
    enVigueur && courant ? r2((previsu && !previsu.coefInconnu ? previsu.du : courant.montant) - enVigueur.montant) : null;

  const lignesAffichees = editable ? null : courant?.lignes ?? [];
  // Avance reçue avec la commande (versements affectés) : déduite du montant dû
  const avance = data.commande?.avance ?? 0;
  const montantDu = previsu && !previsu.coefInconnu ? previsu.du : recap?.du ?? null;
  const coefClient = data.commande?.coefficientClient ?? null;

  return (
    <Card className="cmyk-border-top">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="flex flex-wrap items-center gap-2">
              <FileText className="h-5 w-5" />
              Devis
              {courant && <span className="font-mono text-base font-semibold">{courant.numeroDevis}</span>}
              {courant && (
                <Badge className={DEVIS_BADGE[courant.statut] || "badge-neutral"}>{courant.statut}</Badge>
              )}
              {courant && courant.version > 1 && <Badge variant="neutral">Version {courant.version}</Badge>}
              {courant?.avenant && <Badge variant="priority">Avenant</Badge>}
            </CardTitle>
            <CardDescription className="mt-1">
              {courant
                ? suiviDevis(courant)
                : editable
                  ? "Aucun devis — composez les lignes puis enregistrez le brouillon (le numéro reprend le code commande)."
                  : "Aucun devis pour cette commande."}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Impression de la version affichée (enregistrée) */}
            {courant && (
              <LienImpression
                href={cheminImpression.devis(courant.id)}
                titre={`Imprimer ${courant.numeroDevis}`}
                className="h-10"
              />
            )}
            {editable && (
              <Button onClick={enregistrer} disabled={saving || (courant ? !modifie : form.lignes.length === 0)}>
                {saving ? <Loader2 className="animate-spin" /> : <Save />}
                {avenantEnCours
                  ? "Enregistrer l'avenant"
                  : verificationGerant
                    ? "Enregistrer les corrections"
                    : "Enregistrer le brouillon"}
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Alertes */}
        <div className="space-y-2 empty:hidden">
          {avenantEnCours && (
            <Alerte ton="warning" icone={<FilePen className="h-4 w-4" />}>
              <span className="font-semibold">Avenant en cours</span>
              {courant?.motifAvenant ? ` — motif : ${courant.motifAvenant}` : ""}.{" "}
              {enVigueur ? (
                <>
                  La version acceptée <span className="font-mono">{enVigueur.numeroDevis}</span> (
                  {formatDA(enVigueur.montant)}) reste en vigueur jusqu&apos;à la validation de l&apos;avenant par le
                  gérant
                  {ecartAvenant !== null && ecartAvenant !== 0 && (
                    <>
                      {" "}— écart {ecartAvenant > 0 ? "+" : "−"}
                      {formatDA(Math.abs(ecartAvenant))}
                    </>
                  )}
                  .
                </>
              ) : (
                "La version acceptée reste en vigueur jusqu'à la validation de l'avenant par le gérant."
              )}{" "}
              {editable
                ? "Modifiez les lignes puis enregistrez ; l'avenant se valide (ou s'abandonne) dans la procédure."
                : "L'avenant se valide (ou s'abandonne) dans la procédure."}
            </Alerte>
          )}
          {preliminaire && (
            <Alerte ton="warning" icone={<Info className="h-4 w-4" />}>
              Estimation préliminaire — tracé à valider après conversion
            </Alerte>
          )}
          {courant?.statut === DEVIS.BROUILLON && courant.motifAjustement && (
            <Alerte ton="warning" icone={<AlertTriangle className="h-4 w-4" />}>
              Ajustement demandé : {courant.motifAjustement}
            </Alerte>
          )}
          {verificationGerant && (
            <Alerte ton="info" icone={<FilePen className="h-4 w-4" />}>
              Devis soumis à votre vérification : corrigez les lignes, le coefficient ou le délai si besoin,
              enregistrez, puis validez-le.
              {onAction && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => onAction("valider_devis")} disabled={modifie}>
                    Valider le devis
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => onAction("ajuster_devis")} disabled={modifie}>
                    Demander un ajustement
                  </Button>
                  {modifie && <span className="self-center text-xs">Enregistrez d&apos;abord vos corrections.</span>}
                </div>
              )}
            </Alerte>
          )}
          {courant?.statut === DEVIS.VALIDE && ech?.envoyerAvant && (
            ech.envoiEnRetard ? (
              <Alerte ton="danger" icone={<AlertTriangle className="h-4 w-4" />}>
                Envoi en retard — le devis devait être envoyé avant le {formatDateHeure(ech.envoyerAvant)}
              </Alerte>
            ) : (
              <Alerte ton="info" icone={<Clock className="h-4 w-4" />}>
                À envoyer avant le {formatDateHeure(ech.envoyerAvant)}
              </Alerte>
            )
          )}
          {courant?.statut === DEVIS.ENVOYE && ech?.valableJusquau && (
            ech.expire ? (
              <Alerte ton="danger" icone={<AlertTriangle className="h-4 w-4" />}>
                Expiré — validité dépassée depuis le {formatDate(ech.valableJusquau)}
              </Alerte>
            ) : (
              <Alerte ton="info" icone={<Clock className="h-4 w-4" />}>
                Expire le {formatDate(ech.valableJusquau)}
              </Alerte>
            )
          )}
          {!editable && courant?.statut === DEVIS.BROUILLON && (recue || avenantEnCours) && !aLeRole && (
            <Alerte ton="neutral" icone={<Lock className="h-4 w-4" />}>
              Modification réservée à l'administration et au gérant
            </Alerte>
          )}
        </div>

        {/* Lignes */}
        {editable ? (
          <div className="space-y-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[180px]">Article</TableHead>
                  <TableHead className="min-w-[200px]">Désignation</TableHead>
                  <TableHead className="min-w-[140px]">Calcul</TableHead>
                  <TableHead className="min-w-[100px] text-right">Quantité</TableHead>
                  <TableHead className="min-w-[120px] text-right">Prix unit.</TableHead>
                  <TableHead className="min-w-[110px] text-right">Total</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {form.lignes.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-6 text-center text-sm text-muted-foreground">
                      Aucune ligne — choisissez un article dans « + Ajouter un article… » ci-dessous, ou ajoutez une
                      ligne libre.
                    </TableCell>
                  </TableRow>
                ) : (
                  form.lignes.map((l) => {
                    const connu = l.articleId == null || articles.some((a) => a.id === l.articleId);
                    const pu = prixLigne(l);
                    return (
                      <Fragment key={l.cle}>
                      <TableRow className={cn("hover:bg-transparent", l.composants && "border-b-0")}>
                        <TableCell className="p-2">
                          <select
                            aria-label="Article"
                            className={selectClass}
                            value={l.articleId ?? ""}
                            onChange={(e) => choisirArticle(l, e.target.value)}
                          >
                            <option value="">— Ligne libre —</option>
                            {!connu && <option value={l.articleId ?? ""}>{l.designation} (inactif)</option>}
                            {articles.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.designation}
                                {a.compose ? " (composé)" : ""}
                              </option>
                            ))}
                          </select>
                        </TableCell>
                        <TableCell className="p-2">
                          <Input
                            aria-label="Désignation"
                            className="h-10"
                            value={l.designation}
                            onChange={(e) => majLigne(l.cle, { designation: e.target.value })}
                            placeholder="Désignation"
                          />
                        </TableCell>
                        <TableCell className="p-2">
                          <select
                            aria-label="Type de calcul"
                            className={selectClass}
                            value={l.typeCalcul}
                            onChange={(e) => majLigne(l.cle, { typeCalcul: e.target.value })}
                          >
                            {Object.entries(TYPE_CALCUL_LABELS).map(([v, lib]) => (
                              <option key={v} value={v}>
                                {lib}
                              </option>
                            ))}
                            {!TYPE_CALCUL_LABELS[l.typeCalcul] && <option value={l.typeCalcul}>{l.typeCalcul}</option>}
                          </select>
                        </TableCell>
                        <TableCell className="p-2">
                          <Input
                            aria-label="Quantité"
                            className="h-10 text-right"
                            type="number"
                            min={0}
                            step="any"
                            value={l.quantite}
                            onChange={(e) => majLigne(l.cle, { quantite: e.target.value })}
                          />
                        </TableCell>
                        <TableCell className="p-2">
                          {l.composants ? (
                            <Input
                              aria-label="Prix unitaire (somme des composants)"
                              title="Somme des composants"
                              className="h-10 text-right"
                              value={formatDA(pu)}
                              disabled
                            />
                          ) : (
                            <Input
                              aria-label="Prix unitaire"
                              className="h-10 text-right"
                              type="number"
                              min={0}
                              step="0.01"
                              value={l.prixUnitaire}
                              onChange={(e) => majLigne(l.cle, { prixUnitaire: e.target.value })}
                            />
                          )}
                        </TableCell>
                        <TableCell className="p-2 text-right font-mono text-xs">
                          {formatDA(totalLigne(num(l.quantite), pu))}
                        </TableCell>
                        <TableCell className="p-2">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive"
                            onClick={() => retirerLigne(l.cle)}
                            title="Retirer la ligne"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                      {l.composants && (
                        <TableRow className="hover:bg-transparent">
                          <TableCell colSpan={7} className="px-2 pb-3 pt-0">
                            <div className="ml-4 rounded-md border border-dashed bg-muted/30 p-2">
                              <p className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                                <Layers className="h-3.5 w-3.5" />
                                Composition (interne — le client ne voit que « {l.designation || "l'article"} » et son prix)
                              </p>
                              <Table>
                                <TableBody>
                                  {l.composants.length === 0 && (
                                    <TableRow className="hover:bg-transparent">
                                      <TableCell colSpan={5} className="py-2 text-center text-xs text-muted-foreground">
                                        Aucun composant — ajoutez-en un.
                                      </TableCell>
                                    </TableRow>
                                  )}
                                  {l.composants.map((c) => {
                                    const composantConnu =
                                      c.articleId == null || articlesSimples.some((a) => a.id === c.articleId);
                                    return (
                                      <TableRow key={c.cle} className="hover:bg-transparent">
                                        <TableCell className="p-1.5">
                                          <select
                                            aria-label="Composant"
                                            className={selectClass}
                                            value={c.articleId ?? ""}
                                            onChange={(e) => choisirComposant(l, c, e.target.value)}
                                          >
                                            <option value="">— Choisir un article —</option>
                                            {!composantConnu && (
                                              <option value={c.articleId ?? ""}>{c.designation} (inactif)</option>
                                            )}
                                            {articlesSimples.map((a) => (
                                              <option key={a.id} value={a.id}>
                                                {a.designation}
                                              </option>
                                            ))}
                                          </select>
                                        </TableCell>
                                        <TableCell className="p-1.5 text-xs text-muted-foreground">
                                          {TYPE_CALCUL_LABELS[c.typeCalcul] || c.typeCalcul}
                                        </TableCell>
                                        <TableCell className="w-32 p-1.5">
                                          <Input
                                            aria-label={`Quantité de ${c.designation || "composant"}`}
                                            className="h-9 text-right"
                                            type="number"
                                            min={0}
                                            step="any"
                                            value={c.quantite}
                                            onChange={(e) => majComposant(l, c.cle, { quantite: e.target.value })}
                                          />
                                        </TableCell>
                                        <TableCell className="w-28 p-1.5 text-right font-mono text-xs text-muted-foreground">
                                          × {formatDA(num(c.prixUnitaire))}
                                        </TableCell>
                                        <TableCell className="w-28 p-1.5 text-right font-mono text-xs">
                                          {formatDA(totalLigne(num(c.quantite), num(c.prixUnitaire)))}
                                        </TableCell>
                                        <TableCell className="w-10 p-1.5">
                                          <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-7 w-7 text-destructive"
                                            onClick={() =>
                                              majComposants(l, (l.composants ?? []).filter((x) => x.cle !== c.cle))
                                            }
                                            title="Retirer le composant"
                                          >
                                            <Trash2 className="h-3 w-3" />
                                          </Button>
                                        </TableCell>
                                      </TableRow>
                                    );
                                  })}
                                </TableBody>
                              </Table>
                              <div className="mt-1 flex items-center justify-between gap-2">
                                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => ajouterComposant(l)}>
                                  <Plus className="h-3.5 w-3.5" />
                                  Ajouter un composant
                                </Button>
                                <span className="text-xs">
                                  Prix unitaire de « {l.designation || "l'article"} » :{" "}
                                  <span className="font-mono font-semibold">{formatDA(pu)}</span>
                                </span>
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                      </Fragment>
                    );
                  })
                )}
              </TableBody>
            </Table>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Ajouter un article au devis"
                className={cn(selectClass, "h-9 w-auto min-w-[240px] border-primary/50")}
                value=""
                onChange={(e) => e.target.value && ajouterArticle(e.target.value)}
              >
                <option value="">+ Ajouter un article…</option>
                {articles.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.designation}
                    {a.compose ? " (composé)" : ""}
                  </option>
                ))}
              </select>
              <Button variant="outline" size="sm" onClick={ajouterLigne}>
                <Plus />
                Ligne libre
              </Button>
            </div>
          </div>
        ) : (
          courant && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Désignation</TableHead>
                  <TableHead>Calcul</TableHead>
                  <TableHead className="text-right">Quantité</TableHead>
                  <TableHead className="text-right">Prix unit.</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lignesAffichees!.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                      Aucune ligne
                    </TableCell>
                  </TableRow>
                ) : (
                  lignesAffichees!.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell>
                        {l.designation}
                        {l.composants && l.composants.length > 0 && (
                          <p className="mt-0.5 flex items-start gap-1 text-xs text-muted-foreground" title="Détail interne, absent du devis client">
                            <Layers className="mt-0.5 h-3 w-3 shrink-0" />
                            {l.composants.map((c) => `${c.quantite} × ${c.designation}`).join(" + ")}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {TYPE_CALCUL_LABELS[l.typeCalcul] || l.typeCalcul}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">{l.quantite}</TableCell>
                      <TableCell className="text-right font-mono text-xs">{formatDA(l.prixUnitaire)}</TableCell>
                      <TableCell className="text-right font-mono text-xs">{formatDA(l.totalLigne)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          )
        )}

        {(courant || editable) && (
          <div className="grid gap-6 lg:grid-cols-[1fr_minmax(260px,340px)]">
            {/* Paramètres du devis */}
            <div className="grid gap-4 sm:grid-cols-2">
              {editable ? (
                <>
                  {voitCoef && (
                  <Champ
                    label={
                      coefClient != null
                        ? `Coefficient de marge (client${data.commande?.clientNom ? ` ${data.commande.clientNom}` : ""} : × ${coefClient})`
                        : "Coefficient de marge"
                    }
                  >
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={form.coefficient}
                      placeholder="Coefficient du client"
                      onChange={(e) => majForm({ coefficient: e.target.value })}
                    />
                  </Champ>
                  )}
                  <Champ label="Délai de production (jours)">
                    <Input
                      type="number"
                      min={0}
                      step={1}
                      value={form.delaiProductionJ}
                      onChange={(e) => majForm({ delaiProductionJ: e.target.value })}
                    />
                  </Champ>
                  <Champ label="Validité (jours)">
                    <Input
                      type="number"
                      min={1}
                      step={1}
                      value={form.validiteJ}
                      placeholder={data.parametres ? String(data.parametres.validiteDevisJ) : undefined}
                      onChange={(e) => majForm({ validiteJ: e.target.value })}
                    />
                  </Champ>
                  <Champ label="Acompte (%)">
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      value={form.acomptePct}
                      placeholder={data.parametres ? String(data.parametres.acomptePctDefaut ?? 0) : undefined}
                      onChange={(e) => majForm({ acomptePct: e.target.value })}
                    />
                  </Champ>
                  <div className="sm:col-span-2">
                    <Champ label="Conditions de paiement">
                      <Textarea
                        rows={2}
                        value={form.conditionsPaiement}
                        placeholder="ex. acompte à la commande, solde à la livraison"
                        onChange={(e) => majForm({ conditionsPaiement: e.target.value })}
                      />
                    </Champ>
                  </div>
                  <div className="sm:col-span-2">
                    <Champ label="Notes">
                      <Textarea rows={2} value={form.notes} onChange={(e) => majForm({ notes: e.target.value })} />
                    </Champ>
                  </div>
                </>
              ) : (
                courant && (
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:col-span-2">
                    {voitCoef && <Info2 label="Coefficient" valeur={`× ${courant.coefficient}`} />}
                    <Info2
                      label="Délai de production"
                      valeur={courant.delaiProductionJ != null ? `${courant.delaiProductionJ} j` : "—"}
                    />
                    <Info2 label="Validité" valeur={`${courant.validiteJ} j`} />
                    <Info2 label="Acompte" valeur={`${courant.acomptePct} %`} />
                    <div className="col-span-2">
                      <Info2 label="Conditions de paiement" valeur={courant.conditionsPaiement || "—"} />
                    </div>
                    {courant.notes && (
                      <div className="col-span-2">
                        <Info2 label="Notes" valeur={courant.notes} />
                      </div>
                    )}
                  </dl>
                )
              )}
            </div>

            {/* Récapitulatif */}
            <div className="rounded-md border bg-muted/30 p-4 text-sm">
              <p className="mb-2 font-semibold">Récapitulatif</p>
              {recap ? (
                <dl className="space-y-1.5">
                  <LigneRecap label="Total des lignes" valeur={formatDA(recap.totalLignes)} />
                  {voitCoef && <LigneRecap label="Coefficient" valeur={`× ${recap.coefficient}`} />}
                  {avecFacture ? (
                    <>
                      <LigneRecap label="Total HT" valeur={formatDA(recap.ht)} />
                      <LigneRecap label={`TVA (${recap.taux} %)`} valeur={formatDA(recap.tva)} />
                      <LigneRecap label="Total TTC" valeur={formatDA(recap.ttc)} fort />
                    </>
                  ) : (
                    <LigneRecap label="Montant (sans facture)" valeur={formatDA(recap.du)} fort />
                  )}
                  {recap.acomptePct > 0 && (
                    <LigneRecap
                      label={`Acompte (${recap.acomptePct} %)`}
                      valeur={formatDA(r2((recap.du * recap.acomptePct) / 100))}
                    />
                  )}
                </dl>
              ) : (
                <p className="text-muted-foreground">Enregistrez le brouillon pour obtenir le chiffrage.</p>
              )}
              {previsu && (
                <div className="mt-3 border-t pt-3 text-xs">
                  <p className="font-medium text-amber-700">Modifications non enregistrées</p>
                  <p className="text-muted-foreground">
                    {avecFacture ? "Nouveau total TTC estimé" : "Nouveau montant estimé"} :{" "}
                    <span className="font-semibold text-foreground">{formatDA(previsu.du)}</span>
                    {voitCoef && previsu.coefInconnu && " (hors coefficient du client, appliqué à l'enregistrement)"}
                  </p>
                </div>
              )}
              {avance > 0 && (
                <dl className="mt-3 space-y-1.5 border-t pt-3">
                  <LigneRecap label="Avance encaissée" valeur={formatDA(avance)} />
                  {montantDu !== null && (
                    <LigneRecap
                      label={montantDu - avance >= 0 ? "Reste à payer" : "Trop-perçu"}
                      valeur={formatDA(Math.abs(r2(montantDu - avance)))}
                      fort
                    />
                  )}
                </dl>
              )}
            </div>
          </div>
        )}

        {/* Versions précédentes */}
        {precedentes.length > 0 && (
          <div className="border-t pt-4">
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <History className="h-4 w-4" />
              Versions précédentes
            </p>
            <div className="space-y-2">
              {precedentes.map((v) => (
                <div
                  key={v.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border p-2 text-sm"
                >
                  <span className="font-mono text-xs font-medium">{v.numeroDevis}</span>
                  <Badge className={DEVIS_BADGE[v.statut] || "badge-neutral"}>{v.statut}</Badge>
                  {v.avenant && <Badge variant="priority">Avenant</Badge>}
                  <span className="font-mono text-xs">{formatDA(v.montant)}</span>
                  {v.createdAt && <span className="text-xs text-muted-foreground">{formatDate(v.createdAt)}</span>}
                  {v.motifAjustement && (
                    <span className="w-full text-xs text-muted-foreground">Motif : {v.motifAjustement}</span>
                  )}
                  {v.avenant && v.motifAvenant && (
                    <span className="w-full text-xs text-muted-foreground">Motif de l&apos;avenant : {v.motifAvenant}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────── Sous-composants ───────────────────────────

function suiviDevis(d: DevisDTO): string {
  const parts: string[] = [];
  if (d.proposeLe) parts.push(`Soumis le ${formatDate(d.proposeLe)}${d.proposePar ? ` par ${d.proposePar}` : ""}`);
  if (d.dateValidationGerant)
    parts.push(`validé le ${formatDate(d.dateValidationGerant)}${d.validePar ? ` par ${d.validePar}` : ""}`);
  if (d.dateReceptionClient) parts.push(`envoyé le ${formatDate(d.dateReceptionClient)}`);
  if (d.dateValidationClient) parts.push(`accepté le ${formatDate(d.dateValidationClient)}`);
  if (d.dateRefus) parts.push(`refusé le ${formatDate(d.dateRefus)}`);
  if (parts.length === 0) return d.statut === DEVIS.BROUILLON ? "Brouillon en cours de préparation" : "";
  const s = parts.join(" · ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const TONS = {
  info: "border-primary/30 bg-primary/5 text-foreground",
  warning: "border-amber-400/50 bg-amber-50 text-amber-900",
  danger: "border-destructive/40 bg-destructive/5 text-destructive",
  neutral: "border-border bg-muted/40 text-muted-foreground",
};

function Alerte({ ton, icone, children }: { ton: keyof typeof TONS; icone: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={cn("flex items-start gap-2 rounded-md border p-3 text-sm", TONS[ton])}>
      <span className="mt-0.5 shrink-0">{icone}</span>
      <span>{children}</span>
    </div>
  );
}

function Champ({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function Info2({ label, valeur }: { label: string; valeur: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-line">{valeur}</dd>
    </div>
  );
}

function LigneRecap({ label, valeur, fort }: { label: string; valeur: string; fort?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between gap-3", fort && "border-t pt-1.5 text-base font-bold")}>
      <dt className={fort ? "" : "text-muted-foreground"}>{label}</dt>
      <dd className="font-mono">{valeur}</dd>
    </div>
  );
}
