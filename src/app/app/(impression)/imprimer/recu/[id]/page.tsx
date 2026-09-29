import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { chargerRecu, entreprise, lireId, sessionImpression } from "@/lib/impression-serveur";
import { formatDA } from "@/lib/utils";
import { arrondi2 } from "@/lib/devis";
import { DocumentImprime } from "@/components/impression/document-imprime";
import { Ligne, Section, Signatures, TitreSection } from "@/components/impression/feuille";
import { dateFr, dateHeureFr, val } from "@/components/impression/format";

// Reçu — id = versement (versement ou remboursement numéroté REC 00031/26).

type Props = { params: { id: string } };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = lireId(params.id);
  const r = id ? await chargerRecu(id) : null;
  return { title: r ? r.versement.numeroRecu : "Reçu" };
}

export default async function RecuPage({ params }: Props) {
  const { nom } = await sessionImpression(`/app/imprimer/recu/${params.id}`);
  const id = lireId(params.id);
  const r = id ? await chargerRecu(id) : null;
  if (!r) notFound();
  const { versement: v, commandes } = r;
  const remboursement = v.type === "remboursement";
  // Part du versement non affectée à une commande : reste en crédit client
  const credit = arrondi2(v.montant - commandes.reduce((s, l) => s + l.montant, 0));

  return (
    <DocumentImprime
      titre={remboursement ? "Reçu de remboursement" : "Reçu de paiement"}
      reference={v.numeroRecu}
      entreprise={await entreprise()}
      complement={<p>Date : {dateFr(v.dateVersement)}</p>}
      annulation={
        v.annule
          ? {
              libelle: "Annulé",
              detail: `${v.annuleLe ? `Le ${dateHeureFr(v.annuleLe)}` : "Versement annulé"}${
                v.annulePar ? ` par ${v.annulePar}` : ""
              }${v.annuleMotif ? ` — motif : ${v.annuleMotif}` : ""}. Reçu sans valeur.`,
            }
          : null
      }
      imprimePar={nom}
    >
      <Section titre="Références">
        <Ligne label="N° de reçu" valeur={v.numeroRecu} mono />
        <Ligne label="Date" valeur={dateFr(v.dateVersement)} />
      </Section>

      <Section titre="Client">
        <Ligne label="Nom / raison sociale" valeur={val(v.client.nom)} />
        <Ligne label="Téléphone" valeur={val(v.client.telephone)} />
        {v.client.adresse && <Ligne label="Adresse" valeur={v.client.adresse} large />}
      </Section>

      <Section titre={remboursement ? "Remboursement" : "Paiement"}>
        <div className="sm:col-span-2 print:col-span-2">
          <dt className="text-xs text-muted-foreground">{remboursement ? "Montant remboursé" : "Montant reçu"}</dt>
          <dd className="mt-0.5 inline-block border-2 border-black px-3 py-1 font-mono text-lg font-bold">
            {formatDA(v.montant)}
          </dd>
        </div>
        <Ligne label="Mode de paiement" valeur={val(v.mode)} />
        <Ligne label="Référence" valeur={val(v.reference)} mono />
        {v.note && <Ligne label="Note" valeur={v.note} large />}
      </Section>

      {!remboursement && (
        <section className="break-inside-avoid">
          <TitreSection>Commandes réglées</TitreSection>
          {commandes.length === 0 ? (
            <p className="px-1 text-sm text-muted-foreground">
              Aucune commande réglée : montant conservé en crédit sur le compte du client.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-black text-left text-xs text-muted-foreground">
                  <th className="py-1.5 pr-2 font-medium">N° de commande</th>
                  <th className="py-1.5 pl-2 text-right font-medium">Montant affecté</th>
                </tr>
              </thead>
              <tbody>
                {commandes.map((l) => (
                  <tr key={l.code} className="border-b border-black/30 last:border-0">
                    <td className="py-1.5 pr-2 font-mono">{l.code}</td>
                    <td className="py-1.5 pl-2 text-right font-mono">{formatDA(l.montant)}</td>
                  </tr>
                ))}
                {credit > 0 && (
                  <tr className="text-muted-foreground">
                    <td className="py-1.5 pr-2">Non affecté (crédit client)</td>
                    <td className="py-1.5 pl-2 text-right font-mono">{formatDA(credit)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </section>
      )}

      <Signatures
        cases={[
          { label: remboursement ? "Remboursé par" : "Reçu par", nom: v.saisiPar, indication: "Nom + signature" },
          { label: "Le client", nom: null, indication: "Signature" },
        ]}
      />
    </DocumentImprime>
  );
}
