"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ArrowLeft, ExternalLink, FileText, Loader2, Package } from "lucide-react";
import { DevisPanel, type CommandePourDevis } from "@/components/commandes/devis-panel";
import { CommandeForm, formDepuisCommande } from "@/components/commandes/commande-form";
import { numeroDevisDeCommande } from "@/lib/devis";
import { StatutDevisSelect } from "@/components/devis/statut-devis-select";
import { FichiersDevis } from "@/components/devis/fichiers-devis";
import { SupprimerDevisButton } from "@/components/devis/supprimer-devis-button";
import { auStadeDevis } from "@/lib/workflow";
import { ActionDialog, type ActionProposee } from "@/components/commandes/action-dialog";
import { useToast } from "@/components/ui/toast";

type Commande = CommandePourDevis & { numero_commande: string; date_confirmation: string | null; origine: string };

/**
 * Gestion d'un devis (identifié par sa commande) : changement direct du statut, onglet Devis
 * (édition du brouillon) et onglet Commande (informations du dossier : client, fichier, dimensions…).
 */
export default function DevisGestionPage() {
  // L'adresse porte l'identifiant de la commande (un dossier « À chiffrer » n'a pas encore de devis)
  const { commandeId: param } = useParams<{ commandeId: string }>();
  const commandeId = Number(param);
  const [commande, setCommande] = useState<Commande | null>(null);
  const [courant, setCourant] = useState<{ id: number; statut: string } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  // Incrémenté à chaque chargement de la commande : le formulaire de l'onglet Commande repart des données reçues
  const [chargement, setChargement] = useState(0);
  // Action de procédure ouverte depuis le devis (validation ou ajustement par le gérant)
  const [action, setAction] = useState<ActionProposee | null>(null);
  const { toast } = useToast();
  const router = useRouter();
  // Arrivée depuis « Ma file » (?retour=file) : on y revient après la validation
  const [retourFile, setRetourFile] = useState(false);
  useEffect(() => {
    setRetourFile(new URLSearchParams(window.location.search).get("retour") === "file");
  }, []);

  const charger = useCallback(async () => {
    const [cmdRes, devisRes] = await Promise.all([
      fetch(`/api/commandes/${commandeId}`),
      fetch(`/api/commandes/${commandeId}/devis`),
    ]);
    const cmd = await cmdRes.json().catch(() => ({}));
    if (!cmdRes.ok) {
      setErreur(cmd.error || "Impossible de charger la commande");
      return;
    }
    const devis = await devisRes.json().catch(() => ({}));
    setErreur(null);
    setCommande(cmd);
    setChargement((n) => n + 1);
    setCourant(devisRes.ok && devis.courant ? { id: devis.courant.id, statut: devis.courant.statut } : null);
  }, [commandeId]);

  useEffect(() => {
    charger();
  }, [charger]);

  const apresChangement = () => {
    setRefresh((r) => r + 1);
    charger();
  };

  const ouvrirAction = async (id: string) => {
    const res = await fetch(`/api/commandes/${commandeId}/actions`).catch(() => null);
    const etat = res?.ok ? await res.json().catch(() => null) : null;
    const a = (etat?.actions as ActionProposee[] | undefined)?.find((x) => x.id === id);
    if (a?.autorise) setAction(a);
    else toast({ title: "Action indisponible", description: "Rechargez la page : le devis a peut-être changé.", variant: "error" });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild>
            <Link href={retourFile ? "/app/file" : "/app/devis"} aria-label={retourFile ? "Retour à ma file" : "Retour aux devis"}>
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Devis <span className="font-mono">{commande ? numeroDevisDeCommande(commande.numero_commande) : `#${commandeId}`}</span>
            </h1>
            <p className="text-sm text-muted-foreground">
              Le brouillon se modifie ci-dessous. Accepté par le client, le devis devient une commande.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {commande &&
            auStadeDevis({ statut: commande.statut, dateConfirmation: commande.date_confirmation, origine: commande.origine }) && (
              <SupprimerDevisButton
                commandeId={commandeId}
                numero={numeroDevisDeCommande(commande.numero_commande)}
                onDeleted={() => router.push(retourFile ? "/app/file" : "/app/devis")}
                avecTexte
              />
            )}
          <Button asChild size="sm" variant="outline">
            <Link href={`/app/commandes/${commandeId}`}>
              <ExternalLink className="h-4 w-4" />
              Fiche complète
            </Link>
          </Button>
        </div>
      </div>

      {erreur ? (
        <p className="text-sm text-destructive">{erreur}</p>
      ) : !commande ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Chargement…
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted/50 p-3">
            <span className="mr-1 text-xs font-semibold">Statut :</span>
            {courant ? (
              <StatutDevisSelect devisId={courant.id} statut={courant.statut} onChange={apresChangement} />
            ) : (
              <span className="text-xs text-muted-foreground">Enregistrez d&apos;abord le devis.</span>
            )}
          </div>

          <Tabs defaultValue="devis">
            <TabsList>
              <TabsTrigger value="devis" className="gap-1.5">
                <FileText className="h-4 w-4" />
                Devis
              </TabsTrigger>
              <TabsTrigger value="commande" className="gap-1.5">
                <Package className="h-4 w-4" />
                Commande
              </TabsTrigger>
            </TabsList>
            <TabsContent value="devis" className="mt-4 space-y-4">
              <FichiersDevis commandeId={commandeId} refresh={chargement} />
              <DevisPanel commande={commande} refresh={refresh} onSaved={apresChangement} onAction={ouvrirAction} />
            </TabsContent>
            <TabsContent value="commande" className="mt-4">
              <CommandeForm
                key={chargement}
                commande={{ id: commandeId, numero: commande.numero_commande, initial: formDepuisCommande(commande) }}
                onSaved={apresChangement}
              />
            </TabsContent>
          </Tabs>

          <ActionDialog
            commandeId={commandeId}
            action={action}
            onClose={() => setAction(null)}
            onDone={() => {
              setAction(null);
              apresChangement();
            }}
          />
        </div>
      )}
    </div>
  );
}
