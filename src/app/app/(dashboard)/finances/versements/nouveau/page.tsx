"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertTriangle, ArrowLeft, Loader2, Save } from "lucide-react";
import { ClientCombobox, type ClientOption } from "@/components/finances/client-combobox";
import { useToast } from "@/components/ui/toast";
import { cn, formatDA, formatDate } from "@/lib/utils";
import { MODES } from "@/lib/modes";
import { TYPE_VERSEMENT_LABELS } from "@/components/commandes/finance-panel";
import type { SoldeClient } from "@/types";

// Saisie d'un versement / avoir / remboursement — POST /api/clients/[id]/versements.
// Affectation : automatique (commandes dues les plus anciennes d'abord, lib/finances `affecterFIFO`)
// ou manuelle, commande par commande. Un remboursement n'est affecté à aucune commande.
// Acompte : un versement peut être affecté à une commande pas encore confirmée (non due) ; il y reste
// attaché (lib/finances `libererTropPercu`) et le client apparaît créditeur jusqu'à la confirmation.

const selectClass = "flex h-11 w-full rounded-md border border-input bg-white px-3 text-sm";
const EPS = 0.004;

interface CommandeOuverte {
  id: number;
  numeroCommande: string;
  nomFichier: string;
  dateCommande: string;
  prix: number;
  verse: number;
  reste: number;
}

/** Commande pas encore confirmée (Reçue, Devis envoyé) : affectation possible comme acompte. */
interface CommandeAcompte {
  id: number;
  numeroCommande: string;
  nomFichier: string;
  dateCommande: string;
  statut: string;
  prix: number;
  verse: number;
}

const lireMontant = (v: string | undefined) => parseFloat((v ?? "").replace(",", ".")) || 0;

const aujourdhui = () => new Date().toISOString().split("T")[0];

export default function NouveauVersementPage() {
  const router = useRouter();
  const { toast } = useToast();

  const [clients, setClients] = useState<ClientOption[]>([]);
  const [clientId, setClientId] = useState<number | null>(null);
  const [solde, setSolde] = useState<SoldeClient | null>(null);
  const [ouvertes, setOuvertes] = useState<CommandeOuverte[]>([]);
  const [acomptes, setAcomptes] = useState<CommandeAcompte[]>([]);
  const [chargementClient, setChargementClient] = useState(false);

  const [type, setType] = useState<"versement" | "avoir" | "remboursement">("versement");
  const [montant, setMontant] = useState("");
  const [date, setDate] = useState(aujourdhui());
  const [mode, setMode] = useState<string>(MODES[0]);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [manuelle, setManuelle] = useState(false);
  const [parts, setParts] = useState<Record<number, string>>({});
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    fetch("/api/clients")
      .then((r) => r.json())
      .then((d) => setClients(Array.isArray(d) ? d : []))
      .catch(() => setClients([]));
    // Arrivée depuis une fiche (?client=<id>) : client présélectionné
    const id = Number(new URLSearchParams(window.location.search).get("client"));
    if (id > 0) setClientId(id);
  }, []);

  useEffect(() => {
    setSolde(null);
    setOuvertes([]);
    setAcomptes([]);
    setParts({});
    if (!clientId) return;
    let annule = false;
    setChargementClient(true);
    fetch(`/api/clients/${clientId}/finances`)
      .then((r) => r.json())
      .then((d) => {
        if (annule) return;
        setSolde(d.solde ?? null);
        setOuvertes(Array.isArray(d.commandesOuvertes) ? d.commandesOuvertes : []);
        setAcomptes(Array.isArray(d.commandesAcompte) ? d.commandesAcompte : []);
      })
      .catch(() => {})
      .finally(() => !annule && setChargementClient(false));
    return () => {
      annule = true;
    };
  }, [clientId]);

  const mt = lireMontant(montant);
  const affectable = type !== "remboursement";
  // Acompte : seulement pour un versement (pas un avoir)
  const acomptesProposes = type === "versement" ? acomptes : [];
  const idsProposes = new Set([...ouvertes, ...acomptesProposes].map((c) => c.id));
  const partsRetenues = Object.entries(parts)
    .map(([id, v]) => ({ commandeId: Number(id), montant: lireMontant(v) }))
    .filter((a) => a.montant > 0 && idsProposes.has(a.commandeId));
  const totalParts = partsRetenues.reduce((s, a) => s + a.montant, 0);
  const totalOuvert = ouvertes.reduce((s, c) => s + c.reste, 0);
  const depassement = ouvertes.find((c) => lireMontant(parts[c.id]) > c.reste + EPS);
  // Client sans commande due : l'affectation automatique ne trouve rien, tout reste en crédit
  const aucuneDue = affectable && !!clientId && !chargementClient && !!solde && ouvertes.length === 0;

  const enregistrer = async () => {
    if (!clientId) return toast({ title: "Choisissez un client", variant: "error" });
    if (mt <= 0) return toast({ title: "Le montant doit être supérieur à 0", variant: "error" });
    if (type === "avoir" && !note.trim()) return toast({ title: "Le motif de l'avoir est obligatoire", variant: "error" });
    if (affectable && manuelle && totalParts > mt + EPS) {
      return toast({ title: "Le total affecté dépasse le montant", variant: "error" });
    }
    if (affectable && manuelle && depassement) {
      return toast({
        title: `Le montant affecté à ${depassement.numeroCommande} dépasse son reste à payer (${formatDA(depassement.reste)})`,
        variant: "error",
      });
    }

    const affectations = !affectable ? [] : manuelle ? partsRetenues : undefined;
    // Un acompte peut dépasser le prix provisoire d'une commande non confirmée (prix pas encore fixé)
    const avecAcompte = !!affectations?.some((a) => acomptesProposes.some((c) => c.id === a.commandeId));

    setEnvoi(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/versements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          montant: mt,
          dateVersement: date,
          mode: type === "avoir" ? undefined : mode,
          reference: reference || undefined,
          note: note || undefined,
          affectations,
          autoriserTropPercu: avecAcompte || undefined,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: "Enregistrement refusé", description: d.error, variant: "error" });
        return;
      }
      toast({
        title: `${TYPE_VERSEMENT_LABELS[type]} enregistré`,
        description: d.numeroRecu ? `Reçu ${d.numeroRecu}` : undefined,
        variant: "success",
      });
      router.push(`/app/finances/versements/${d.id}`);
    } catch {
      toast({ title: "Serveur injoignable", variant: "error" });
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link href="/app/finances/versements" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3 w-3" /> Versements clients
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Nouveau versement</h1>
        <p className="text-sm text-muted-foreground">
          Un versement ou un remboursement reçoit un numéro de reçu (REC) à l&apos;enregistrement.
        </p>
      </div>

      {/* Client */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Client</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <ClientCombobox clients={clients} value={clientId} onChange={setClientId} />

          {chargementClient ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Chargement du solde…
            </p>
          ) : (
            solde && (
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <Montant label="Dû (commandes)" valeur={solde.totalFacture} />
                <Montant label="Versé" valeur={solde.totalVerse} className="text-green-600" />
                <Montant label="Non affecté" valeur={solde.nonAffecte} className="text-blue-600" />
                <Montant
                  label={solde.balance < 0 ? "Crédit client" : "Balance"}
                  valeur={Math.abs(solde.balance)}
                  className={solde.balance > 0 ? "text-destructive" : solde.balance < 0 ? "text-blue-600" : "text-muted-foreground"}
                />
              </div>
            )
          )}
        </CardContent>
      </Card>

      {/* Encaissement */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Encaissement</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Champ label="Type">
            <select className={selectClass} value={type} onChange={(e) => setType(e.target.value as typeof type)}>
              {Object.entries(TYPE_VERSEMENT_LABELS).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </Champ>
          <Champ label="Montant (DA)">
            <Input inputMode="decimal" value={montant} onChange={(e) => setMontant(e.target.value)} placeholder="0,00" />
          </Champ>
          <Champ label="Date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Champ>
          {type !== "avoir" && (
            <Champ label="Mode de paiement">
              <select className={selectClass} value={mode} onChange={(e) => setMode(e.target.value)}>
                {MODES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </Champ>
          )}
          <Champ label="Référence (n° chèque, virement…)">
            <Input value={reference} onChange={(e) => setReference(e.target.value)} />
          </Champ>
          <div className="sm:col-span-2">
            <Champ label={type === "avoir" ? "Motif de l'avoir (obligatoire)" : "Note"}>
              <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </Champ>
          </div>
        </CardContent>
      </Card>

      {/* Affectation */}
      {affectable && clientId && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Affectation aux commandes</CardTitle>
            <CardDescription>
              {ouvertes.length} commande{ouvertes.length > 1 ? "s" : ""} due{ouvertes.length > 1 ? "s" : ""} — reste total{" "}
              {formatDA(totalOuvert)}. Le montant non affecté reste en crédit du client.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {aucuneDue && !manuelle && (
              <div className="flex gap-2 rounded-md border border-amber-400/50 bg-amber-50 p-3 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-medium">Ce client n&apos;a aucune commande due (confirmée et non soldée).</p>
                  <p className="text-xs">
                    L&apos;affectation automatique ne trouvera rien : le montant restera en crédit du client et aucune
                    commande ne changera.
                    {acomptesProposes.length > 0 &&
                      ` Pour l'enregistrer comme acompte sur une commande pas encore confirmée (${acomptesProposes
                        .map((c) => c.numeroCommande)
                        .join(", ")}), choisissez « Manuelle ».`}
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" checked={!manuelle} onChange={() => setManuelle(false)} />
                Automatique (commandes dues les plus anciennes d&apos;abord)
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={manuelle}
                  onChange={() => setManuelle(true)}
                  disabled={ouvertes.length + acomptesProposes.length === 0}
                />
                Manuelle
              </label>
            </div>

            {manuelle && ouvertes.length + acomptesProposes.length > 0 && (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Commande</TableHead>
                      <TableHead className="hidden sm:table-cell">Date</TableHead>
                      <TableHead className="text-right">Reste</TableHead>
                      <TableHead className="w-40 text-right">À affecter</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ouvertes.map((c) => (
                      <LigneAffectation
                        key={c.id}
                        numero={c.numeroCommande}
                        designation={c.nomFichier}
                        date={c.dateCommande}
                        reste={formatDA(c.reste)}
                        valeur={parts[c.id] ?? ""}
                        erreur={lireMontant(parts[c.id]) > c.reste + EPS}
                        onChange={(v) => setParts((p) => ({ ...p, [c.id]: v }))}
                        onTout={() => setParts((p) => ({ ...p, [c.id]: String(c.reste) }))}
                      />
                    ))}
                    {acomptesProposes.length > 0 && (
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={4} className="bg-muted/50 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Acompte — commandes pas encore confirmées
                        </TableCell>
                      </TableRow>
                    )}
                    {acomptesProposes.map((c) => (
                      <LigneAffectation
                        key={c.id}
                        numero={c.numeroCommande}
                        designation={`${c.nomFichier} · ${c.statut}`}
                        date={c.dateCommande}
                        reste={c.prix > 0 ? `Prix provisoire ${formatDA(c.prix)}` : "Prix non fixé"}
                        valeur={parts[c.id] ?? ""}
                        onChange={(v) => setParts((p) => ({ ...p, [c.id]: v }))}
                      />
                    ))}
                  </TableBody>
                </Table>
                {partsRetenues.some((a) => acomptesProposes.some((c) => c.id === a.commandeId)) && (
                  <p className="text-xs text-muted-foreground">
                    L&apos;acompte reste attaché à sa commande. Tant qu&apos;elle n&apos;est pas confirmée, il apparaît
                    comme crédit du client ; à la confirmation, il est déduit du montant dû.
                  </p>
                )}
                <p className={cn("text-right text-sm", totalParts > mt + EPS ? "text-destructive" : "text-muted-foreground")}>
                  Affecté : <span className="font-mono">{formatDA(totalParts)}</span> / {formatDA(mt)}
                  {mt - totalParts > EPS && ` — ${formatDA(mt - totalParts)} en crédit`}
                </p>
              </>
            )}
          </CardContent>
        </Card>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="outline" asChild>
          <Link href="/app/finances/versements">Annuler</Link>
        </Button>
        <Button onClick={enregistrer} disabled={envoi || !clientId}>
          {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Enregistrer
        </Button>
      </div>
    </div>
  );
}

function LigneAffectation({
  numero,
  designation,
  date,
  reste,
  valeur,
  erreur,
  onChange,
  onTout,
}: {
  numero: string;
  designation: string;
  date: string;
  reste: string;
  valeur: string;
  erreur?: boolean;
  onChange: (v: string) => void;
  /** Absent : pas de bouton « Tout » (acompte, montant libre). */
  onTout?: () => void;
}) {
  return (
    <TableRow>
      <TableCell>
        <p className="font-mono text-xs">{numero}</p>
        <p className="text-xs text-muted-foreground">{designation}</p>
      </TableCell>
      <TableCell className="hidden text-xs sm:table-cell">{formatDate(date)}</TableCell>
      <TableCell className="whitespace-nowrap text-right font-mono text-xs">{reste}</TableCell>
      <TableCell>
        <div className="flex items-center justify-end gap-1">
          <Input
            inputMode="decimal"
            className={cn("h-9 w-28 text-right", erreur && "border-destructive text-destructive")}
            value={valeur}
            onChange={(e) => onChange(e.target.value)}
          />
          {onTout ? (
            <Button type="button" size="sm" variant="ghost" className="h-9 px-2 text-xs" onClick={onTout}>
              Tout
            </Button>
          ) : (
            <span className="w-[42px]" />
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

function Champ({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function Montant({ label, valeur, className }: { label: string; valeur: number; className?: string }) {
  return (
    <div className="rounded-md border p-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("font-mono text-sm font-semibold", className)}>{formatDA(valeur, 0)}</p>
    </div>
  );
}
