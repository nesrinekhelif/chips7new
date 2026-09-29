import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { chargerFacture, lireId, sessionImpression } from "@/lib/impression-serveur";
import { DocumentImprime } from "@/components/impression/document-imprime";
import { ContenuFacture } from "@/components/impression/documents";
import { dateFr, dateHeureFr } from "@/components/impression/format";

// Facture — id = facture, rendue depuis son instantané (en-tête entreprise figé à l'émission).

type Props = { params: { id: string } };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = lireId(params.id);
  const f = id ? await chargerFacture(id) : null;
  return { title: f ? f.numero : "Facture" };
}

export default async function FactureImprimeePage({ params }: Props) {
  const { nom } = await sessionImpression(`/app/imprimer/facture/${params.id}`);
  const id = lireId(params.id);
  const f = id ? await chargerFacture(id) : null;
  if (!f) notFound();
  const d = f.donnees;

  return (
    <DocumentImprime
      titre="Facture"
      reference={d.numero ?? f.numero}
      entreprise={d.entreprise}
      complement={<p>Date : {dateFr(d.dateEmission ?? f.dateEmission)}</p>}
      annulation={
        f.annuleeLe
          ? {
              libelle: "Annulée",
              detail: `Le ${dateHeureFr(f.annuleeLe)}${f.annuleePar ? ` par ${f.annuleePar}` : ""}${
                f.motifAnnulation ? ` — motif : ${f.motifAnnulation}` : ""
              }. Facture sans valeur.`,
            }
          : null
      }
      imprimePar={nom}
    >
      <ContenuFacture d={d} numero={f.numero} entete={false} />
    </DocumentImprime>
  );
}
