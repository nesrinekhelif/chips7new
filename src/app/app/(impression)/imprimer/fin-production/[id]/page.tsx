import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { chargerFinProduction, entreprise, lireId, sessionImpression } from "@/lib/impression-serveur";
import { DocumentImprime } from "@/components/impression/document-imprime";
import { CaseVide, Choix, Coche, Ligne, Section, Signatures } from "@/components/impression/feuille";
import { dateFr, dateHeureFr, dimensions, val } from "@/components/impression/format";

// Fiche de fin de production (étape 6) — id = commande. Tant que la fin n'est pas déclarée,
// les champs restent à compléter à la main.

type Props = { params: { id: string } };

const OUI_NON = [
  { value: "oui", label: "Oui" },
  { value: "non", label: "Non" },
];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = lireId(params.id);
  const r = id ? await chargerFinProduction(id) : null;
  return { title: r ? `Fin de production ${r.commande.numeroCommande}` : "Fin de production" };
}

export default async function FinProductionPage({ params }: Props) {
  const { nom } = await sessionImpression(`/app/imprimer/fin-production/${params.id}`);
  const id = lireId(params.id);
  const r = id ? await chargerFinProduction(id) : null;
  if (!r) notFound();
  const { commande: c, op } = r;
  // Déclarée par l'action « Fin de production » : contrôle conforme et numéro gravé cochés (lib/workflow)
  const declaree = !!c.dateFinProduction && !!c.controleQualiteLe;

  return (
    <DocumentImprime
      titre="Fiche de fin de production"
      reference={c.numeroCommande}
      entreprise={await entreprise()}
      complement={c.dateFinProduction ? <p>Fin de production le {dateFr(c.dateFinProduction)}</p> : null}
      imprimePar={nom}
    >
      <Section titre="Références">
        <Ligne label="N° de commande" valeur={c.numeroCommande} mono />
        <Ligne label="Ordre de production actif" valeur={op ? op.numero : "—"} mono />
        <Ligne label="Client" valeur={val(c.client?.nom)} />
        <Ligne label="Lancement de la production" valeur={dateFr(c.dateProduction ?? op?.emisLe)} />
      </Section>

      <Section titre="Produit">
        <Ligne label="Désignation" valeur={`Forme de découpe — ${val(c.nomFichier)}`} large />
        <Ligne label="Dimensions" valeur={dimensions(c)} />
        <Ligne label="Quantité" valeur={val(c.quantite)} />
        <Ligne label="Type de lame" valeur={val(c.typeLame)} />
        <Ligne label="Matière support" valeur={val(c.matiereSupport)} />
        {c.nbReprises > 0 && <Ligne label="Reprises / refabrications" valeur={String(c.nbReprises)} />}
      </Section>

      <Section titre="Fin de production et contrôle qualité">
        {c.dateFinProduction ? (
          <Ligne label="Date de fin de production" valeur={dateHeureFr(c.dateFinProduction)} />
        ) : (
          <CaseVide label="Date de fin de production" indication="JJ/MM/AAAA" />
        )}
        {c.controleQualiteLe ? (
          <Ligne
            label="Contrôle qualité"
            valeur={`Le ${dateHeureFr(c.controleQualiteLe)}${c.controleQualitePar ? ` par ${c.controleQualitePar}` : ""}`}
          />
        ) : (
          <CaseVide label="Contrôle qualité" indication="Date / par :" />
        )}
        <Choix label="Forme conforme au tracé (contrôle dimensionnel)" options={OUI_NON} valeur={declaree ? "oui" : null} />
        <div>
          <dt className="text-xs text-muted-foreground">Identification de la forme</dt>
          <dd className="mt-0.5 inline-flex items-center gap-1.5">
            <Coche cochee={declaree} />
            N° gravé / étiqueté : <span className="font-mono font-semibold">{c.numeroCommande}</span>
          </dd>
        </div>
        {c.emplacementStockage && <Ligne label="Emplacement de stockage" valeur={c.emplacementStockage} />}
      </Section>

      <Signatures
        cases={[
          {
            label: "Atelier (fin de production)",
            nom: c.controleQualitePar,
            detail: c.dateFinProduction ? `Le ${dateFr(c.dateFinProduction)}` : null,
            indication: "Nom + signature",
          },
          { label: "Administration (réception de la forme)", nom: null, indication: "Nom + signature + date" },
        ]}
      />
    </DocumentImprime>
  );
}
