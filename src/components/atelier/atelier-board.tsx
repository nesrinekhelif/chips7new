"use client";

import { AlertTriangle, CheckCircle2, FileText, PackageCheck, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cheminImpression } from "@/components/impression/lien-impression";
import { Pastille, SuiviBoard, type Bouton, type ConfigSuivi } from "@/components/pipeline/suivi-board";
import { COLONNES, actionDuDeplacement, joursRestants, type Colonne } from "@/lib/atelier";
import { formatDate } from "@/lib/utils";

/** Commande telle que renvoyée par GET /api/atelier (déjà triée : échéance la plus proche d'abord). */
interface Forme {
  id: number;
  numero: string;
  client: string | null;
  colonne: Colonne;
  casB: boolean;
  traceValide: boolean;
  fichierMachineDepose: boolean;
  consignes: string | null;
  emplacement: string | null;
  lancement: string | null;
  echeance: string | null;
  reprises: number;
  lame: string | null;
  matiere: string | null;
  machine: string | null;
  carton: string | null;
  longueurMm: number | null;
  largeurMm: number | null;
  quantite: number | null;
  fichierMachine: string | null;
  observation: string | null;
  op: { id: number; numero: string } | null;
}

const icone = (I: typeof Play) => <I className="h-5 w-5" />;
const ANOMALIE: Bouton<Forme> = { id: "signaler_anomalie", label: "Anomalie", icone: icone(AlertTriangle), roles: ["atelier", "technique"] };
const lameMatiere = (f: Forme) => [f.lame, f.matiere].filter(Boolean).join(" · ");

const CONFIG: ConfigSuivi<Forme> = {
  url: "/api/atelier",
  cleVue: "atelier.vue",
  colonnes: COLONNES,
  boutons: {
    trace: [{ id: "valider_trace", label: "Valider le tracé", icone: icone(CheckCircle2), roles: ["technique"], principal: true }],
    client: [
      { id: "valider_trace_client", label: "Validé par le client", icone: icone(CheckCircle2), roles: ["technique", "administration"], principal: true },
    ],
    lancement: [{ id: "lancer_production", label: "Lancer la production", icone: icone(Play), roles: ["technique"], principal: true }],
    production: [
      { id: "fin_production", label: "Fin de production", icone: icone(CheckCircle2), roles: ["atelier"], principal: true },
      ANOMALIE,
    ],
    terminee: [
      { id: "receptionner", label: "Réceptionner", icone: icone(PackageCheck), roles: ["administration", "atelier"], principal: true },
      ANOMALIE,
    ],
    prete: [],
  },
  deplacement: (f, vers) => actionDuDeplacement(f.colonne, vers as Colonne),
  messageDeplacement: "Une forme avance d'une colonne à la fois.",
  resume: (nb) =>
    `${nb("trace") + nb("client") + nb("lancement")} au service technique, ${nb("production")} en production, ${nb("terminee")} à réceptionner`,
  recherche: (f) => [f.numero, f.client, f.lame, f.matiere],
  placeholder: "Rechercher par n° commande, client, lame, matière…",
  colonnesTable: [
    { titre: "Lame · matière", className: "hidden lg:table-cell", cellule: (f) => lameMatiere(f) || "—" },
    { titre: "Échéance", className: "hidden md:table-cell", cellule: (f) => formatDate(f.echeance) },
  ],
  etat: (f) => <Etat f={f} />,
  carte: (f) => (f.lame || f.matiere ? <p className="text-xs">{lameMatiere(f)}</p> : null),
  details: (f) => <Details f={f} />,
  liensDetail: (f) =>
    f.op && (
      <Button asChild variant="ghost" className="h-12">
        <a href={cheminImpression.document(f.op.id)} target="_blank" rel="noopener noreferrer">
          <FileText className="h-5 w-5" /> {f.op.numero}
        </a>
      </Button>
    ),
};

/** Onglet « Technique et atelier » du Pipeline : du tracé à la forme prête (liste et kanban). */
export function AtelierBoard() {
  return <SuiviBoard config={CONFIG} />;
}

function Details({ f }: { f: Forme }) {
  const dimensions = f.longueurMm && f.largeurMm ? `${f.longueurMm} × ${f.largeurMm} mm` : null;
  const specs: [string, string | number | null][] = [
    ["Tracé", f.casB ? "Cas B : modèle à convertir" : "Cas A : fourni par le client"],
    ["Fichier machine", f.fichierMachineDepose ? "Déposé" : "Non déposé"],
    ["Lame", f.lame],
    ["Matière", f.matiere],
    ["Machine", f.machine],
    ["Carton", f.carton],
    ["Dimensions", dimensions],
    ["Quantité", f.quantite],
    ["Échéance", f.echeance ? formatDate(f.echeance) : null],
    ["Rangée", f.emplacement],
  ];
  return (
    <div className="space-y-3 text-sm">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        {specs.map(([label, v]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-medium">{v ?? "—"}</dd>
          </div>
        ))}
      </dl>
      {f.consignes && (
        <p className="rounded-md bg-muted/60 p-2">
          <span className="text-muted-foreground">Consignes au technique : </span>
          {f.consignes}
        </p>
      )}
      {f.fichierMachine && (
        <p>
          <span className="text-muted-foreground">Fichier machine : </span>
          <span className="font-mono">{f.fichierMachine}</span>
        </p>
      )}
      {f.observation && <p className="rounded-md bg-muted/60 p-2">{f.observation}</p>}
      {f.reprises > 0 && (
        <p className="text-amber-700">
          {f.reprises} anomalie{f.reprises > 1 ? "s" : ""} déjà signalée{f.reprises > 1 ? "s" : ""}
        </p>
      )}
    </div>
  );
}

/** Badge d'état : tracé en préparation, échéance pendant la production. */
function Etat({ f }: { f: Forme }) {
  if (f.colonne === "trace") return <Pastille ton="attente">{f.casB ? "Tracé à concevoir" : "Tracé client à vérifier"}</Pastille>;
  if (f.colonne === "client") return <Pastille ton="attente">Attente du client</Pastille>;
  if (f.colonne === "lancement")
    return (
      <Pastille ton={f.fichierMachineDepose ? "ok" : "attente"}>
        {f.fichierMachineDepose ? "Fichier machine déposé" : "Fichier machine manquant"}
      </Pastille>
    );
  if (f.colonne === "prete") return null;
  if (!f.echeance) return <Pastille ton="neutre">Sans délai</Pastille>;
  const j = joursRestants(f.echeance);
  const texte = j < 0 ? `En retard de ${-j} j` : j === 0 ? "Pour aujourd'hui" : `Dans ${j} j`;
  const ton = f.colonne === "terminee" ? "neutre" : j < 0 ? "retard" : j <= 1 ? "attente" : "neutre";
  return (
    <Pastille ton={ton} title={`À finir le ${formatDate(f.echeance)}`}>
      {texte}
    </Pastille>
  );
}
