// CHIP7 — Contenu des documents figés : ordre de production (§5.4), bon de livraison (§5.3), facture (lot 5).
// Rendu à partir des instantanés (`donnees`) ; partagé par la vue à l'écran (panneau Documents)
// et les pages d'impression (/app/imprimer/document, /app/imprimer/facture). Sans état.

import { formatDA } from "@/lib/utils";
import type { DonneesBL, DonneesOP } from "@/lib/documents";
import type { BonLivraisonDTO } from "@/lib/bons-livraison";
import { LIBELLE_ARRONDI, type DonneesFacture } from "@/lib/factures";
import { dateFr, dimensions, val } from "./format";
import { CaseVide, Choix, Ligne, Section, Signatures, TableauLignes, TitreSection, Total } from "./feuille";

export const MODE_RECEPTION_LABELS: Record<string, string> = {
  RETRAIT: "Retrait client",
  LIVRAISON: "Livraison par livreur",
};

const OPTIONS_MODE = Object.entries(MODE_RECEPTION_LABELS).map(([value, label]) => ({ value, label }));

// ─────────────────────────── Ordre de production (§5.4) ───────────────────────────

export function ContenuOP({ d, numero }: { d: Partial<DonneesOP>; numero: string }) {
  const m = d.metrages;
  return (
    <>
      <Section titre="Références">
        <Ligne label="N° ordre de production" valeur={d.numero ?? numero} mono />
        <Ligne label="N° commande lié" valeur={val(d.codeCommande)} mono />
        <Ligne label="Date de lancement" valeur={dateFr(d.dateLancement)} />
        <Ligne label="Lancé par" valeur={val(d.lancePar)} />
      </Section>

      <Section titre="Client">
        <Ligne label="Nom / raison sociale" valeur={val(d.client?.nom)} />
        <Ligne label="Téléphone" valeur={val(d.client?.telephone)} />
      </Section>

      <Section titre="Spécifications de production">
        <Ligne label="Désignation" valeur={`Forme de découpe — ${val(d.designation)}`} large />
        <Ligne label="Tracé technique (fichier machine)" valeur={val(d.fichierMachine)} large mono />
        <Ligne label="Dimensions" valeur={dimensions(d.dimensions)} />
        <Ligne label="Quantité" valeur={val(d.quantite)} />
        <Ligne label="Type de lame" valeur={val(d.typeLame)} />
        <Ligne label="Matière support" valeur={val(d.matiereSupport)} />
        <Ligne label="Type de machine" valeur={val(d.typeMachine)} />
        <Ligne label="Type de carton" valeur={val(d.typeCarton)} />
        <Ligne label="Effet miroir" valeur={d.effetMiroir ? "Oui" : "Non"} />
        <Ligne label="Largeur contour" valeur={val(d.largeurContourMm, " mm")} />
        <Ligne label="Délai de production" valeur={val(d.delaiProductionJ, " jours")} />
        <Ligne label="Type d'entrée" valeur={d.casB ? "Cas B — modèle converti" : "Cas A — tracé fourni"} />
        <div className="col-span-full">
          <p className="mb-1 text-xs text-muted-foreground">Métrages</p>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded border bg-border text-xs sm:grid-cols-5 print:grid-cols-5 print:gap-0 print:rounded-none print:border-black/60 print:bg-transparent">
            {[
              ["Coupant", m?.coupantMm],
              ["Rainant", m?.rainantMm],
              ["Perforant", m?.perforantMm],
              ["Mousse noire", m?.mousseNoireMm],
              ["Mousse", m?.mousseMm],
            ].map(([l, v]) => (
              <div key={String(l)} className="bg-card p-2 print:border-r print:border-black/30 print:last:border-r-0">
                <p className="text-muted-foreground">{l}</p>
                <p className="font-mono">{val(v as number | undefined, " mm")}</p>
              </div>
            ))}
          </div>
        </div>
        {d.observation && <Ligne label="Observation" valeur={d.observation} large />}
      </Section>

      <Section titre="Suivi (à compléter par l'atelier)">
        <Ligne label="Début de production" valeur={dateFr(d.dateLancement)} />
        <CaseVide label="Fin de production" indication="JJ/MM/AAAA" />
        <CaseVide label="Contrôle qualité validé" indication="Oui / Non — Par :" />
        <CaseVide label="Transfert à l'administration effectué" indication="Oui / Non — Date :" />
      </Section>

      <Signatures
        cases={[
          { label: "Émis par (service technique)", nom: d.lancePar ?? null },
          { label: "Reçu par (atelier)", nom: null },
        ]}
      />
    </>
  );
}

// ─────────────────────────── Bon de livraison (§5.3) ───────────────────────────

export function ContenuBL({ d, numero }: { d: Partial<DonneesBL>; numero: string }) {
  const mode = d.modeReception ?? null;
  const adresse = d.adresseLivraison || d.client?.adresse || null;
  return (
    <>
      <Section titre="Références">
        <Ligne label="N° bon de livraison" valeur={d.numero ?? numero} mono />
        <Ligne label="N° commande lié" valeur={val(d.codeCommande)} mono />
        <Ligne label="N° devis lié" valeur={val(d.numeroDevis)} mono />
        <Ligne label="Date de sortie" valeur={dateFr(d.dateEmission)} />
        <Ligne label="Émis par" valeur={val(d.emisPar)} />
      </Section>

      <Section titre="Client">
        <Ligne label="Nom / raison sociale" valeur={val(d.client?.nom)} />
        <Ligne label="Téléphone" valeur={val(d.client?.telephone)} />
        <Ligne label={mode === "LIVRAISON" ? "Adresse de livraison" : "Adresse"} valeur={val(adresse)} large />
      </Section>

      <Section titre="Produit livré">
        <Ligne label="Désignation" valeur={`Forme de découpe — ${val(d.designation)}`} large />
        <Ligne label="Identification de la forme" valeur={`N° gravé / étiqueté : ${val(d.identification)}`} mono />
        <Ligne label="Quantité" valeur={val(d.quantite)} />
      </Section>

      <Section titre="Mode de réception">
        {/* Retrait client : cases laissées vides, cochées à la main au moment de la remise */}
        <Choix label="Mode" options={OPTIONS_MODE} valeur={mode === "RETRAIT" ? null : mode} large />
        <CaseVide label="Livreur (si livraison)" indication="Nom / entreprise :" large />
      </Section>

      <Signatures
        titre="Réception"
        cases={[
          { label: "Reçu par (nom)", nom: null },
          { label: "Signature", nom: null },
          { label: "Date de réception", nom: null, indication: "JJ/MM/AAAA" },
        ]}
      />
    </>
  );
}

// ─────────────────────────── Bon de livraison groupé ───────────────────────────

/** Bon regroupant une ou plusieurs commandes d'un client (lib/bons-livraison) : une ligne par forme livrée. */
export function ContenuBonLivraison({
  b,
  client,
}: {
  b: BonLivraisonDTO;
  client: { nom: string | null; adresse: string | null; telephone: string | null } | null;
}) {
  const adresse = b.adresseLivraison || client?.adresse || null;
  return (
    <>
      <Section titre="Références">
        <Ligne label="N° bon de livraison" valeur={b.numero} mono />
        <Ligne label="Date de sortie" valeur={dateFr(b.emisLe)} />
        <Ligne label="Commandes" valeur={b.lignes.map((l) => l.numeroCommande).join(", ") || "—"} mono />
        <Ligne label="Émis par" valeur={val(b.emisPar)} />
      </Section>

      <Section titre="Client">
        <Ligne label="Nom / raison sociale" valeur={val(client?.nom)} />
        <Ligne label="Téléphone" valeur={val(client?.telephone)} />
        <Ligne label={b.modeReception === "LIVRAISON" ? "Adresse de livraison" : "Adresse"} valeur={val(adresse)} large />
      </Section>

      <section className="break-inside-avoid">
        <TitreSection>Produits livrés</TitreSection>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground print:border-black">
              <th className="py-1.5 pr-2 font-medium">N° commande (gravé / étiqueté)</th>
              <th className="px-2 py-1.5 font-medium">Désignation</th>
              <th className="py-1.5 pl-2 text-right font-medium">Quantité</th>
            </tr>
          </thead>
          <tbody>
            {b.lignes.map((l) => (
              <tr key={l.documentId} className="break-inside-avoid border-b last:border-0 print:border-black/30">
                <td className="py-1.5 pr-2 font-mono text-xs">{l.numeroCommande}</td>
                <td className="px-2 py-1.5">Forme de découpe — {l.designation}</td>
                <td className="py-1.5 pl-2 text-right font-mono text-xs">{l.quantite}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <Section titre="Mode de réception">
        {/* Retrait client : cases laissées vides, cochées à la main au moment de la remise */}
        <Choix label="Mode" options={OPTIONS_MODE} valeur={b.modeReception === "RETRAIT" ? null : b.modeReception} large />
        {b.livreurNom ? (
          <Ligne label="Livreur" valeur={b.livreurNom} large />
        ) : (
          <CaseVide label="Livreur (si livraison)" indication="Nom / entreprise :" large />
        )}
        {b.observation && <Ligne label="Observation" valeur={b.observation} large />}
      </Section>

      <Signatures
        titre="Réception"
        cases={[
          { label: "Reçu par (nom)", nom: null },
          { label: "Signature", nom: null },
          { label: "Date de réception", nom: null, indication: "JJ/MM/AAAA" },
        ]}
      />
    </>
  );
}

// ─────────────────────────── Facture (lot 5) ───────────────────────────

/** Coordonnées de l'entreprise (Parametres ou instantané de facture). */
export type Entreprise = DonneesFacture["entreprise"];

/** Bloc coordonnées de l'entreprise (en-tête des documents). */
export function CoordonneesEntreprise({ e, devise }: { e: Partial<Entreprise> | null | undefined; devise?: string | null }) {
  return (
    <div className="min-w-0 text-sm">
      <p className="text-base font-bold">{e?.raisonSociale || "CHIP7 SYSTEMS"}</p>
      {e?.adresse && <p className="whitespace-pre-line text-muted-foreground">{e.adresse}</p>}
      {(e?.telephone || e?.email) && (
        <p className="text-muted-foreground">{[e?.telephone && `Tél. ${e.telephone}`, e?.email].filter(Boolean).join(" · ")}</p>
      )}
      {e?.identifiantFiscal && <p className="text-xs text-muted-foreground">Identifiant fiscal : {e.identifiantFiscal}</p>}
      {devise && devise !== "DA" && <p className="text-xs text-muted-foreground">Devise : {devise}</p>}
    </div>
  );
}

/**
 * Facture à partir de l'instantané. `entete` : coordonnées + titre (vue à l'écran) ;
 * à l'impression, l'en-tête commun du document les affiche déjà.
 */
export function ContenuFacture({
  d,
  numero,
  annulee = false,
  entete = true,
}: {
  d: Partial<DonneesFacture>;
  numero: string;
  annulee?: boolean;
  entete?: boolean;
}) {
  // Prix unitaires HT, coefficient du devis déjà appliqué (lib/factures `lignesFacture`)
  const lignes = Array.isArray(d.lignes) ? d.lignes : [];

  return (
    <div className="relative space-y-4">
      {annulee && (
        <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="-rotate-12 select-none rounded border-4 border-destructive/40 px-4 py-1 text-4xl font-black uppercase tracking-widest text-destructive/30 sm:text-6xl">
            Annulée
          </span>
        </div>
      )}

      {entete && (
        <div className="flex flex-col gap-3 border-b-2 border-foreground/80 pb-3 sm:flex-row sm:items-start sm:justify-between">
          <CoordonneesEntreprise e={d.entreprise} devise={d.devise} />
          <div className="shrink-0 sm:text-right">
            <p className="text-lg font-bold uppercase tracking-wide">Facture</p>
            <p className="font-mono text-sm">N° {d.numero ?? numero}</p>
            <p className="text-sm text-muted-foreground">Date : {dateFr(d.dateEmission)}</p>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
        <Section titre="Client" colonnes={1}>
          <Ligne label="Nom / raison sociale" valeur={val(d.client?.nom)} />
          <Ligne label="Adresse" valeur={val(d.client?.adresse)} />
          <Ligne label="Téléphone" valeur={val(d.client?.telephone)} />
          {d.client?.email && <Ligne label="E-mail" valeur={d.client.email} />}
        </Section>
        <Section titre="Références" colonnes={1}>
          {!entete && <Ligne label="Date de facture" valeur={dateFr(d.dateEmission)} />}
          <Ligne label="N° commande" valeur={val(d.codeCommande)} mono />
          <Ligne label="N° devis" valeur={val(d.numeroDevis)} mono />
          <Ligne label="N° bon de livraison" valeur={val(d.numeroBL)} mono />
          <Ligne label="Émise par" valeur={val(d.emisPar)} />
        </Section>
      </div>

      <section>
        <TitreSection>{d.designation ? `Forme de découpe — ${d.designation}` : "Désignation"}</TitreSection>
        <TableauLignes lignes={lignes} attenuee={(l) => l === LIBELLE_ARRONDI} />
      </section>

      <div className="flex justify-end break-inside-avoid">
        <dl className="w-full max-w-xs space-y-1 text-sm">
          <Total label="Total HT" valeur={formatDA(d.montantHt)} />
          <Total label={`TVA (${d.tauxTva ?? 0} %)`} valeur={formatDA(d.montantTva)} />
          <Total label="Total TTC" valeur={formatDA(d.montantTtc)} fort />
        </dl>
      </div>

      {d.conditionsPaiement && (
        <section className="break-inside-avoid">
          <TitreSection>Conditions de paiement</TitreSection>
          <p className="whitespace-pre-line px-1 text-sm">{d.conditionsPaiement}</p>
        </section>
      )}
    </div>
  );
}
