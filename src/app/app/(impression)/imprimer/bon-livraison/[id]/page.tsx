import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { chargerBonLivraison, entreprise, lireId, sessionImpression } from "@/lib/impression-serveur";
import { DocumentImprime } from "@/components/impression/document-imprime";
import { ContenuBonLivraison } from "@/components/impression/documents";
import { dateFr, dateHeureFr } from "@/components/impression/format";

// Bon de livraison groupé (BL 00001/26) : une ou plusieurs commandes d'un même client.

type Props = { params: { id: string } };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = lireId(params.id);
  const charge = id ? await chargerBonLivraison(id) : null;
  return { title: charge ? charge.bon.numero : "Bon de livraison" };
}

export default async function BonLivraisonImprimePage({ params }: Props) {
  const { nom } = await sessionImpression(`/app/imprimer/bon-livraison/${params.id}`);
  const id = lireId(params.id);
  const charge = id ? await chargerBonLivraison(id) : null;
  if (!charge) notFound();
  const { bon, client } = charge;

  return (
    <DocumentImprime
      titre="Bon de livraison"
      reference={bon.numero}
      entreprise={await entreprise()}
      complement={
        <p>
          Émis le {dateFr(bon.emisLe)} · {bon.lignes.length} commande{bon.lignes.length > 1 ? "s" : ""}
        </p>
      }
      annulation={
        bon.annuleLe
          ? {
              libelle: "Annulé",
              detail: `Le ${dateHeureFr(bon.annuleLe)}${bon.motifAnnulation ? ` — ${bon.motifAnnulation}` : ""}.`,
            }
          : null
      }
      imprimePar={nom}
    >
      <ContenuBonLivraison b={bon} client={client} />
    </DocumentImprime>
  );
}
