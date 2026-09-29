"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import {
  AlertTriangle, Clock, FilePen, FileText, History, Info, Loader2, Lock, Plus, Save, Trash2,
} from "lucide-react";
import { cn, formatDA, formatDate } from "@/lib/utils";
import { CAS_B, STATUTS } from "@/lib/workflow";
import { DEVIS, arrondi2, calculerDevis, estAvenantEnCours, totalLigne } from "@/lib/devis";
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
}

interface LigneForm {
  cle: string;
  articleId: number | null;
  designation: string;
  typeCalcul: string;
  quantite: string;
  prixUnitaire: string;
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

const ROLES_EDITION = ["technique", "gerant"];
const selectClass = "flex h-10 w-full rounded-md border border-input bg-white px-2 text-sm disabled:opacity-50";
const r2 = arrondi2;
const num = (s: string) => {
  const n = parseFloat(String(s).replace(",", "."));
  return isFinite(n) ? n : 0;
};
let compteurCle = 0;
const nouvelleCle = () => `l${++compteurCle}`;

function formDepuis(d: DevisDTO | null, p: ReponseDevis["parametres"] | null): Form {
  if (!d) {
    return {
      lignes: [],
      coefficient: "", // vide : le serveur reprend le coefficient de marge du client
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

/** Aperçu local (lib/devis `calculerDevis`) tant que le brouillon n'est pas enregistré. */
function apercu(form: Form, avecFacture: boolean, tauxTva: number) {
  const coefInconnu = form.coefficient.trim() === "";
  const calcul = calculerDevis({
    lignes: form.lignes.map((l) => ({ quantite: num(l.quantite), prixUnitaire: num(l.prixUnitaire) })),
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
}: {
  commande: CommandePourDevis;
  /** Incrémenté par la page après une action de procédure : recharge le devis. */
  refresh?: number;
  /** Appelé après l'enregistrement du brouillon (les conditions de la procédure en dépendent). */
  onSaved?: () => void;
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
    setForm(formDepuis(d.courant, d.parametres));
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
  const editable = aLeRole && (courant ? courant.modifiable && (recue || avenantModifiable) : recue);

  // Articles actifs : chargés seulement si l'utilisateur peut éditer
  useEffect(() => {
    if (!editable || articles.length > 0) return;
    fetch("/api/articles")
      .then((r) => r.json())
      .then((a) => setArticles(Array.isArray(a) ? a.filter((x: Article) => x.actif) : []))
      .catch(() => setArticles([]));
  }, [editable, articles.length]);

  const initial = useMemo(() => (data ? formDepuis(data.courant, data.parametres) : null), [data]);
  const modifie = useMemo(() => {
    if (!form || !initial) return false;
    const sansCle = (f: Form) =>
      JSON.stringify({ ...f, lignes: f.lignes.map((l) => [l.articleId, l.designation, l.typeCalcul, l.quantite, l.prixUnitaire]) });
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
  if (!data || !form) return null;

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
  const ajouterLigne = () =>
    majForm({
      lignes: [
        ...form.lignes,
        { cle: nouvelleCle(), articleId: null, designation: "", typeCalcul: "forfait", quantite: "1", prixUnitaire: "" },
      ],
    });
  const retirerLigne = (cle: string) => majForm({ lignes: form.lignes.filter((l) => l.cle !== cle) });

  function choisirArticle(ligne: LigneForm, valeur: string) {
    if (!valeur) {
      majLigne(ligne.cle, { articleId: null });
      return;
    }
    const a = articles.find((x) => x.id === Number(valeur));
    if (!a) return;
    const q = quantiteProposee(a.type_calcul, commande);
    majLigne(ligne.cle, {
      articleId: a.id,
      designation: a.designation,
      typeCalcul: a.type_calcul,
      prixUnitaire: String(a.prixUnitaire),
      quantite: q ?? ligne.quantite ?? "1",
    });
  }

  async function enregistrer() {
    if (!form) return;
    const vide = form.lignes.find((l) => !l.designation.trim());
    if (vide) {
      toast({ title: "Ligne incomplète", description: "Chaque ligne doit avoir une désignation.", variant: "error" });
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
        prixUnitaire: num(l.prixUnitaire),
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
      title: "Brouillon enregistré",
      description: c ? `${c.numeroDevis} — ${formatDA(c.montant)}` : undefined,
      variant: "success",
    });
    onSaved?.();
  }

  // ── Récapitulatif ──
  const recap = courant
    ? {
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
  const previsu = editable && modifie ? apercu(form, avecFacture, tauxTvaParam) : null;
  // Écart de l'avenant (montant enregistré, ou estimation si modifications en cours) avec la version en vigueur
  const ecartAvenant =
    enVigueur && courant ? r2((previsu && !previsu.coefInconnu ? previsu.du : courant.montant) - enVigueur.montant) : null;

  const lignesAffichees = editable ? null : courant?.lignes ?? [];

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
                {avenantEnCours ? "Enregistrer l'avenant" : "Enregistrer le brouillon"}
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
              Modification réservée au service technique et au gérant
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
                      Aucune ligne — ajoutez un article ou une ligne libre.
                    </TableCell>
                  </TableRow>
                ) : (
                  form.lignes.map((l) => {
                    const connu = l.articleId == null || articles.some((a) => a.id === l.articleId);
                    return (
                      <TableRow key={l.cle} className="hover:bg-transparent">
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
                          <Input
                            aria-label="Prix unitaire"
                            className="h-10 text-right"
                            type="number"
                            min={0}
                            step="0.01"
                            value={l.prixUnitaire}
                            onChange={(e) => majLigne(l.cle, { prixUnitaire: e.target.value })}
                          />
                        </TableCell>
                        <TableCell className="p-2 text-right font-mono text-xs">
                          {formatDA(totalLigne(num(l.quantite), num(l.prixUnitaire)))}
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
                    );
                  })
                )}
              </TableBody>
            </Table>
            <Button variant="outline" size="sm" onClick={ajouterLigne}>
              <Plus />
              Ajouter une ligne
            </Button>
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
                      <TableCell>{l.designation}</TableCell>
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
                  <Champ label="Coefficient de marge">
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={form.coefficient}
                      placeholder="Coefficient du client"
                      onChange={(e) => majForm({ coefficient: e.target.value })}
                    />
                  </Champ>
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
                    <Info2 label="Coefficient" valeur={`× ${courant.coefficient}`} />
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
                  <LigneRecap label="Coefficient" valeur={`× ${recap.coefficient}`} />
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
                    {previsu.coefInconnu && " (hors coefficient du client, appliqué à l'enregistrement)"}
                  </p>
                </div>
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
