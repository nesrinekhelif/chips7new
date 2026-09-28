"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ArrowLeft,
  FileText,
  Loader2,
  Upload,
  X,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { formatBytes } from "@/lib/utils";
import { CAS_B } from "@/lib/workflow";

const CANAUX = ["WhatsApp", "Email", "Téléphone", "Sur place"];
import { useToast } from "@/components/ui/toast";

interface Client {
  id: number;
  nom: string;
  modePaiement?: string | null;
}

type UploadState = "attente" | "envoi" | "ok" | "erreur";

interface FichierLocal {
  key: string;
  file: File;
  etat: UploadState;
  erreur?: string;
}

const selectClass =
  "flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm";

function sansExtension(nom: string) {
  const i = nom.lastIndexOf(".");
  return i > 0 ? nom.slice(0, i) : nom;
}

export default function NouvelleCommandePage() {
  const router = useRouter();
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);

  const [clients, setClients] = useState<Client[]>([]);
  const [fichiers, setFichiers] = useState<FichierLocal[]>([]);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<any>({
    clientId: null,
    nomFichier: "",
    dateCommande: new Date().toISOString().split("T")[0],
    canalReception: "WhatsApp",
    typeEntree: "TRACE_FOURNI",
    quantite: 1,
    avecFacture: false,
    typeCarton: "",
    typeMachine: "",
    delaiEnlevementJ: 0,
    longueurMm: "",
    largeurMm: "",
    prixChip7: "",
    verse: "",
    observation: "",
    fichierRecu: false,
  });

  useEffect(() => {
    fetch("/api/clients")
      .then((r) => r.json())
      .then((d) => setClients(Array.isArray(d) ? d : []));
  }, []);

  const update = (key: string, value: any) =>
    setForm((f: any) => ({ ...f, [key]: value }));

  function ajouterFichiers(liste: FileList | null) {
    if (!liste || liste.length === 0) return;
    const nouveaux = Array.from(liste).map((file) => ({
      key: `${file.name}-${file.size}-${file.lastModified}`,
      file,
      etat: "attente" as UploadState,
    }));
    setFichiers((prev) => {
      const connus = new Set(prev.map((f) => f.key));
      return [...prev, ...nouveaux.filter((f) => !connus.has(f.key))];
    });
    // Nom de la commande = nom du premier fichier client s'il n'est pas encore saisi
    setForm((f: any) => ({
      ...f,
      nomFichier: f.nomFichier || sansExtension(nouveaux[0].file.name),
      fichierRecu: true,
    }));
  }

  function retirerFichier(key: string) {
    setFichiers((prev) => {
      const reste = prev.filter((f) => f.key !== key);
      if (reste.length === 0) update("fichierRecu", false);
      return reste;
    });
  }

  function setEtat(key: string, etat: UploadState, erreur?: string) {
    setFichiers((prev) =>
      prev.map((f) => (f.key === key ? { ...f, etat, erreur } : f))
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.nomFichier.trim()) {
      toast({ title: "Nom du fichier obligatoire", variant: "error" });
      return;
    }
    if (Number(form.verse) > 0 && !form.clientId) {
      toast({
        title: "Client requis",
        description: "Un versement initial doit être rattaché à un client.",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    const res = await fetch("/api/commandes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        prixChip7: Number(form.prixChip7 || 0),
        verse: Number(form.verse || 0),
      }),
    });
    const result = await res.json();
    if (!res.ok) {
      toast({ title: "Erreur", description: result.error, variant: "error" });
      setSaving(false);
      return;
    }

    // Déposer les fichiers client un par un sur la commande créée
    let echecs = 0;
    for (const f of fichiers) {
      setEtat(f.key, "envoi");
      const fd = new FormData();
      fd.append("file", f.file);
      try {
        const up = await fetch(`/api/commandes/${result.id}/fichiers`, {
          method: "POST",
          body: fd,
        });
        if (up.ok) {
          setEtat(f.key, "ok");
        } else {
          const err = await up.json().catch(() => ({}));
          setEtat(f.key, "erreur", err.error);
          echecs++;
        }
      } catch {
        setEtat(f.key, "erreur", "Connexion perdue");
        echecs++;
      }
    }

    if (echecs > 0) {
      toast({
        title: `Commande ${result.numero} créée`,
        description: `${echecs} fichier(s) n'ont pas pu être déposés. Réessayez depuis la fiche commande.`,
        variant: "error",
      });
    } else {
      toast({
        title: "Commande créée",
        description: fichiers.length
          ? `${result.numero} — ${fichiers.length} fichier(s) déposé(s)`
          : result.numero,
        variant: "success",
      });
    }
    router.push(`/app/commandes/${result.id}`);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild>
            <Link href="/app/commandes" aria-label="Retour aux commandes">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Nouvelle commande</h1>
            <p className="text-sm text-muted-foreground">
              Étape 1 — réception. Le numéro interne est automatique ; la référence est attribuée par le service technique.
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href="/app/commandes">Annuler</Link>
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {saving ? "Création…" : "Créer la commande"}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Formulaire */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Client & commande</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="client">Client</Label>
                  <select
                    id="client"
                    value={form.clientId || ""}
                    onChange={(e) => {
                      const client = clients.find((c) => c.id === Number(e.target.value));
                      update("clientId", client ? client.id : null);
                      // Un client qui paie en espèces n'a pas de facture (donc pas de TVA)
                      if (client) update("avecFacture", !/^esp/i.test(client.modePaiement || ""));
                    }}
                    className={selectClass}
                  >
                    <option value="">— Sans client —</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nom}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="nomFichier">Nom du fichier *</Label>
                  <Input
                    id="nomFichier"
                    value={form.nomFichier}
                    onChange={(e) => update("nomFichier", e.target.value)}
                    placeholder="ex. FORME-123"
                    required
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="date">Date</Label>
                  <Input
                    id="date"
                    type="date"
                    value={form.dateCommande}
                    onChange={(e) => update("dateCommande", e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="canal">Canal de réception</Label>
                  <select
                    id="canal"
                    value={form.canalReception}
                    onChange={(e) => update("canalReception", e.target.value)}
                    className={selectClass}
                  >
                    {CANAUX.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="delai">Délai enlèvement (j)</Label>
                  <Input
                    id="delai"
                    type="number"
                    min={0}
                    value={form.delaiEnlevementJ}
                    onChange={(e) => update("delaiEnlevementJ", Number(e.target.value))}
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="typeEntree">Type d'entrée reçu</Label>
                  <select
                    id="typeEntree"
                    value={form.typeEntree}
                    onChange={(e) => update("typeEntree", e.target.value)}
                    className={selectClass}
                  >
                    <option value="TRACE_FOURNI">Cas A — tracé fourni (CAO, vectoriel, PDF dimensionné)</option>
                    <option value={CAS_B}>Cas B — modèle / dessin / échantillon à convertir en tracé</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="quantite">Quantité</Label>
                  <Input
                    id="quantite"
                    type="number"
                    min={1}
                    value={form.quantite}
                    onChange={(e) => update("quantite", Number(e.target.value))}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Caractéristiques techniques</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="typeCarton">Type carton</Label>
                <Input
                  id="typeCarton"
                  value={form.typeCarton}
                  onChange={(e) => update("typeCarton", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="typeMachine">Type machine</Label>
                <Input
                  id="typeMachine"
                  value={form.typeMachine}
                  onChange={(e) => update("typeMachine", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="longueur">Longueur (mm)</Label>
                <Input
                  id="longueur"
                  type="number"
                  min={0}
                  value={form.longueurMm}
                  onChange={(e) => update("longueurMm", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="largeur">Largeur (mm)</Label>
                <Input
                  id="largeur"
                  type="number"
                  min={0}
                  value={form.largeurMm}
                  onChange={(e) => update("largeurMm", e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Prix & paiement</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="prix">Prix CHIP7 (DA)</Label>
                  <Input
                    id="prix"
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.prixChip7}
                    onChange={(e) => update("prixChip7", e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="verse">Versement initial (DA)</Label>
                  <Input
                    id="verse"
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.verse}
                    onChange={(e) => update("verse", e.target.value)}
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.avecFacture}
                  onChange={(e) => update("avecFacture", e.target.checked)}
                  className="h-4 w-4 rounded border-input"
                />
                Avec facture (TVA) — décocher pour un client qui paie en espèces sans facture
              </label>
              <div className="space-y-2">
                <Label htmlFor="observation">Observation</Label>
                <Textarea
                  id="observation"
                  value={form.observation}
                  onChange={(e) => update("observation", e.target.value)}
                  rows={3}
                />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Fichiers client */}
        <Card className="h-fit lg:sticky lg:top-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Fichiers client
            </CardTitle>
            <CardDescription>
              Déposés sur la commande juste après sa création.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  inputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                ajouterFichiers(e.dataTransfer.files);
              }}
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
                dragging
                  ? "border-primary bg-primary/5"
                  : "border-input hover:border-primary/60 hover:bg-muted/40"
              }`}
            >
              <Upload className="h-6 w-6 text-muted-foreground" />
              <p className="text-sm font-medium">Glissez les fichiers ici</p>
              <p className="text-xs text-muted-foreground">ou cliquez pour parcourir</p>
              <input
                ref={inputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  ajouterFichiers(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>

            {fichiers.length > 0 && (
              <ul className="space-y-2">
                {fichiers.map((f) => (
                  <li key={f.key} className="flex items-center gap-3 rounded-md border p-2">
                    <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium" title={f.file.name}>
                        {f.file.name}
                      </p>
                      <p
                        className={`text-xs ${
                          f.etat === "erreur" ? "text-destructive" : "text-muted-foreground"
                        }`}
                      >
                        {f.etat === "erreur"
                          ? f.erreur || "Échec du dépôt"
                          : formatBytes(f.file.size)}
                      </p>
                    </div>
                    {f.etat === "envoi" && (
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    )}
                    {f.etat === "ok" && <CheckCircle2 className="h-4 w-4 text-green-600" />}
                    {f.etat === "erreur" && <AlertCircle className="h-4 w-4 text-destructive" />}
                    {f.etat === "attente" && !saving && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => retirerFichier(f.key)}
                        aria-label={`Retirer ${f.file.name}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.fichierRecu}
                onChange={(e) => update("fichierRecu", e.target.checked)}
                className="h-4 w-4 rounded border-input"
              />
              Fichier reçu
            </label>
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
