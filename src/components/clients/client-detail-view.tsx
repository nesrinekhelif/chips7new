"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ClipboardList, Download, FileText, FolderArchive, Pencil, Plus, Receipt, Truck, User } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { cn, formatDA, formatDate } from "@/lib/utils";
import { LienImpression, cheminImpression } from "@/components/impression/lien-impression";
import { MODE_RECEPTION_LABELS } from "@/components/impression/documents";
import { ETATS_BON, ETAT_BON_BADGE, type BonLivraisonDTO } from "@/lib/bons-livraison";
import type { SoldeClient, VersementRow } from "@/types";
import type { TraceCommande } from "@/lib/traces";
import { ClientFormDialog } from "./client-form-dialog";
import { JaugeCredit } from "./jauge-credit";
import type { PositionCredit } from "@/lib/credit";
import { SoldeClientCartes, TableVersements } from "./versements-dialog";
import type { ClientRow } from "./clients-view";
import { BoutonFacturerSelection, peutFacturer, type CommandeFacturable } from "@/components/commandes/facturation-groupee";

type CommandeClient = {
  id: number;
  numeroCommande: string;
  nomFichier: string;
  dateCommande: string;
  statut: string;
  prix: number;
  reste: number;
  factureActive: boolean;
};

type CommandeOuverte = {
  id: number;
  numeroCommande: string;
  nomFichier: string;
  dateCommande: string;
  prix: number;
  verse: number;
  reste: number;
};

const ONGLETS = ["informations", "commandes", "fichiers", "finances", "bl", "factures"] as const;
type Onglet = (typeof ONGLETS)[number];

// Libellés courts des types de fichier archivés (idem base de tracés)
const TYPE_COURT: Record<string, string> = {
  TRACE_CLIENT: "Tracé client",
  TRACE_CONVERTI: "Tracé converti",
  FICHIER_MACHINE: "Fichier machine",
};

export function ClientDetailView({
  client,
  dateCreation,
  commandes,
  solde,
  versements,
  commandesOuvertes,
  bons,
  traces,
  credit,
  onglet,
}: {
  client: ClientRow;
  dateCreation: string;
  commandes: CommandeClient[];
  solde: SoldeClient;
  versements: VersementRow[];
  commandesOuvertes: CommandeOuverte[];
  bons: BonLivraisonDTO[];
  traces: TraceCommande[];
  credit: PositionCredit;
  onglet?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  const [, startTransition] = useTransition();
  const [actif, setActif] = useState<Onglet>(
    ONGLETS.includes(onglet as Onglet) ? (onglet as Onglet) : "informations"
  );
  const [edition, setEdition] = useState(false);
  // Commandes cochées pour une facture groupée
  const [selection, setSelection] = useState<number[]>([]);
  const facturable = (c: CommandeClient): CommandeFacturable => ({ ...c, clientId: client.id });
  const selectionnees = commandes.filter((c) => selection.includes(c.id)).map(facturable);

  // L'onglet suit l'URL (?onglet=…) : un rafraîchissement ou un lien partagé rouvre le même onglet
  const changerOnglet = (v: string) => {
    setActif(v as Onglet);
    router.replace(v === "informations" ? pathname : `${pathname}?onglet=${v}`, { scroll: false });
  };

  const blActifs = bons.filter((b) => b.etat !== ETATS_BON.ANNULE).length;
  const nbFichiers = traces.reduce((n, t) => n + t.fichiers.length, 0);

  async function telecharger(commandeId: number, fichierId: number) {
    const res = await fetch(`/api/commandes/${commandeId}/fichiers/${fichierId}`);
    const d = await res.json().catch(() => ({}));
    if (d.url) window.open(d.url, "_blank");
    else toast({ title: "Téléchargement impossible", description: d.error, variant: "error" });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/app/clients" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3 w-3" /> Clients
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">{client.nom}</h1>
          <p className="text-sm text-muted-foreground">
            {[client.personnel, client.telephone, client.localisation].filter(Boolean).join(" · ") || "—"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setEdition(true)}>
            <Pencil /> Modifier
          </Button>
          <Button asChild>
            <Link href="/app/commandes/nouvelle">
              <Plus /> Nouvelle commande
            </Link>
          </Button>
        </div>
      </div>

      <Tabs value={actif} onValueChange={changerOnglet}>
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="informations" className="gap-1.5">
            <User className="h-4 w-4" /> Informations
          </TabsTrigger>
          <TabsTrigger value="commandes" className="gap-1.5">
            <ClipboardList className="h-4 w-4" /> Commandes
            {client.nbCommandes > 0 && (
              <Badge variant="neutral" className="px-1.5 py-0 text-[10px]">{client.nbCommandes}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="fichiers" className="gap-1.5">
            <FolderArchive className="h-4 w-4" /> Fichiers
            {nbFichiers > 0 && <Badge variant="neutral" className="px-1.5 py-0 text-[10px]">{nbFichiers}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="finances" className="gap-1.5">
            <Receipt className="h-4 w-4" /> Finances
            {solde.balance > 0.004 && <span className="h-2 w-2 rounded-full bg-destructive" aria-label="Solde dû" />}
          </TabsTrigger>
          <TabsTrigger value="bl" className="gap-1.5">
            <Truck className="h-4 w-4" /> Bons de livraison
            {blActifs > 0 && <Badge variant="neutral" className="px-1.5 py-0 text-[10px]">{blActifs}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="factures" className="gap-1.5">
            <FileText className="h-4 w-4" /> Factures
          </TabsTrigger>
        </TabsList>

        {/* ── Informations ── */}
        <TabsContent value="informations" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Coordonnées</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <Info label="Nom">{client.nom}</Info>
                <Info label="Personnel / contact">{client.personnel || "—"}</Info>
                <Info label="Téléphone">{client.telephone || "—"}</Info>
                <Info label="Email">{client.email || "—"}</Info>
                <Info label="Localisation">{client.localisation || "—"}</Info>
                <Info label="Adresse">{client.adresse || "—"}</Info>
                <Info label="Type de machine">{client.typeMachine || "—"}</Info>
                <Info label="Contour">{client.contour || "—"}</Info>
                <Info label="Mode de paiement">{client.modePaiement}</Info>
                <Info label="Coefficient de marge">{client.coefficientMarge}</Info>
                <Info label="Client depuis">{formatDate(dateCreation)}</Info>
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Crédit client</CardTitle>
              <CardDescription>
                Plafond de créance et délai de paiement : au-delà, la confirmation d&apos;un devis est bloquée.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <JaugeCredit position={credit} />
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Commandes ── */}
        <TabsContent value="commandes">
          <Card>
            <CardHeader className="flex-row flex-wrap items-start justify-between gap-2 space-y-0">
              <div className="space-y-1.5">
                <CardTitle className="text-base">Commandes</CardTitle>
                <CardDescription>
                  {client.nbCommandes} commande(s)
                  {client.nbCommandes > commandes.length ? ` — les ${commandes.length} plus récentes` : ""}
                  {" — cochez des commandes soldées pour les regrouper sur une seule facture"}
                </CardDescription>
              </div>
              <BoutonFacturerSelection
                selection={selectionnees}
                onDone={() => {
                  setSelection([]);
                  router.refresh();
                }}
              />
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8" />
                    <TableHead>N°</TableHead>
                    <TableHead>Fichier</TableHead>
                    <TableHead className="hidden sm:table-cell">Date</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead className="text-right">Prix</TableHead>
                    <TableHead className="text-right">Reste</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {commandes.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="py-6 text-center text-muted-foreground">Aucune commande.</TableCell>
                    </TableRow>
                  ) : (
                    commandes.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell>
                          {peutFacturer(c) && (
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded border-input"
                              checked={selection.includes(c.id)}
                              onChange={() =>
                                setSelection((s) => (s.includes(c.id) ? s.filter((x) => x !== c.id) : [...s, c.id]))
                              }
                              aria-label={`Facturer ${c.numeroCommande}`}
                              title="Soldée, sans facture : cochez pour la regrouper sur une facture"
                            />
                          )}
                        </TableCell>
                        <TableCell>
                          <Link href={`/app/commandes/${c.id}`} className="font-mono text-xs text-primary hover:underline">
                            {c.numeroCommande}
                          </Link>
                        </TableCell>
                        <TableCell className="max-w-[16rem] truncate text-xs">{c.nomFichier}</TableCell>
                        <TableCell className="hidden whitespace-nowrap text-xs sm:table-cell">{formatDate(c.dateCommande)}</TableCell>
                        <TableCell>
                          <Badge variant="neutral" className="text-[10px]">{c.statut}</Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right font-mono text-xs">{formatDA(c.prix, 0)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right font-mono text-xs">
                          <span className={c.reste > 0 ? "font-semibold text-destructive" : "text-muted-foreground"}>
                            {formatDA(c.reste, 0)}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Fichiers : tracés archivés du client, par commande ── */}
        <TabsContent value="fichiers">
          <Card>
            <CardHeader className="flex-row flex-wrap items-start justify-between gap-2 space-y-0">
              <div className="space-y-1.5">
                <CardTitle className="text-base">Fichiers et tracés</CardTitle>
                <CardDescription>
                  {nbFichiers} fichier(s) sur {traces.length} commande(s), du plus récent au plus ancien.
                </CardDescription>
              </div>
              <Link href="/app/traces" className="text-xs text-primary hover:underline">
                Ouvrir la base de tracés
              </Link>
            </CardHeader>
            <CardContent className="divide-y p-0">
              {traces.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Aucun tracé archivé pour ce client.</p>
              ) : (
                traces.map((t) => (
                  <div key={t.commandeId} className="space-y-1.5 px-4 py-3 md:px-6">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/app/commandes/${t.commandeId}`} className="font-mono text-sm font-semibold text-primary hover:underline">
                        {t.numeroCommande}
                      </Link>
                      <span className="text-xs text-muted-foreground">{formatDate(t.dateCommande)}</span>
                      <Badge variant="neutral" className="text-[10px]">{t.statut}</Badge>
                    </div>
                    <p className="break-words text-sm font-medium">{t.designation}</p>
                    <ul className="flex flex-wrap gap-1.5 pt-1">
                      {t.fichiers.map((f) => (
                        <li key={f.id}>
                          <button
                            type="button"
                            onClick={() => telecharger(t.commandeId, f.id)}
                            className="inline-flex max-w-[260px] items-center gap-1.5 rounded-md border px-2 py-1 text-xs hover:bg-muted"
                            title={`Télécharger ${f.nom} — déposé le ${formatDate(f.deposeLe)}`}
                          >
                            <Download className="h-3 w-3 shrink-0" />
                            <span className="truncate">{f.nom}</span>
                            <span className="shrink-0 text-muted-foreground">{TYPE_COURT[f.type] ?? f.type}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Finances ── */}
        <TabsContent value="finances" className="space-y-6">
          <SoldeClientCartes solde={solde} />

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Commandes à régler</CardTitle>
              <CardDescription>Commandes dues avec un reste à payer, de la plus ancienne à la plus récente.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>N°</TableHead>
                    <TableHead>Fichier</TableHead>
                    <TableHead className="hidden sm:table-cell">Date</TableHead>
                    <TableHead className="text-right">Prix</TableHead>
                    <TableHead className="text-right">Versé</TableHead>
                    <TableHead className="text-right">Reste</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {commandesOuvertes.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-6 text-center text-muted-foreground">Rien à régler.</TableCell>
                    </TableRow>
                  ) : (
                    commandesOuvertes.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell>
                          <Link href={`/app/commandes/${c.id}`} className="font-mono text-xs text-primary hover:underline">
                            {c.numeroCommande}
                          </Link>
                        </TableCell>
                        <TableCell className="max-w-[16rem] truncate text-xs">{c.nomFichier}</TableCell>
                        <TableCell className="hidden whitespace-nowrap text-xs sm:table-cell">{formatDate(c.dateCommande)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right font-mono text-xs">{formatDA(c.prix)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right font-mono text-xs text-green-600">{formatDA(c.verse)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right font-mono text-xs font-semibold text-destructive">
                          {formatDA(c.reste)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row flex-wrap items-start justify-between gap-2 space-y-0">
              <div className="space-y-1.5">
                <CardTitle className="text-base">Versements</CardTitle>
                <CardDescription>Encaissements, avoirs et remboursements, du plus récent au plus ancien.</CardDescription>
              </div>
              <Link href={`/app/finances/versements?clientId=${client.id}`} className="text-xs text-primary hover:underline">
                Ouvrir dans Finances
              </Link>
            </CardHeader>
            <CardContent className="p-0">
              <TableVersements versements={versements} />
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Bons de livraison ── */}
        <TabsContent value="bl">
          <Card>
            <CardHeader className="flex-row flex-wrap items-start justify-between gap-2 space-y-0">
              <div className="space-y-1.5">
                <CardTitle className="text-base">Bons de livraison</CardTitle>
                <CardDescription>{bons.length} bon(s), du plus récent au plus ancien.</CardDescription>
              </div>
              <Link href="/app/livraisons" className="text-xs text-primary hover:underline">
                Gérer dans Livraisons
              </Link>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>N° BL</TableHead>
                    <TableHead>Commandes</TableHead>
                    <TableHead className="hidden md:table-cell">Mode</TableHead>
                    <TableHead>État</TableHead>
                    <TableHead className="hidden md:table-cell">Émis le</TableHead>
                    <TableHead className="hidden lg:table-cell">Suivi</TableHead>
                    <TableHead className="w-px" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bons.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="py-6 text-center text-muted-foreground">Aucun bon de livraison.</TableCell>
                    </TableRow>
                  ) : (
                    bons.map((b) => (
                      <TableRow key={b.id} className={cn(b.etat === ETATS_BON.ANNULE && "opacity-60")}>
                        <TableCell className="whitespace-nowrap font-mono text-xs font-medium">{b.numero}</TableCell>
                        <TableCell className="font-mono text-xs">
                          <div className="flex flex-wrap gap-x-2">
                            {b.lignes.map((l) => (
                              <Link key={l.documentId} href={`/app/commandes/${l.commandeId}`} className="text-primary hover:underline">
                                {l.numeroCommande}
                              </Link>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell className="hidden text-xs md:table-cell">
                          {MODE_RECEPTION_LABELS[b.modeReception] ?? b.modeReception}
                        </TableCell>
                        <TableCell>
                          <Badge className={ETAT_BON_BADGE[b.etat]}>{b.etat}</Badge>
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground md:table-cell">
                          {formatDate(b.emisLe)}
                        </TableCell>
                        <TableCell className="hidden text-xs text-muted-foreground lg:table-cell">
                          {b.annuleLe
                            ? `Annulé : ${b.motifAnnulation ?? ""}`
                            : b.livreLe
                              ? `Livré le ${formatDate(b.livreLe)}${b.recuParNom ? ` — ${b.recuParNom}` : ""}`
                              : b.livreurNom
                                ? `Livreur : ${b.livreurNom}`
                                : "—"}
                        </TableCell>
                        <TableCell>
                          <LienImpression href={cheminImpression.bonLivraison(b.id)} titre={`Imprimer ${b.numero}`} />
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Factures (à venir) ── */}
        <TabsContent value="factures">
          <Card>
            <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
              <FileText className="h-8 w-8 text-muted-foreground" />
              <p className="font-medium">Factures</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                La liste des factures du client sera disponible ici prochainement.
              </p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <ClientFormDialog
        open={edition}
        client={client}
        onOpenChange={setEdition}
        onSaved={(message) => {
          setEdition(false);
          toast({ title: "Client mis à jour", description: message, variant: "success" });
          startTransition(() => router.refresh());
        }}
      />
    </div>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-line">{children}</dd>
    </div>
  );
}
