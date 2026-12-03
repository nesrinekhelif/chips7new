"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Building2, Cog, FileText, Frame, Inbox, Layers, Loader2, Lock, Receipt, Save, Settings } from "lucide-react";
import { formatDate } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import { ListeCard } from "@/components/parametres/liste-card";

interface Parametres {
  tauxTva: number;
  validiteDevisJ: number;
  delaiEnvoiDevisH: number;
  acomptePctDefaut: number;
  delaiMaxEtapeJ: number;
  raisonSociale: string;
  adresse: string | null;
  telephone: string | null;
  email: string | null;
  identifiantFiscal: string | null;
  factureModele: string;
  factureNumeroDepart: number;
  updatedAt?: string;
}

type Formulaire = Record<keyof Omit<Parametres, "updatedAt">, string>;

const VIDE: Formulaire = {
  tauxTva: "",
  validiteDevisJ: "",
  delaiEnvoiDevisH: "",
  acomptePctDefaut: "",
  delaiMaxEtapeJ: "",
  raisonSociale: "",
  adresse: "",
  telephone: "",
  email: "",
  identifiantFiscal: "",
  factureModele: "",
  factureNumeroDepart: "",
};

function versFormulaire(p: Parametres): Formulaire {
  return {
    tauxTva: String(p.tauxTva ?? ""),
    validiteDevisJ: String(p.validiteDevisJ ?? ""),
    delaiEnvoiDevisH: String(p.delaiEnvoiDevisH ?? ""),
    acomptePctDefaut: String(p.acomptePctDefaut ?? 0),
    delaiMaxEtapeJ: String(p.delaiMaxEtapeJ ?? 2),
    raisonSociale: p.raisonSociale ?? "",
    adresse: p.adresse ?? "",
    telephone: p.telephone ?? "",
    email: p.email ?? "",
    identifiantFiscal: p.identifiantFiscal ?? "",
    factureModele: p.factureModele ?? "FAC {NNNNN}/{AA}",
    factureNumeroDepart: String(p.factureNumeroDepart ?? 1),
  };
}

export default function ParametresPage() {
  const { data: session } = useSession();
  const { toast } = useToast();
  const user = (session?.user ?? {}) as { role?: string; roles?: string[] };
  const peutModifier = user.role === "admin" || (Array.isArray(user.roles) && user.roles.includes("gerant"));

  const [form, setForm] = useState<Formulaire>(VIDE);
  const [majLe, setMajLe] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});

  useEffect(() => {
    fetch("/api/parametres")
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error);
        return r.json();
      })
      .then((p: Parametres) => {
        setForm(versFormulaire(p));
        setMajLe(p.updatedAt ?? null);
      })
      .catch((e) => toast({ title: "Chargement impossible", description: e?.message, variant: "error" }))
      .finally(() => setLoading(false));
  }, [toast]);

  const maj = (cle: keyof Formulaire, v: string) => setForm((f) => ({ ...f, [cle]: v }));

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErreurs({});
    const res = await fetch("/api/parametres", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        tauxTva: Number(form.tauxTva),
        validiteDevisJ: Number(form.validiteDevisJ),
        delaiEnvoiDevisH: Number(form.delaiEnvoiDevisH),
        acomptePctDefaut: Number(form.acomptePctDefaut || 0),
        delaiMaxEtapeJ: Number(form.delaiMaxEtapeJ || 2),
        factureNumeroDepart: Number(form.factureNumeroDepart || 1),
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setErreurs(data.fieldErrors ?? {});
      toast({ title: "Enregistrement refusé", description: data.error, variant: "error" });
      return;
    }
    setForm(versFormulaire(data));
    setMajLe(data.updatedAt ?? null);
    toast({ title: "Paramètres enregistrés", variant: "success" });
  }

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const champ = (cle: keyof Formulaire, label: string, props: React.ComponentProps<typeof Input> = {}, aide?: string) => (
    <div className="space-y-2">
      <Label htmlFor={`param-${cle}`}>{label}</Label>
      <Input
        id={`param-${cle}`}
        value={form[cle]}
        onChange={(e) => maj(cle, e.target.value)}
        disabled={!peutModifier}
        {...props}
      />
      {erreurs[cle] ? (
        <p className="text-xs text-destructive">{erreurs[cle]}</p>
      ) : (
        aide && <p className="text-xs text-muted-foreground">{aide}</p>
      )}
    </div>
  );

  return (
    <form onSubmit={enregistrer} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Settings className="h-6 w-6 text-primary" />
            Paramètres
          </h1>
          <p className="text-sm text-muted-foreground">
            Valeurs utilisées pour les devis et les documents
            {majLe ? ` · dernière modification le ${formatDate(majLe)}` : ""}
          </p>
        </div>
        {peutModifier ? (
          <Button type="submit" disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Enregistrer
          </Button>
        ) : (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Lock className="h-4 w-4" />
            Lecture seule — modification réservée au gérant et aux administrateurs
          </p>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="cmyk-border-top">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Devis
            </CardTitle>
            <CardDescription>Valeurs par défaut appliquées à chaque nouveau devis</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {champ(
              "tauxTva",
              "Taux de TVA (%)",
              { type: "number", min: 0, max: 100, step: "0.01", required: true },
              "Appliqué seulement aux commandes avec facture"
            )}
            {champ(
              "acomptePctDefaut",
              "Acompte par défaut (%)",
              { type: "number", min: 0, max: 100, step: "0.01", required: true },
              "Modifiable sur chaque devis"
            )}
            {champ(
              "validiteDevisJ",
              "Validité du devis (jours)",
              { type: "number", min: 1, max: 365, step: 1, required: true },
              "Au-delà, le devis envoyé est signalé « Expiré »"
            )}
            {champ(
              "delaiEnvoiDevisH",
              "Délai d'envoi du devis (heures)",
              { type: "number", min: 1, max: 720, step: 1, required: true },
              "Entre la validation par le gérant et l'envoi au client"
            )}
          </CardContent>
        </Card>

        <Card className="cmyk-border-top">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5" />
              Entreprise
            </CardTitle>
            <CardDescription>Coordonnées reprises sur les devis et factures</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              {champ("raisonSociale", "Raison sociale *", { required: true })}
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="param-adresse">Adresse</Label>
              <Textarea
                id="param-adresse"
                rows={2}
                value={form.adresse}
                onChange={(e) => maj("adresse", e.target.value)}
                disabled={!peutModifier}
              />
              {erreurs.adresse && <p className="text-xs text-destructive">{erreurs.adresse}</p>}
            </div>
            {champ("telephone", "Téléphone", { type: "tel" })}
            {champ("email", "E-mail", { type: "email" })}
            <div className="sm:col-span-2">
              {champ("identifiantFiscal", "Identifiant fiscal (NIF)")}
            </div>
          </CardContent>
        </Card>

        <Card className="cmyk-border-top">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5" />
              Factures
            </CardTitle>
            <CardDescription>Numérotation des factures émises une fois la commande soldée</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              {champ(
                "factureModele",
                "Modèle du N° de facture",
                { required: true, maxLength: 60, className: "font-mono" },
                "{NNNNN} = numéro (autant de N que de chiffres), {AA} = année sur 2 chiffres, {AAAA} = année complète. Ex. « FAC {NNNNN}/{AA} » donne FAC 00012/26."
              )}
            </div>
            {champ(
              "factureNumeroDepart",
              "Numéro de départ",
              { type: "number", min: 1, step: 1, required: true },
              "Le prochain numéro attribué ne sera jamais inférieur à cette valeur (le compteur repart à chaque année)."
            )}
          </CardContent>
        </Card>

        <Card className="cmyk-border-top">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Inbox className="h-5 w-5" />
              Ma file
            </CardTitle>
            <CardDescription>Signalement des commandes en retard dans la file de travail</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {champ(
              "delaiMaxEtapeJ",
              "Délai maximal par étape (jours)",
              { type: "number", min: 1, max: 60, step: 1, required: true },
              "Sans action au-delà, la commande passe en retard. L'envoi et la validité du devis, et le délai de production, gardent leur propre délai."
            )}
          </CardContent>
        </Card>

        <ListeCard liste="types-machine" icone={Cog} peutModifier={peutModifier} />
        <ListeCard liste="types-carton" icone={Layers} peutModifier={peutModifier} />
        <ListeCard liste="marges-contour" icone={Frame} peutModifier={peutModifier} />
      </div>
    </form>
  );
}
