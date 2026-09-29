import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { chargerDevis, entreprise, lireId, sessionImpression } from "@/lib/impression-serveur";
import { DEVIS, arrondi2 } from "@/lib/devis";
import { LIBELLE_ARRONDI } from "@/lib/factures";
import { formatDA } from "@/lib/utils";
import { DocumentImprime } from "@/components/impression/document-imprime";
import { Ligne, Section, Signatures, TableauLignes, TitreSection, Total } from "@/components/impression/feuille";
import { dateFr, dimensions, val } from "@/components/impression/format";

// Devis (§5.2) — id = devis (une version). Prix unitaires coefficient compris, comme sur la facture.

type Props = { params: { id: string } };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = lireId(params.id);
  const r = id ? await chargerDevis(id) : null;
  return { title: r ? r.devis.numeroDevis : "Devis" };
}

/** Version sans valeur commerciale : bandeau et filigrane. */
function annulationDevis(statut: string) {
  if (statut === DEVIS.REMPLACE) return { libelle: "Remplacé", detail: "Version remplacée par une version plus récente." };
  if (statut === DEVIS.REFUSE) return { libelle: "Refusé", detail: "Devis refusé par le client." };
  if (statut === DEVIS.BROUILLON || statut === DEVIS.SOUMIS)
    return { libelle: "Projet", detail: "Devis non encore validé par le gérant." };
  return null;
}

export default async function DevisImprimePage({ params }: Props) {
  const { nom } = await sessionImpression(`/app/imprimer/devis/${params.id}`);
  const id = lireId(params.id);
  const r = id ? await chargerDevis(id) : null;
  if (!r) notFound();
  const { devis: d, client, avecFacture, lignes, montants } = r;
  const c = d.commande;
  const dateDevis = d.dateEmission ?? d.createdAt;
  const valableJusquau = d.dateReceptionClient
    ? new Date(d.dateReceptionClient.getTime() + d.validiteJ * 86_400_000)
    : null;
  const acompte = d.acomptePct > 0 ? arrondi2((montants.du * d.acomptePct) / 100) : 0;

  return (
    <DocumentImprime
      titre="Devis"
      reference={d.numeroDevis}
      entreprise={await entreprise()}
      complement={<p>Date : {dateFr(dateDevis)}</p>}
      annulation={annulationDevis(d.statut)}
      imprimePar={nom}
    >
      <Section titre="Références">
        <Ligne label="N° de devis" valeur={d.numeroDevis} mono />
        <Ligne label="N° de commande lié" valeur={val(c?.numeroCommande)} mono />
        <Ligne label="Date du devis" valeur={dateFr(dateDevis)} />
        <Ligne
          label="Validité"
          valeur={`${d.validiteJ} jours${valableJusquau ? ` (jusqu'au ${dateFr(valableJusquau)})` : " à compter de l'envoi"}`}
        />
        {d.avenant && (
          <Ligne label="Avenant" valeur={d.motifAvenant ? `Oui — ${d.motifAvenant}` : "Oui"} large />
        )}
      </Section>

      <Section titre="Client">
        <Ligne label="Nom / raison sociale" valeur={val(client?.nom)} />
        <Ligne label="Tél. / e-mail" valeur={[client?.telephone, client?.email].filter(Boolean).join(" · ") || "—"} />
        <Ligne label="Adresse de facturation" valeur={val(client?.adresse)} large />
      </Section>

      <Section titre="Détail de la prestation">
        <Ligne label="Désignation" valeur={`Forme de découpe — ${val(c?.nomFichier ?? d.nomFichier)}`} large />
        <Ligne label="Dimensions" valeur={dimensions(c ?? d)} />
        <Ligne label="Quantité" valeur={val(c?.quantite)} />
        <Ligne
          label="Type de lame / matière"
          valeur={[c?.typeLame, c?.matiereSupport].filter(Boolean).join(" / ") || "—"}
          large
        />
      </Section>

      <section>
        <TitreSection>Chiffrage</TitreSection>
        <TableauLignes lignes={lignes} attenuee={(l) => l === LIBELLE_ARRONDI} />
      </section>

      <div className="flex justify-end break-inside-avoid">
        <dl className="w-full max-w-xs space-y-1 text-sm">
          {avecFacture ? (
            <>
              <Total label="Total HT" valeur={formatDA(montants.ht)} />
              <Total label={`TVA (${montants.tauxTva} %)`} valeur={formatDA(montants.tva)} />
              <Total label="Total TTC" valeur={formatDA(montants.ttc)} fort />
            </>
          ) : (
            <Total label="Montant (sans facture)" valeur={formatDA(montants.du)} fort />
          )}
          {acompte > 0 && <Total label={`Acompte à la commande (${d.acomptePct} %)`} valeur={formatDA(acompte)} />}
        </dl>
      </div>

      <Section titre="Conditions" colonnes={1}>
        <Ligne
          label="Délai de production estimé"
          valeur={d.delaiProductionJ != null ? `${d.delaiProductionJ} jours à compter de la confirmation` : "—"}
        />
        <Ligne
          label="Conditions de paiement"
          valeur={
            [d.acomptePct > 0 ? `Acompte ${d.acomptePct} % + solde à la livraison` : null, d.conditionsPaiement]
              .filter(Boolean)
              .join("\n") || "—"
          }
        />
        {d.estimationPreliminaire && (
          <Ligne
            label="Note (cas B)"
            valeur="Estimation préliminaire — tracé à valider après conversion technique, avant production."
          />
        )}
      </Section>

      <Signatures
        titre="Validation"
        cases={[
          {
            label: "Établi par (service technique)",
            nom: d.proposePar,
            detail: d.proposeLe ? `Le ${dateFr(d.proposeLe)}` : null,
            indication: "Nom + signature",
          },
          {
            label: "Validé par (gérant)",
            nom: d.validePar,
            detail: d.dateValidationGerant ? `Le ${dateFr(d.dateValidationGerant)}` : null,
            indication: "Nom + signature + date",
          },
        ]}
      />
    </DocumentImprime>
  );
}
