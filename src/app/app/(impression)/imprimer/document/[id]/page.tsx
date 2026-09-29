import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { chargerDocument, entreprise, lireId, sessionImpression } from "@/lib/impression-serveur";
import type { DonneesBL, DonneesOP } from "@/lib/documents";
import { DocumentImprime } from "@/components/impression/document-imprime";
import { ContenuBL, ContenuOP } from "@/components/impression/documents";
import { dateFr, dateHeureFr } from "@/components/impression/format";

// Ordre de production (§5.4) ou bon de livraison (§5.3) — id = document figé, rendu depuis son instantané.

type Props = { params: { id: string } };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = lireId(params.id);
  const doc = id ? await chargerDocument(id) : null;
  return { title: doc ? doc.numero : "Document" };
}

export default async function DocumentImprimePage({ params }: Props) {
  const { nom } = await sessionImpression(`/app/imprimer/document/${params.id}`);
  const id = lireId(params.id);
  const doc = id ? await chargerDocument(id) : null;
  if (!doc) notFound();
  const op = doc.type === "OP";

  return (
    <DocumentImprime
      titre={op ? "Ordre de production" : "Bon de livraison"}
      reference={doc.numero}
      entreprise={await entreprise()}
      complement={<p>Émis le {dateFr(doc.emisLe)}</p>}
      annulation={
        doc.annuleLe
          ? {
              libelle: "Annulé",
              detail: `Le ${dateHeureFr(doc.annuleLe)}${doc.motifAnnulation ? ` — ${doc.motifAnnulation}` : ""}. Remplacé par une version plus récente.`,
            }
          : null
      }
      imprimePar={nom}
    >
      {op ? (
        <ContenuOP d={doc.donnees as Partial<DonneesOP>} numero={doc.numero} />
      ) : (
        <ContenuBL d={doc.donnees as Partial<DonneesBL>} numero={doc.numero} />
      )}
    </DocumentImprime>
  );
}
