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
import {
  ArrowLeft,
  FileText,
  Loader2,
  Upload,
  X,
  CheckCircle2,
  AlertCircle,
  UserPlus,
} from "lucide-react";
import { cn, formatBytes, formatDA } from "@/lib/utils";
import { MODES } from "@/lib/modes";
import { normalizeMode } from "@/lib/validations/client";
import { CAS_B } from "@/lib/workflow";
import { champsManquants, labelChamp, type CleObligatoire } from "@/lib/commande-obligatoires";
import { useToast } from "@/components/ui/toast";
import { ClientPicker, type ClientOption } from "@/components/clients/client-picker";
import { ClientFormDialog } from "@/components/clients/client-form-dialog";
import { ListeSelect, useListe } from "@/components/parametres/liste-select";

const CANAUX = ["WhatsApp", "Email", "Téléphone", "Sur place"];

type UploadState = "attente" | "envoi" | "ok" | "erreur";

interface FichierLocal {
  key: string;
  file: File;
  etat: UploadState;
  erreur?: string;
}

const selectClass =
  "flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm";

/** Champ du formulaire à mettre au premier plan pour chaque donnée obligatoire. */
const ID_CHAMP: Record<CleObligatoire, string> = {
  clientId: "client",
  nomFichier: "nomFichier",
  dateCommande: "date",
  canalReception: "canal",
  typeCarton: "typeCarton",
  typeMachine: "typeMachine",
  largeurContourMm: "margeContour",
  effetMiroir: "effetMiroir",
  versement: "versement",
  verse: "verse",
};

function Obligatoire({ visible }: { visible: boolean }) {
  return visible ? <p className="text-xs text-destructive">Obligatoire</p> : null;
}

function sansExtension(nom: string) {
  const i = nom.lastIndexOf(".");
  return i > 0 ? nom.slice(0, i) : nom;
}

export default function NouvelleCommandePage() {
  const router = useRouter();
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);

  const typesMachine = useListe("types-machine");
  const typesCarton = useListe("types-carton");
  const margesContour = useListe("marges-contour");
  const [clients, setClients] = useState<ClientOption[]>([]);
  // Création d'un client sans quitter la commande : null = dialogue fermé, sinon le nom pré-rempli
  const [nouveauClient, setNouveauClient] = useState<string | null>(null);
  const [fichiers, setFichiers] = useState<FichierLocal[]>([]);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  // Après une première tentative d'envoi, les champs obligatoires encore vides restent signalés
  const [verifie, setVerifie] = useState(false);
  const [form, setForm] = useState<any>({
    clientId: null,
    nomFichier: "",
    dateCommande: new Date().toISOString().split("T")[0],
    canalReception: "",
    typeEntree: "TRACE_FOURNI",
    quantite: 1,
    avecFacture: false,
    typeCarton: "",
    typeMachine: "",
    delaiEnlevementJ: 0,
    longueurMm: "",
    largeurMm: "",
    effetMiroir: null, // true / false : choix Oui / Non obligatoire
    largeurContourMm: "",
    versement: null, // true / false : choix Oui / Non obligatoire
    verse: "",
    modeVersement: "Espèces",
    fichierRecu: false,
  });

  const manquants = verifie ? champsManquants(form) : [];
  const invalide = (cle: CleObligatoire) => manquants.includes(cle);
  const rouge = (cle: CleObligatoire) => invalide(cle) && "border-destructive ring-1 ring-destructive";

  async function chargerClients(): Promise<ClientOption[]> {
    const d = await fetch("/api/clients").then((r) => r.json()).catch(() => []);
    const liste = Array.isArray(d) ? d : [];
    setClients(liste);
    return liste;
  }

  useEffect(() => {
    chargerClients();
  }, []);

  const update = (key: string, value: any) =>
    setForm((f: any) => ({ ...f, [key]: value }));

  function choisirClient(client: ClientOption | null) {
    update("clientId", client ? client.id : null);
    if (!client) return;
    // Un client qui paie en espèces n'a pas de facture (donc pas de TVA)
    update("avecFacture", !/^esp/i.test(client.modePaiement || ""));
    // Machine et contour habituels du client, sans écraser un choix déjà fait
    const contour = /^\d+$/.test((client.contour ?? "").trim()) ? String(Number(client.contour)) : "";
    // Mode de paiement habituel du client, proposé pour un versement
    const mode = String(normalizeMode(client.modePaiement ?? ""));
    setForm((f: any) => ({
      ...f,
      typeMachine: f.typeMachine || client.typeMachine || "",
      largeurContourMm: f.largeurContourMm || contour,
      modeVersement: (MODES as readonly string[]).includes(mode) ? mode : f.modeVersement,
    }));
  }

  async function clientCree(message: string, id: number) {
    setNouveauClient(null);
    const liste = await chargerClients();
    choisirClient(liste.find((c) => c.id === id) ?? null);
    toast({ title: "Client créé", description: message, variant: "success" });
  }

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
    const manque = champsManquants(form);
    if (manque.length > 0) {
      setVerifie(true);
      // Une liste vide dans Paramètres empêche de choisir : le dire plutôt que de laisser chercher
      const listes: [CleObligatoire, string[]][] = [
        ["typeCarton", typesCarton],
        ["typeMachine", typesMachine],
        ["largeurContourMm", margesContour],
      ];
      const vides = listes.filter(([cle, v]) => manque.includes(cle) && v.length === 0).map(([cle]) => labelChamp(cle));
      toast({
        title: manque.length > 1 ? `${manque.length} champs obligatoires à remplir` : `${labelChamp(manque[0])} obligatoire`,
        description: [
          manque.map(labelChamp).join(", "),
          vides.length ? `Liste vide dans Paramètres : ${vides.join(", ")}` : "",
        ]
          .filter(Boolean)
          .join(" — "),
        variant: "error",
      });
      const champ = document.getElementById(ID_CHAMP[manque[0]]);
      champ?.scrollIntoView({ behavior: "smooth", block: "center" });
      champ?.focus({ preventScroll: true });
      return;
    }
    setSaving(true);
    // Pas de prix à la réception : le montant vient du devis validé par le gérant. Un versement reçu
    // avec la commande est rattaché à celle-ci (« Acompte encaissé »). « Avec facture » suit le client.
    const res = await fetch("/api/commandes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // largeur_contour_mm est un entier en base (valeur choisie dans la liste des marges)
      body: JSON.stringify({ ...form, largeurContourMm: Number(form.largeurContourMm) }),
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

    if (result.avertissement) {
      toast({ title: `Commande ${result.numero} créée`, description: result.avertissement, variant: "error" });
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
        description: [
          result.numero,
          fichiers.length ? `${fichiers.length} fichier(s) déposé(s)` : "",
          result.verse > 0
            ? `versement de ${formatDA(result.verse)} enregistré${result.numeroRecu ? ` (reçu ${result.numeroRecu})` : ""}`
            : "",
        ]
          .filter(Boolean)
          .join(" — "),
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
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="client">Client</Label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-xs"
                      onClick={() => setNouveauClient("")}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Nouveau client
                    </Button>
                  </div>
                  <div className={cn("rounded-md", invalide("clientId") && "ring-1 ring-destructive")}>
                    <ClientPicker
                      id="client"
                      clients={clients}
                      value={form.clientId}
                      onChange={choisirClient}
                      onCreer={(nom) => setNouveauClient(nom)}
                    />
                  </div>
                  {invalide("clientId") && (
                    <p className="text-xs text-destructive">Obligatoire : le versement est rattaché au client</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="nomFichier">Nom du fichier *</Label>
                  <Input
                    id="nomFichier"
                    value={form.nomFichier}
                    onChange={(e) => update("nomFichier", e.target.value)}
                    placeholder="ex. FORME-123"
                    aria-invalid={invalide("nomFichier") || undefined}
                    className={cn(rouge("nomFichier"))}
                  />
                  <Obligatoire visible={invalide("nomFichier")} />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="date">Date *</Label>
                  <Input
                    id="date"
                    type="date"
                    value={form.dateCommande}
                    onChange={(e) => update("dateCommande", e.target.value)}
                    aria-invalid={invalide("dateCommande") || undefined}
                    className={cn(rouge("dateCommande"))}
                  />
                  <Obligatoire visible={invalide("dateCommande")} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="canal">Canal de réception *</Label>
                  <select
                    id="canal"
                    value={form.canalReception}
                    onChange={(e) => update("canalReception", e.target.value)}
                    aria-invalid={invalide("canalReception") || undefined}
                    className={cn(selectClass, rouge("canalReception"))}
                  >
                    <option value="">— Choisir —</option>
                    {CANAUX.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <Obligatoire visible={invalide("canalReception")} />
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
                <Label htmlFor="typeCarton">Type carton *</Label>
                <ListeSelect
                  id="typeCarton"
                  liste="types-carton"
                  valeurs={typesCarton}
                  value={form.typeCarton}
                  onChange={(v) => update("typeCarton", v)}
                  obligatoire
                  invalide={invalide("typeCarton")}
                />
                <Obligatoire visible={invalide("typeCarton")} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="typeMachine">Type machine *</Label>
                <ListeSelect
                  id="typeMachine"
                  liste="types-machine"
                  valeurs={typesMachine}
                  value={form.typeMachine}
                  onChange={(v) => update("typeMachine", v)}
                  obligatoire
                  invalide={invalide("typeMachine")}
                />
                <Obligatoire visible={invalide("typeMachine")} />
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
              <div className="space-y-2">
                <Label htmlFor="margeContour">Marge contour *</Label>
                <ListeSelect
                  id="margeContour"
                  liste="marges-contour"
                  valeurs={margesContour}
                  value={String(form.largeurContourMm ?? "")}
                  onChange={(v) => update("largeurContourMm", v)}
                  obligatoire
                  invalide={invalide("largeurContourMm")}
                />
                <Obligatoire visible={invalide("largeurContourMm")} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="effetMiroir">Effet miroir *</Label>
                <select
                  id="effetMiroir"
                  value={form.effetMiroir === true ? "oui" : form.effetMiroir === false ? "non" : ""}
                  onChange={(e) => update("effetMiroir", e.target.value === "" ? null : e.target.value === "oui")}
                  aria-invalid={invalide("effetMiroir") || undefined}
                  className={cn(selectClass, rouge("effetMiroir"))}
                >
                  <option value="">— Choisir —</option>
                  <option value="oui">Oui</option>
                  <option value="non">Non</option>
                </select>
                <Obligatoire visible={invalide("effetMiroir")} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Versement</CardTitle>
              <CardDescription>
                Argent reçu avec la commande. Il est rattaché à celle-ci ; le reste à payer se calcule quand le
                devis est validé.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="versement">Le client a-t-il versé ? *</Label>
                <select
                  id="versement"
                  value={form.versement === true ? "oui" : form.versement === false ? "non" : ""}
                  onChange={(e) => update("versement", e.target.value === "" ? null : e.target.value === "oui")}
                  aria-invalid={invalide("versement") || undefined}
                  className={cn(selectClass, rouge("versement"))}
                >
                  <option value="">— Choisir —</option>
                  <option value="oui">Oui</option>
                  <option value="non">Non</option>
                </select>
                <Obligatoire visible={invalide("versement")} />
              </div>
              {form.versement === true && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="verse">Montant versé (DA) *</Label>
                    <Input
                      id="verse"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      placeholder="ex. 15000"
                      value={form.verse}
                      onChange={(e) => update("verse", e.target.value)}
                      aria-invalid={invalide("verse") || undefined}
                      className={cn(rouge("verse"))}
                    />
                    {invalide("verse") && <p className="text-xs text-destructive">Montant supérieur à 0 obligatoire</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="modeVersement">Mode de paiement</Label>
                    <select
                      id="modeVersement"
                      value={form.modeVersement}
                      onChange={(e) => update("modeVersement", e.target.value)}
                      className={selectClass}
                    >
                      {MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  {!form.clientId && (
                    <p className="text-xs text-muted-foreground sm:col-span-3">
                      Choisissez le client en haut du formulaire : le versement lui est rattaché.
                    </p>
                  )}
                </>
              )}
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

      <ClientFormDialog
        open={nouveauClient !== null}
        client={null}
        nomInitial={nouveauClient ?? ""}
        onOpenChange={(o) => !o && setNouveauClient(null)}
        onSaved={clientCree}
      />
    </form>
  );
}
