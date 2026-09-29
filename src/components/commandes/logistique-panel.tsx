"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Factory, Truck } from "lucide-react";
import { formatDate } from "@/lib/utils";
import { RESULTAT_TENTATIVE_LABELS, type ResultatTentative, type TentativeDTO } from "@/lib/documents";
import { LienImpression, cheminImpression } from "@/components/impression/lien-impression";
import { formatDateHeure } from "./devis-panel";
import { MODE_RECEPTION_LABELS } from "./documents-panel";

/** Champs de la commande (GET /api/commandes/[id], snake_case) affichés dans le bloc. */
export interface CommandePourLogistique {
  id: number;
  /** Fin de production déclarée (étape 6) : fiche de fin de production imprimable. */
  date_fin_production?: string | null;
  type_lame?: string | null;
  matiere_support?: string | null;
  delai_production_j?: number | null;
  nb_reprises?: number | null;
  client_informe_anomalie_le?: string | null;
  emplacement_stockage?: string | null;
  mode_reception: string | null;
  adresse_livraison: string | null;
  creneau_retrait?: string | null;
  livreur_nom: string | null;
  creneau_livraison?: string | null;
  consignes_livraison?: string | null;
  date_expedition: string | null;
  recu_par_nom: string | null;
  bl_signe_le?: string | null;
  preuve_livraison?: string | null;
}

const RESULTAT_BADGE: Record<ResultatTentative, "success" | "danger"> = {
  LIVREE: "success",
  ECHEC: "danger",
};

/** Bloc « Production & logistique » : saisies des étapes 5 à 10 + tentatives de livraison. */
export function LogistiquePanel({
  commande: c,
  tentatives,
}: {
  commande: CommandePourLogistique;
  /** null tant que le chargement n'est pas terminé. */
  tentatives: TentativeDTO[] | null;
}) {
  const nbReprises = Number(c.nb_reprises ?? 0);
  const livraison = c.mode_reception === "LIVRAISON";
  const retrait = c.mode_reception === "RETRAIT";
  const aTentatives = (tentatives?.length ?? 0) > 0;

  return (
    <Card className="cmyk-border-top">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Factory className="h-5 w-5" />
            Production &amp; logistique
          </CardTitle>
          {c.date_fin_production && (
            <LienImpression href={cheminImpression.finProduction(c.id)} titre="Imprimer la fiche de fin de production">
              Fiche de fin de production
            </LienImpression>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <Bloc titre="Production">
          <Info label="Type de lame" valeur={c.type_lame} />
          <Info label="Matière support" valeur={c.matiere_support} />
          <Info label="Délai de production" valeur={c.delai_production_j != null ? `${c.delai_production_j} jours` : null} />
          <div>
            <dt className="text-xs text-muted-foreground">Reprises</dt>
            <dd>
              {nbReprises > 0 ? <Badge variant="warning">{nbReprises}</Badge> : "Aucune"}
            </dd>
          </div>
          {(nbReprises > 0 || c.client_informe_anomalie_le) && (
            <Info
              label="Client informé de l'anomalie le"
              valeur={c.client_informe_anomalie_le ? formatDate(c.client_informe_anomalie_le) : "Non"}
            />
          )}
        </Bloc>

        <Bloc titre="Stockage et réception">
          <Info label="Emplacement de stockage" valeur={c.emplacement_stockage} />
          <Info label="Mode de réception" valeur={c.mode_reception ? MODE_RECEPTION_LABELS[c.mode_reception] ?? c.mode_reception : null} />
          {!livraison && <Info label="Créneau de retrait" valeur={c.creneau_retrait} />}
          {!retrait && <Info label="Adresse de livraison" valeur={c.adresse_livraison} large />}
          <Info label="Reçu par" valeur={c.recu_par_nom} />
          <Info label="BL signé le" valeur={c.bl_signe_le ? formatDate(c.bl_signe_le) : null} />
        </Bloc>

        {(!retrait || aTentatives) && (
          <Bloc titre="Livraison">
            <Info label="Livreur" valeur={c.livreur_nom} />
            <Info label="Créneau" valeur={c.creneau_livraison} />
            <Info label="Remis au livreur le" valeur={c.date_expedition ? formatDate(c.date_expedition) : null} />
            <Info label="Consignes" valeur={c.consignes_livraison} large />
            {c.preuve_livraison && <Info label="Preuve de livraison" valeur={c.preuve_livraison} large />}
          </Bloc>
        )}

        {(!retrait || aTentatives) && (
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Truck className="h-3.5 w-3.5" />
              Tentatives de livraison{tentatives ? ` (${tentatives.length})` : ""}
            </p>
            {tentatives === null ? (
              <p className="text-xs text-muted-foreground">Chargement…</p>
            ) : tentatives.length === 0 ? (
              <p className="text-xs text-muted-foreground">Aucune remise au livreur pour le moment.</p>
            ) : (
              <ol className="space-y-2">
                {tentatives.map((t, i) => (
                  <li key={t.id} className="rounded-md border p-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-xs text-muted-foreground">#{tentatives.length - i}</span>
                      <span className="font-medium">{t.livreurNom}</span>
                      {t.resultat ? (
                        <Badge variant={RESULTAT_BADGE[t.resultat] ?? "neutral"}>
                          {RESULTAT_TENTATIVE_LABELS[t.resultat] ?? t.resultat}
                        </Badge>
                      ) : (
                        <Badge variant="default">En cours</Badge>
                      )}
                    </div>
                    <dl className="mt-1 grid gap-x-4 gap-y-0.5 text-xs text-muted-foreground sm:grid-cols-2">
                      <div>
                        Prise en charge : <span className="text-foreground">{formatDateHeure(t.priseEnChargeLe)}</span>
                      </div>
                      {t.creneau && (
                        <div>
                          Créneau : <span className="text-foreground">{t.creneau}</span>
                        </div>
                      )}
                      {t.resultatLe && (
                        <div>
                          {t.resultat === "ECHEC" ? "Échec le" : "Livrée le"} :{" "}
                          <span className="text-foreground">{formatDateHeure(t.resultatLe)}</span>
                        </div>
                      )}
                      {t.recuParNom && (
                        <div>
                          Reçu par : <span className="text-foreground">{t.recuParNom}</span>
                        </div>
                      )}
                      {t.motif && (
                        <div className="sm:col-span-2">
                          Motif : <span className="text-foreground">{t.motif}</span>
                        </div>
                      )}
                      {t.consignes && (
                        <div className="sm:col-span-2">
                          Consignes : <span className="whitespace-pre-line text-foreground">{t.consignes}</span>
                        </div>
                      )}
                      {t.saisiPar && <div className="sm:col-span-2">Saisi par {t.saisiPar}</div>}
                    </dl>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Bloc({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{titre}</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">{children}</dl>
    </div>
  );
}

function Info({ label, valeur, large }: { label: string; valeur: string | null | undefined; large?: boolean }) {
  return (
    <div className={large ? "col-span-2" : undefined}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-line break-words">{valeur || "—"}</dd>
    </div>
  );
}
