"use client";

import { CheckCircle2, FileEdit, Handshake, MailCheck, MessageSquare, Send, Undo2, XCircle } from "lucide-react";
import { Pastille, SuiviBoard, accord, type ConfigSuivi } from "@/components/pipeline/suivi-board";
import { COLONNES, JOURS_CONFIRMEES, actionDuDeplacement, type Colonne } from "@/lib/commercial";
import { DEVIS } from "@/lib/devis";
import { formatDA, formatDate } from "@/lib/utils";

/** Commande telle que renvoyée par GET /api/pipeline/commercial (montant null : non autorisé ou pas de devis). */
interface Demande {
  id: number;
  numero: string;
  client: string | null;
  colonne: Colonne;
  devis: string | null;
  montant: number | null;
  accuse: boolean;
  casB: boolean;
  recue: string;
  date: string;
}

const ADMIN = ["administration"];
const GERANT = ["gerant"];
const ADMIN_GERANT = ["administration", "gerant"];
const icone = (I: typeof Send) => <I className="h-5 w-5" />;

const CONFIG: ConfigSuivi<Demande> = {
  url: "/api/pipeline/commercial",
  cleVue: "commercial.vue",
  colonnes: COLONNES,
  boutons: {
    chiffrer: [
      { id: "accuser_reception", label: "Accusé envoyé", icone: icone(MailCheck), roles: ADMIN, si: (f) => !f.accuse },
      // Le devis se compose dans la section Devis de la fiche commande
      { id: "preparer_devis", label: "Préparer le devis", icone: icone(FileEdit), roles: ADMIN, principal: true, si: (f) => f.devis === null, href: (f) => `/app/commandes/${f.id}?section=devis` },
      { id: "soumettre_devis", label: "Soumettre", icone: icone(Send), roles: ADMIN, principal: true, si: (f) => f.devis === DEVIS.BROUILLON },
    ],
    validation: [
      { id: "valider_devis", label: "Valider", icone: icone(CheckCircle2), roles: GERANT, principal: true },
      { id: "ajuster_devis", label: "Ajuster", icone: icone(Undo2), roles: GERANT },
    ],
    envoi: [{ id: "envoyer_devis", label: "Envoyer au client", icone: icone(Send), roles: ADMIN_GERANT, principal: true }],
    envoye: [
      { id: "confirmer", label: "Confirmée", icone: icone(Handshake), roles: ADMIN_GERANT, principal: true },
      { id: "negocier", label: "Négocier", icone: icone(MessageSquare), roles: ADMIN },
      { id: "refuser", label: "Refus", icone: icone(XCircle), roles: ADMIN },
    ],
    confirmee: [],
  },
  deplacement: (f, vers) => actionDuDeplacement(f.colonne, vers as Colonne),
  messageDeplacement: "Ce passage ne correspond à aucune étape de la procédure.",
  resume: (nb) =>
    `${nb("chiffrer")} à chiffrer, ${nb("validation")} chez le gérant, ${nb("envoi")} à envoyer, ${nb("envoye")} en attente du client, ${accord(nb("confirmee"), "confirmée")} en ${JOURS_CONFIRMEES} jours`,
  recherche: (f) => [f.numero, f.client],
  placeholder: "Rechercher par n° commande ou client…",
  colonnesTable: [
    { titre: "Devis", className: "hidden lg:table-cell", cellule: (f) => (f.montant !== null ? formatDA(f.montant) : "—") },
    { titre: "Reçue le", className: "hidden md:table-cell", cellule: (f) => formatDate(f.recue) },
  ],
  etat: (f) => <Etat f={f} />,
  carte: (f) => (f.montant !== null ? <p className="text-xs">{formatDA(f.montant)}</p> : null),
  details: (f) => (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
      {(
        [
          ["Reçue le", formatDate(f.recue)],
          ["Tracé", f.casB ? "Cas B : modèle à convertir" : "Cas A : fourni par le client"],
          ["Accusé de réception", f.accuse ? "Envoyé" : "À envoyer"],
          ["Devis", f.devis ?? "Pas encore préparé"],
          ["Montant du devis", f.montant !== null ? formatDA(f.montant) : null],
          ["Dernière étape le", formatDate(f.date)],
        ] as const
      ).map(([label, v]) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="font-medium">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  ),
};

/** Onglet « Commercial » du Pipeline : de la demande reçue à la commande confirmée (liste et kanban). */
export function CommercialBoard() {
  return <SuiviBoard config={CONFIG} />;
}

function Etat({ f }: { f: Demande }) {
  if (f.colonne === "chiffrer") {
    if (!f.accuse) return <Pastille ton="attente">Accusé à envoyer</Pastille>;
    return <Pastille ton="attente">{f.devis ? "Brouillon de devis" : "Devis à préparer"}</Pastille>;
  }
  if (f.colonne === "validation") return <Pastille ton="attente">Chez le gérant</Pastille>;
  if (f.colonne === "envoi") return <Pastille ton="ok">Devis validé</Pastille>;
  if (f.colonne === "envoye") return <Pastille ton="neutre">Envoyé le {formatDate(f.date)}</Pastille>;
  return <Pastille ton="ok">Confirmée le {formatDate(f.date)}</Pastille>;
}
