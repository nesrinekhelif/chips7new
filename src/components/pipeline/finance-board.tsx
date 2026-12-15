"use client";

import { Archive, Banknote, Receipt } from "lucide-react";
import { Pastille, SuiviBoard, accord, type ConfigSuivi } from "@/components/pipeline/suivi-board";
import { COLONNES, JOURS_CLOTUREES, actionDuDeplacement, type Colonne } from "@/lib/encaissement";
import { formatDA, formatDate } from "@/lib/utils";

/** Commande telle que renvoyée par GET /api/pipeline/finance (prix et reste null : non autorisé). */
interface Dossier {
  id: number;
  numero: string;
  client: string | null;
  colonne: Colonne;
  statut: string;
  avecFacture: boolean;
  facture: string | null;
  prix: number | null;
  reste: number | null;
  date: string | null;
}

const FINANCE = ["finance"];
const icone = (I: typeof Receipt) => <I className="h-5 w-5" />;
const montant = (v: number | null) => (v !== null ? formatDA(v) : "—");

const CONFIG: ConfigSuivi<Dossier> = {
  url: "/api/pipeline/finance",
  cleVue: "finance.vue",
  colonnes: COLONNES,
  boutons: {
    // Le versement se saisit dans la section Finance de la fiche commande (hors procédure)
    encaisser: [
      { id: "encaisser", label: "Encaisser", icone: icone(Banknote), roles: ["finance", "administration"], principal: true, href: (f) => `/app/commandes/${f.id}?section=finance` },
    ],
    facturer: [{ id: "emettre_facture", label: "Émettre la facture", icone: icone(Receipt), roles: FINANCE, principal: true }],
    cloturer: [{ id: "cloturer", label: "Clôturer", icone: icone(Archive), roles: FINANCE, principal: true }],
    cloturees: [],
  },
  deplacement: (f, vers) => actionDuDeplacement(f.colonne, vers as Colonne),
  messageDeplacement: "L'encaissement se saisit sur la fiche commande ; ensuite la facture (si demandée), puis la clôture.",
  resume: (nb) =>
    `${nb("encaisser")} à encaisser, ${nb("facturer")} à facturer, ${nb("cloturer")} à clôturer, ${accord(nb("cloturees"), "clôturée")} en ${JOURS_CLOTUREES} jours`,
  recherche: (f) => [f.numero, f.client, f.facture],
  placeholder: "Rechercher par n° commande, client, facture…",
  colonnesTable: [
    { titre: "Prix", className: "hidden lg:table-cell", cellule: (f) => montant(f.prix) },
    { titre: "Reste", className: "hidden md:table-cell", cellule: (f) => montant(f.reste) },
    { titre: "Facture", className: "hidden lg:table-cell font-mono", cellule: (f) => f.facture ?? (f.avecFacture ? "À émettre" : "Sans") },
  ],
  etat: (f) => <Etat f={f} />,
  carte: (f) => (f.reste !== null && f.colonne === "encaisser" ? <p className="text-xs">Reste {formatDA(f.reste)}</p> : null),
  details: (f) => (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
      {(
        [
          ["Statut", f.statut],
          ["Prix", montant(f.prix)],
          ["Reste à payer", montant(f.reste)],
          ["Facture", f.facture ?? (f.avecFacture ? "Demandée, à émettre" : "Non demandée")],
          ["Dernière étape le", f.date ? formatDate(f.date) : null],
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

/** Onglet « Finance » du Pipeline : de la forme remise au client jusqu'à la clôture (liste et kanban). */
export function FinanceBoard() {
  return <SuiviBoard config={CONFIG} />;
}

function Etat({ f }: { f: Dossier }) {
  if (f.colonne === "encaisser") return <Pastille ton="attente">{f.statut}</Pastille>;
  if (f.colonne === "facturer") return <Pastille ton="attente">Facture demandée</Pastille>;
  if (f.colonne === "cloturer") return <Pastille ton="ok">Soldée</Pastille>;
  return <Pastille ton="neutre">Clôturée</Pastille>;
}
