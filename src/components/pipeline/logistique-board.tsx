"use client";

import { CalendarClock, CheckCircle2, FileText, Handshake, Truck, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cheminImpression } from "@/components/impression/lien-impression";
import { Pastille, SuiviBoard, accord, type ConfigSuivi } from "@/components/pipeline/suivi-board";
import { COLONNES, JOURS_LIVREES, actionDuDeplacement, type Colonne } from "@/lib/logistique";
import { formatDate } from "@/lib/utils";

/** Commande telle que renvoyée par GET /api/logistique. */
interface Envoi {
  id: number;
  numero: string;
  client: string | null;
  telephone: string | null;
  colonne: Colonne;
  mode: "RETRAIT" | "LIVRAISON" | null;
  adresse: string | null;
  creneau: string | null;
  livreur: string | null;
  recuPar: string | null;
  emplacement: string | null;
  date: string | null;
  bl: { id: number; numero: string } | null;
}

const ADMIN = ["administration"];
const icone = (I: typeof Truck) => <I className="h-5 w-5" />;
const retrait = (f: Envoi) => f.mode === "RETRAIT";
const MODE = { RETRAIT: "Retrait client", LIVRAISON: "Livraison" } as const;

const CONFIG: ConfigSuivi<Envoi> = {
  url: "/api/logistique",
  cleVue: "logistique.vue",
  colonnes: COLONNES,
  boutons: {
    // Le BL (éventuellement groupé avec d'autres commandes du client) se crée sur la page Bons de livraison
    prete: [
      { id: "emettre_bl", label: "Créer le BL", icone: icone(FileText), roles: ADMIN, principal: true, href: (f) => `/app/livraisons?commande=${f.id}` },
    ],
    bl: [
      { id: "planifier_retrait", label: "Planifier", icone: icone(CalendarClock), roles: ADMIN, si: (f) => retrait(f) && !f.creneau },
      { id: "remettre_client", label: "Remis au client", icone: icone(Handshake), roles: ADMIN, principal: true, si: retrait },
      { id: "expedier", label: "Remis au livreur", icone: icone(Truck), roles: ADMIN, principal: true, si: (f) => f.mode === "LIVRAISON" },
    ],
    expediee: [
      { id: "confirmer_livraison", label: "Livraison confirmée", icone: icone(CheckCircle2), roles: ADMIN, principal: true },
      { id: "echec_livraison", label: "Échec", icone: icone(Undo2), roles: ADMIN },
    ],
    livree: [],
  },
  deplacement: (f, vers) => actionDuDeplacement(f.colonne, vers as Colonne, f.mode),
  messageDeplacement: "Ce passage ne correspond à aucune étape de la procédure pour ce mode de réception.",
  resume: (nb) =>
    `${nb("prete")} BL à émettre, ${nb("bl")} à remettre, ${nb("expediee")} chez le livreur, ${accord(nb("livree"), "livrée")} en ${JOURS_LIVREES} jours`,
  recherche: (f) => [f.numero, f.client, f.bl?.numero ?? null, f.livreur, f.adresse],
  placeholder: "Rechercher par n° commande, client, BL, livreur, adresse…",
  colonnesTable: [
    { titre: "Mode", className: "hidden md:table-cell", cellule: (f) => (f.mode ? MODE[f.mode] : "—") },
    { titre: "BL", className: "hidden lg:table-cell font-mono", cellule: (f) => f.bl?.numero ?? "—" },
    { titre: "Depuis le", className: "hidden lg:table-cell", cellule: (f) => formatDate(f.date) },
  ],
  etat: (f) => <Etat f={f} />,
  carte: (f) =>
    f.bl || f.mode ? (
      <p className="text-xs">{[f.bl?.numero, f.mode && MODE[f.mode]].filter(Boolean).join(" · ")}</p>
    ) : null,
  details: (f) => <Details f={f} />,
  liensDetail: (f) =>
    f.bl && (
      <Button asChild variant="ghost" className="h-12">
        <a href={cheminImpression.document(f.bl.id)} target="_blank" rel="noopener noreferrer">
          <FileText className="h-5 w-5" /> {f.bl.numero}
        </a>
      </Button>
    ),
};

/** Onglet « Logistique » du Pipeline : de la forme prête à la livraison (liste et kanban). */
export function LogistiqueBoard() {
  return <SuiviBoard config={CONFIG} />;
}

function Details({ f }: { f: Envoi }) {
  const specs: [string, string | null][] = [
    ["Mode de réception", f.mode ? MODE[f.mode] : null],
    ["Bon de livraison", f.bl?.numero ?? null],
    ["Créneau", f.creneau],
    ["Livreur", f.livreur],
    ["Téléphone client", f.telephone],
    ["Rangée", f.emplacement],
    ["Reçu par", f.recuPar],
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
      {f.mode === "LIVRAISON" && f.adresse && (
        <p className="rounded-md bg-muted/60 p-2">
          <span className="text-muted-foreground">Adresse de livraison : </span>
          {f.adresse}
        </p>
      )}
    </div>
  );
}

function Etat({ f }: { f: Envoi }) {
  if (f.colonne === "prete") return f.emplacement ? <Pastille ton="neutre">{f.emplacement}</Pastille> : null;
  if (f.colonne === "bl") {
    if (retrait(f)) return <Pastille ton={f.creneau ? "ok" : "attente"}>{f.creneau ? `Retrait ${f.creneau}` : "Retrait à planifier"}</Pastille>;
    return <Pastille ton="attente">À remettre au livreur</Pastille>;
  }
  if (f.colonne === "expediee") return <Pastille ton="attente">{f.livreur ?? "Livreur"}</Pastille>;
  return <Pastille ton="ok">Livrée</Pastille>;
}
