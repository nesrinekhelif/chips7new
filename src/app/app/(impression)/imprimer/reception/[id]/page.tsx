import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { chargerReception, entreprise, lireId, sessionImpression } from "@/lib/impression-serveur";
import { CAS_B } from "@/lib/workflow";
import { TYPE_FICHIER_LABELS, libelleTypeFichier } from "@/lib/fichiers";
import { DocumentImprime } from "@/components/impression/document-imprime";
import { CaseVide, Choix, Coche, Ligne, Section, Signatures } from "@/components/impression/feuille";
import { dateFr, dateHeureFr, dimensions, val } from "@/components/impression/format";

// Fiche de réception de commande (§5.1) — id = commande.

type Props = { params: { id: string } };

/** Pièces jointes du modèle (§5.1) : types de fichiers déposés à la réception. */
const PIECES_RECEPTION = ["TRACE_CLIENT", "MODELE", "AUTRE"] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = lireId(params.id);
  const r = id ? await chargerReception(id) : null;
  return { title: r ? `Fiche de réception ${r.commande.numeroCommande}` : "Fiche de réception" };
}

export default async function FicheReceptionPage({ params }: Props) {
  const { nom } = await sessionImpression(`/app/imprimer/reception/${params.id}`);
  const id = lireId(params.id);
  const r = id ? await chargerReception(id) : null;
  if (!r) notFound();
  const { commande: c, clientExistant, pieces } = r;
  const importee = c.origine === "IMPORT";
  const autresPieces = [...pieces.entries()].filter(([t]) => !(PIECES_RECEPTION as readonly string[]).includes(t));

  return (
    <DocumentImprime
      titre="Fiche de réception de commande"
      reference={c.numeroCommande}
      entreprise={await entreprise()}
      complement={<p>Réception du {dateFr(c.dateCommande)}</p>}
      imprimePar={nom}
    >
      <Section titre="Informations commande">
        <Ligne label="N° de commande" valeur={c.numeroCommande} mono />
        <Ligne
          label="Date de réception"
          valeur={importee ? dateFr(c.dateCommande) : `${dateFr(c.dateCommande)} — saisie le ${dateHeureFr(c.createdAt)}`}
        />
        <Ligne label="Canal de réception" valeur={val(c.canalReception)} />
        <Choix
          label="Type d'entrée"
          valeur={c.typeEntree === CAS_B ? "B" : "A"}
          options={[
            { value: "A", label: "Tracé fourni (cas A)" },
            { value: "B", label: "Modèle à convertir (cas B)" },
          ]}
        />
        <Ligne label="Facturation" valeur={c.avecFacture ? "Avec facture (TVA)" : "Sans facture (espèces)"} />
        {importee && <Ligne label="Origine" valeur="Commande importée" />}
      </Section>

      <Section titre="Informations client">
        <Ligne label="Nom / entreprise" valeur={val(c.client?.nom)} />
        <Ligne label="Téléphone" valeur={val(c.client?.telephone)} />
        <Ligne label="E-mail" valeur={val(c.client?.email)} />
        <Choix
          label="Client"
          valeur={c.client ? (clientExistant ? "existant" : "nouveau") : null}
          options={[
            { value: "nouveau", label: "Nouveau" },
            { value: "existant", label: "Existant" },
          ]}
        />
      </Section>

      <Section titre="Description de la demande">
        <Ligne label="Forme de découpe (nom du fichier)" valeur={val(c.nomFichier)} large />
        <Ligne label="Type de carton" valeur={val(c.typeCarton)} />
        <Ligne label="Type de machine" valeur={val(c.typeMachine)} />
        <Ligne label="Dimensions" valeur={dimensions(c)} />
        <Ligne label="Quantité" valeur={val(c.quantite)} />
        <Ligne label="Effet miroir" valeur={c.effetMiroir ? "Oui" : "Non"} />
        <Ligne label="Marge contour" valeur={val(c.largeurContourMm, " mm")} />
        <div className="sm:col-span-2 print:col-span-2">
          <dt className="text-xs text-muted-foreground">Pièces jointes</dt>
          <dd className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1">
            {PIECES_RECEPTION.map((t) => (
              <CaseFichier key={t} label={TYPE_FICHIER_LABELS[t]} nombre={pieces.get(t) ?? 0} />
            ))}
          </dd>
          {autresPieces.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              Autres fichiers au dossier :{" "}
              {autresPieces.map(([t, n]) => `${libelleTypeFichier(t)} (${n})`).join(" · ")}
            </p>
          )}
        </div>
        {c.observation ? (
          <Ligne label="Observations" valeur={c.observation} large />
        ) : (
          <CaseVide label="Observations" large />
        )}
      </Section>

      <Section titre="Validation de la réception">
        <div>
          <Choix
            label="Accusé de réception envoyé"
            valeur={c.accuseEnvoyeLe ? "oui" : "non"}
            options={[
              { value: "oui", label: "Oui" },
              { value: "non", label: "Non" },
            ]}
          />
          {c.accuseEnvoyeLe && (
            <p className="mt-0.5 text-xs">
              Le {dateHeureFr(c.accuseEnvoyeLe)}
              {c.accuseCanal ? ` — ${c.accuseCanal}` : ""}
            </p>
          )}
        </div>
      </Section>

      <Signatures
        titre="Reçu par"
        cases={[{ label: "Reçu par (administration)", nom: c.recuPar || c.saisiPar, indication: "Nom + signature" }]}
      />
    </DocumentImprime>
  );
}

/** Pièce jointe cochée si au moins un fichier de ce type est au dossier. */
function CaseFichier({ label, nombre }: { label: string; nombre: number }) {
  return (
    <span className={nombre > 0 ? "inline-flex items-center gap-1.5 font-semibold" : "inline-flex items-center gap-1.5 text-muted-foreground"}>
      <Coche cochee={nombre > 0} />
      {label}
      {nombre > 1 ? ` (${nombre})` : ""}
    </span>
  );
}
