"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ArrowLeft,
  ChevronDown,
  Download,
  Eye,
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
import { numeroDevis } from "@/lib/devis";
import { champsManquants, labelChamp, type CleObligatoire } from "@/lib/commande-obligatoires";
import { useToast } from "@/components/ui/toast";
import { libelleTypeFichier } from "@/lib/fichiers";
import { ApercuFichierDialog, apercuPossible, type FichierApercu } from "@/components/commandes/apercu-fichier-dialog";
import { ClientPicker, type ClientOption } from "@/components/clients/client-picker";
import { ClientFormDialog } from "@/components/clients/client-form-dialog";
import { JaugeCredit } from "@/components/clients/jauge-credit";
import { jaugeCredit, type PositionCredit } from "@/lib/credit";
import { ListeSelect, useListe } from "@/components/parametres/liste-select";

// Formulaire commun à « Nouvelle commande » et « Modifier la commande » : mêmes champs, mêmes contrôles.
// Seul le versement diffère : saisi à la création, en lecture seule ensuite (il découle des versements).

const CANAUX = ["WhatsApp", "Email", "Téléphone", "Sur place"];

type UploadState = "attente" | "envoi" | "ok" | "erreur";

interface FichierLocal {
  key: string;
  file: File;
  etat: UploadState;
  erreur?: string;
}

const selectClass = "flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm";

/** Champ du formulaire à mettre au premier plan pour chaque donnée obligatoire. */
const ID_CHAMP: Record<CleObligatoire, string> = {
  clientId: "client",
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

export const FORM_VIDE = {
  clientId: null as number | null,
  nomFichier: "",
  dateCommande: new Date().toISOString().split("T")[0],
  canalReception: "",
  typeEntree: "TRACE_FOURNI",
  quantite: 1,
  avecFacture: false,
  typeCarton: "",
  typeMachine: "",
  delaiEnlevementJ: 0,
  longueurMm: "" as number | string,
  largeurMm: "" as number | string,
  surfaceM2: "" as number | string,
  effetMiroir: null as boolean | null, // true / false : choix Oui / Non obligatoire
  largeurContourMm: "" as number | string,
  versement: null as boolean | null, // true / false : choix Oui / Non obligatoire
  verse: "" as number | string,
  modeVersement: "Espèces",
  fichierRecu: false,
  observation: "",
};

export type CommandeFormValues = typeof FORM_VIDE;

/** Surface en m² (4 décimales) depuis longueur × largeur en mm ; "" si une dimension manque. */
function surfaceDepuis(longueurMm: unknown, largeurMm: unknown): number | "" {
  const l = Number(longueurMm);
  const L = Number(largeurMm);
  return l > 0 && L > 0 ? Math.round((l * L) / 100) / 10000 : "";
}

/** Valeurs du formulaire depuis GET /api/commandes/[id] (colonnes snake_case). */
export function formDepuisCommande(c: Record<string, any>): CommandeFormValues {
  return {
    ...FORM_VIDE,
    clientId: c.client_id ?? null,
    nomFichier: c.nom_fichier ?? "",
    dateCommande: c.date_commande?.split("T")[0] || "",
    canalReception: c.canal_reception ?? "",
    typeEntree: c.type_entree || "TRACE_FOURNI",
    quantite: c.quantite ?? 1,
    avecFacture: !!c.avec_facture,
    typeCarton: c.type_carton ?? "",
    typeMachine: c.type_machine ?? "",
    delaiEnlevementJ: c.delai_enlevement_j ?? 0,
    longueurMm: c.longueur_mm ?? "",
    largeurMm: c.largeur_mm ?? "",
    surfaceM2: c.surface_m2 ?? surfaceDepuis(c.longueur_mm, c.largeur_mm),
    effetMiroir: typeof c.effet_miroir === "boolean" ? c.effet_miroir : null,
    largeurContourMm: c.largeur_contour_mm != null ? String(c.largeur_contour_mm) : "",
    // Le versement n'est plus saisi ici : il découle des versements enregistrés
    versement: false,
    verse: c.verse ?? "",
    fichierRecu: !!c.fichier_recu,
    observation: c.observation ?? "",
  };
}

export function CommandeForm({
  commande,
  onSaved,
}: {
  /** Absent : création. Présent : modification de cette commande. */
  commande?: { id: number; numero: string; initial: CommandeFormValues };
  /** Formulaire intégré (onglet de la fenêtre devis) : pas d'en-tête de page, on reste sur place après l'enregistrement. */
  onSaved?: () => void;
}) {
  const edition = !!commande;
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
  const [champAFocus, setChampAFocus] = useState<CleObligatoire | null>(null);
  const [form, setForm] = useState<any>(
    () => commande?.initial ?? { ...FORM_VIDE, dateCommande: new Date().toISOString().split("T")[0] }
  );

  const manquants = verifie ? champsManquants(form) : [];
  const invalide = (cle: CleObligatoire) => manquants.includes(cle);
  const rouge = (cle: CleObligatoire) => invalide(cle) && "border-destructive ring-1 ring-destructive";

  useEffect(() => {
    if (!champAFocus) return;
    const id = ID_CHAMP[champAFocus];
    const timer = window.setTimeout(() => {
      const champ = document.getElementById(id);
      champ?.scrollIntoView({ behavior: "smooth", block: "center" });
      champ?.focus({ preventScroll: true });
      setChampAFocus(null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [champAFocus]);

  // Création : un dossier naît comme devis, il ne devient commande qu'à l'acceptation du client
  const retour = edition ? `/app/commandes/${commande.id}` : "/app/devis";

  async function chargerClients(): Promise<ClientOption[]> {
    const d = await fetch("/api/clients")
      .then((r) => r.json())
      .catch(() => []);
    const liste = Array.isArray(d) ? d : [];
    setClients(liste);
    return liste;
  }

  useEffect(() => {
    chargerClients();
  }, []);

  // Crédit du client choisi : l'alerte prévient avant la saisie que sa confirmation sera bloquée
  const [credit, setCredit] = useState<PositionCredit | null>(null);
  useEffect(() => {
    setCredit(null);
    if (!form.clientId) return;
    let annule = false;
    fetch(`/api/clients/${form.clientId}/credit`)
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => !annule && setCredit(p))
      .catch(() => {});
    return () => {
      annule = true;
    };
  }, [form.clientId]);

  // Modification : fichiers déjà déposés sur la commande (tracé, fichiers client), à télécharger
  const [apercu, setApercu] = useState<FichierApercu | null>(null);
  const [deposes, setDeposes] = useState<{ id: number; nom_original: string; taille: number; type: string | null }[]>(
    []
  );
  useEffect(() => {
    if (!commande) return;
    fetch(`/api/commandes/${commande.id}/fichiers`)
      .then((r) => r.json())
      .then((d) => setDeposes(Array.isArray(d) ? d : []))
      .catch(() => setDeposes([]));
  }, [commande?.id]);
  // Fichiers fournis par le client / produits par la société (tracé converti, fichier machine) ;
  // les preuves et bons signés se gèrent sur la fiche commande
  const deposesClient = deposes.filter((f) => ["TRACE_CLIENT", "MODELE", "AUTRE", null].includes(f.type));
  const deposesSociete = deposes.filter((f) => ["TRACE_CONVERTI", "FICHIER_MACHINE"].includes(f.type ?? ""));

  function listeDeposes(liste: typeof deposes) {
    if (liste.length === 0) return null;
    return (
      <ul className="space-y-2">
        {liste.map((f) => (
          <li key={f.id} className="flex items-center gap-3 rounded-md border p-2">
            <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium" title={f.nom_original}>
                {f.nom_original}
              </p>
              <p className="text-xs text-muted-foreground">
                {libelleTypeFichier(f.type || "AUTRE")} · {formatBytes(f.taille)}
              </p>
            </div>
            {apercuPossible(f.nom_original) && commande && (
              <Button
                type="button"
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
            <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => telecharger(f.id)}>
              <Download className="h-3.5 w-3.5" />
              Télécharger
            </Button>
          </li>
        ))}
      </ul>
    );
  }

  async function telecharger(fichierId: number) {
    if (!commande) return;
    const res = await fetch(`/api/commandes/${commande.id}/fichiers/${fichierId}`);
    const data = await res.json().catch(() => ({}));
    if (data.url) window.open(data.url, "_blank");
    else toast({ title: "Téléchargement impossible", description: data.error, variant: "error" });
  }

  const update = (key: string, value: any) => setForm((f: any) => ({ ...f, [key]: value }));

  // Longueur ou largeur modifiée : la surface est recalculée (elle reste modifiable à la main ensuite)
  const changerDimension = (key: "longueurMm" | "largeurMm", value: string) =>
    setForm((f: any) => {
      const suivant = { ...f, [key]: value };
      return { ...suivant, surfaceM2: surfaceDepuis(suivant.longueurMm, suivant.largeurMm) };
    });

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
    // Nom de la commande = nom du premier fichier client s'il n'est pas encore renseigné
    setForm((f: any) => ({
      ...f,
      nomFichier: f.nomFichier || sansExtension(nouveaux[0].file.name),
      fichierRecu: true,
    }));
  }

  function retirerFichier(key: string) {
    const retire = fichiers.find((f) => f.key === key);
    const reste = fichiers.filter((f) => f.key !== key);
    setFichiers(reste);
    if (!edition) {
      // Le nom saisi à la main est gardé ; seul celui repris du fichier retiré suit la liste
      setForm((f: any) => ({
        ...f,
        fichierRecu: reste.length > 0,
        nomFichier:
          retire && f.nomFichier === sansExtension(retire.file.name)
            ? reste.length > 0
              ? sansExtension(reste[0].file.name)
              : ""
            : f.nomFichier,
      }));
    }
  }

  function setEtat(key: string, etat: UploadState, erreur?: string) {
    setFichiers((prev) => prev.map((f) => (f.key === key ? { ...f, etat, erreur } : f)));
  }

  /** Dépose les fichiers client un par un sur la commande ; renvoie le nombre d'échecs. */
  async function deposerFichiers(id: number) {
    let echecs = 0;
    for (const f of fichiers) {
      if (f.etat === "ok") continue;
      setEtat(f.key, "envoi");
      const fd = new FormData();
      fd.append("file", f.file);
      try {
        const up = await fetch(`/api/commandes/${id}/fichiers`, {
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
    return echecs;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const manque = champsManquants(form);
    if (manque.length > 0) {
      // La barre d'action liste les champs manquants ; le premier prend le focus
      setVerifie(true);
      setChampAFocus(manque[0]);
      return;
    }
    setSaving(true);

    if (edition) {
      // Le versé découle des versements et le prix du devis : ni l'un ni l'autre ne sont envoyés
      const { versement, verse, modeVersement, ...champs } = form;
      const res = await fetch(`/api/commandes/${commande.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...champs, largeurContourMm: Number(form.largeurContourMm) }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: "Erreur", description: result.error, variant: "error" });
        setSaving(false);
        return;
      }
      const echecs = await deposerFichiers(commande.id);
      if (echecs > 0) {
        toast({
          title: "Commande mise à jour",
          description: `${echecs} fichier(s) n'ont pas pu être déposés. Réessayez.`,
          variant: "error",
        });
        setSaving(false);
        return;
      }
      toast({
        title: "Commande mise à jour",
        description: fichiers.length ? `${fichiers.length} fichier(s) déposé(s)` : undefined,
        variant: "success",
      });
      setFichiers([]);
      setSaving(false);
      if (onSaved) onSaved();
      else router.push(`/app/commandes/${commande.id}`);
      return;
    }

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

    const echecs = await deposerFichiers(result.id);

    // Le devis porte le numéro de la commande, préfixé D (C12/2026 → D12/2026)
    const numDevis = numeroDevis(result.numero);
    if (result.avertissement) {
      toast({ title: `Devis ${numDevis} créé`, description: result.avertissement, variant: "error" });
    }
    if (echecs > 0) {
      toast({
        title: `Devis ${numDevis} créé`,
        description: `${echecs} fichier(s) n'ont pas pu être déposés. Réessayez depuis la fiche du dossier.`,
        variant: "error",
      });
    } else {
      toast({
        title: "Devis créé",
        description: [
          `${numDevis} (commande ${result.numero} si le client l'accepte)`,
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
    // Ouvre le devis du dossier créé pour saisir ses lignes
    router.push(`/app/devis/${result.id}`);
  }

  // En modification, le versement n'est plus saisi ici : il n'est pas exigé
  const restants = champsManquants(form).filter((c) => !edition || (c !== "versement" && c !== "verse"));
  const libelleAction = edition
    ? saving
      ? "Enregistrement…"
      : "Mettre à jour"
    : saving
      ? "Création…"
      : "Créer le devis";

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {!onSaved && (
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild>
            <Link href={retour} aria-label={edition ? "Retour à la commande" : "Retour aux devis"}>
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              {edition ? (
                <>
                  Modifier la commande <span className="font-mono">{commande.numero}</span>
                </>
              ) : (
                "Nouveau devis"
              )}
            </h1>
            <p className="text-sm text-muted-foreground">
              {edition
                ? "Le statut avance par les actions de la procédure ; le montant vient du devis."
                : "Numéro attribué à l'enregistrement ; les lignes du devis se saisissent juste après."}
            </p>
          </div>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Demande</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="client">Client *</Label>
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
                <p className="text-xs text-destructive">Obligatoire : toute commande est rattachée à un client</p>
              )}
              {credit && ["alerte", "depasse"].includes(jaugeCredit(credit).niveau) && (
                <div className="rounded-md border p-3">
                  <JaugeCredit position={credit} />
                </div>
              )}
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="nomFichier">Nom du fichier</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs"
                  onClick={() => inputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Déposer un fichier
                </Button>
              </div>
              <Input
                id="nomFichier"
                value={form.nomFichier}
                onChange={(e) => update("nomFichier", e.target.value)}
                placeholder="ex. BOITE-PIZZA-33"
              />
              <p className="text-xs text-muted-foreground">
                Facultatif pour un devis : repris du premier fichier déposé s&apos;il est vide.
              </p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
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
                {/* Valeur historique hors liste : conservée */}
                {form.canalReception && !CANAUX.includes(form.canalReception) && (
                  <option value={form.canalReception}>{form.canalReception}</option>
                )}
                {CANAUX.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <Obligatoire visible={invalide("canalReception")} />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Caractéristiques techniques</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Versement</CardTitle>
          <CardDescription>
            {edition
              ? "Le versé découle des versements enregistrés (fiche client ou paiement de la commande)."
              : "Argent reçu avec la demande, rattaché au dossier ; le reste à payer se calcule quand le devis est validé."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          {edition ? (
            <div className="space-y-2">
              <Label htmlFor="verse">Versé (DA)</Label>
              <Input id="verse" value={formatDA(Number(form.verse || 0))} disabled />
            </div>
          ) : (
            <>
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
            </>
          )}
          <div className="sm:col-span-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.avecFacture}
                onChange={(e) => update("avecFacture", e.target.checked)}
                className="h-4 w-4 rounded border-input"
              />
              Avec facture (TVA) — décocher pour un paiement en espèces sans facture
            </label>
          </div>
        </CardContent>
      </Card>

      {/* Facultatif : replié pour ne montrer d'emblée que les champs obligatoires */}
      <details open={edition} className="group rounded-lg border bg-card text-card-foreground shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-lg px-6 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span>
            <span className="block text-lg font-semibold">Plus de détails</span>
            <span className="block text-sm text-muted-foreground">
              Quantité, délai, type d&apos;entrée ({form.typeEntree === CAS_B ? "Cas B" : "Cas A"}), observation,
              dimensions
            </span>
          </span>
          <ChevronDown
            className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
            aria-hidden
          />
        </summary>
        <div className="grid gap-4 px-6 pb-6">
          <div className="grid gap-4 sm:grid-cols-2">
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
          <div className="space-y-2">
            <Label htmlFor="typeEntree">Type d&apos;entrée reçu</Label>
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
            <Label htmlFor="observation">Observation</Label>
            <textarea
              id="observation"
              value={form.observation}
              onChange={(e) => update("observation", e.target.value)}
              className="flex min-h-[60px] w-full rounded-md border border-input bg-white px-3 py-2 text-sm"
              rows={2}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="longueur">Longueur (mm)</Label>
              <Input
                id="longueur"
                type="number"
                min={0}
                value={form.longueurMm}
                onChange={(e) => changerDimension("longueurMm", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="largeur">Largeur (mm)</Label>
              <Input
                id="largeur"
                type="number"
                min={0}
                value={form.largeurMm}
                onChange={(e) => changerDimension("largeurMm", e.target.value)}
              />
            </div>
            {/* Surface : reprise comme quantité des articles « surface » du devis */}
            <div className="space-y-2">
              <Label htmlFor="surfaceM2">Surface (m²)</Label>
              <Input
                id="surfaceM2"
                type="number"
                min={0}
                step="0.0001"
                value={form.surfaceM2}
                onChange={(e) => update("surfaceM2", e.target.value)}
                aria-describedby="surfaceAide"
              />
              <p id="surfaceAide" className="text-xs text-muted-foreground">
                Calculée depuis longueur × largeur, modifiable. Quantité des articles « surface » du devis.
              </p>
            </div>
          </div>
        </div>
      </details>

      <Card>
        <CardHeader>
          <CardTitle>Fichiers</CardTitle>
          <CardDescription>
            {edition
              ? "Fichiers client ajoutés à l'enregistrement. Les fichiers déjà déposés se gèrent sur la fiche commande."
              : "Facultatif : déposés sur le dossier juste après sa création, ou plus tard depuis sa fiche."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {listeDeposes(deposesClient)}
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
              dragging ? "border-primary bg-primary/5" : "border-input hover:border-primary/60 hover:bg-muted/40"
            }`}
          >
            <Upload className="h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-medium">Glissez les fichiers du client ici</p>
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
                    <p className={`text-xs ${f.etat === "erreur" ? "text-destructive" : "text-muted-foreground"}`}>
                      {f.etat === "erreur" ? f.erreur || "Échec du dépôt" : formatBytes(f.file.size)}
                    </p>
                  </div>
                  {apercuPossible(f.file.name) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8"
                      title="Ouvrir le visualiseur"
                      onClick={() => setApercu({ local: f.file })}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Aperçu
                    </Button>
                  )}
                  {f.etat === "envoi" && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                  {f.etat === "ok" && <CheckCircle2 className="h-4 w-4 text-green-600" />}
                  {f.etat === "erreur" && <AlertCircle className="h-4 w-4 text-destructive" />}
                  {f.etat !== "envoi" && f.etat !== "ok" && !saving && (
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

          {/* Fichiers de la société : tracé converti, fichier machine */}
          {edition && (
            <div className="space-y-2 border-t pt-4">
              <h3 className="text-sm font-medium">Fichiers de la société</h3>
              {listeDeposes(deposesSociete) ?? (
                <p className="text-sm text-muted-foreground">Aucun tracé déposé pour cette commande.</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Barre d'action : ce qui reste à remplir, toujours visible */}
      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 border-t bg-background/95 px-1 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div role="status" aria-live="polite" className="min-w-0 flex-1 text-sm">
          {restants.length === 0 ? (
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600" />
              Champs obligatoires remplis.
            </span>
          ) : (
            <span
              className={cn(
                "inline-flex flex-wrap items-center gap-x-1.5 gap-y-1",
                verifie ? "text-destructive" : "text-muted-foreground"
              )}
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="font-medium">
                {restants.length > 1 ? `${restants.length} champs à remplir :` : "1 champ à remplir :"}
              </span>
              {restants.map((cle, i) => (
                <span key={cle}>
                  <button
                    type="button"
                    onClick={() => setChampAFocus(cle)}
                    className="underline decoration-dotted underline-offset-2 hover:text-foreground"
                  >
                    {labelChamp(cle)}
                  </button>
                  {i < restants.length - 1 ? "," : ""}
                </span>
              ))}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          {!onSaved && (
            <Button variant="outline" asChild>
              <Link href={retour}>Annuler</Link>
            </Button>
          )}
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {libelleAction}
          </Button>
        </div>
      </div>
      <ClientFormDialog
        open={nouveauClient !== null}
        client={null}
        nomInitial={nouveauClient ?? ""}
        onOpenChange={(o) => !o && setNouveauClient(null)}
        onSaved={clientCree}
      />

      {/* Visualiseur (PDF, AI, EPS, DXF, DWG) : fichiers à déposer ou déjà déposés */}
      <ApercuFichierDialog fichier={apercu} onClose={() => setApercu(null)} onDownload={telecharger} />
    </form>
  );
}
