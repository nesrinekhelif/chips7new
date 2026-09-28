import {
  Card, CardContent, CardHeader, CardTitle, CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Package, FileText, Wallet, BarChart3, BookOpen, ArrowRight,
} from "lucide-react";
import {
  ACTIONS, ETAPES, ROLE_LABELS, STATUTS_COMMANDE, STATUT_INFO, type Phase,
} from "@/lib/workflow";

// Page générée depuis lib/workflow : elle reste conforme à ce que l'application applique.

const PHASE_COULEUR: Record<Phase, string> = {
  Commerciale: "border-l-blue-500",
  Technique: "border-l-teal-500",
  Production: "border-l-green-600",
  Logistique: "border-l-amber-500",
  Clôture: "border-l-orange-600",
};

const PARALLELLES = [
  {
    titre: "Devis",
    icone: FileText,
    description: "Workflow devis: En attente -> validé par gérant -> transmis au client -> converti en commande (Confirmée) / refusé",
  },
  {
    titre: "Finances",
    icone: Wallet,
    description: "Versements (FIFO), avoirs, remboursements. Balance âgée (0-30j, 31-60j, 61-90j, >90j). Export CSV.",
  },
  {
    titre: "Business Analyse",
    icone: BarChart3,
    description: "KPIs, évolution mensuelle, prévision CA (régression linéaire), concentration clients, cycles, délais.",
  },
  {
    titre: "Mise à jour",
    icone: Package,
    description: "Import du fichier Situation Excel (.xlsx) - Mode UPSERT. Les commandes importées arrivent Livrées ou Clôturées.",
  },
];

export default function ProcessusPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Processus</h1>
        <p className="text-sm text-muted-foreground">
          Procédure de gestion des commandes CHIP7-PROC-CMD-001 — 11 étapes, 5 phases
        </p>
      </div>

      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle>Principe directeur</CardTitle>
          <CardDescription>
            Aucune commande ne circule sans document associé. Une commande n'avance que par les
            actions de la procédure : chaque action vérifie ses conditions et le rôle de l'utilisateur,
            puis est tracée dans l'historique.
          </CardDescription>
        </CardHeader>
      </Card>

      {/* Étapes */}
      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle>Procédure détaillée</CardTitle>
          <CardDescription>Actions disponibles à chaque étape, rôles autorisés et statut atteint</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {ETAPES.map((etape) => {
            const actions = ACTIONS.filter((a) => a.etape === etape.num);
            return (
              <div key={etape.num} className={`rounded-md border-l-4 ${PHASE_COULEUR[etape.phase]} bg-muted/30 p-4`}>
                <div className="mb-2 flex flex-wrap items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                    {etape.num}
                  </span>
                  <h3 className="font-semibold">{etape.titre}</h3>
                  <Badge variant="neutral">Phase {etape.phase.toLowerCase()}</Badge>
                  <span className="text-xs text-muted-foreground">
                    Responsable : {etape.roles.map((r) => ROLE_LABELS[r]).join(", ")}
                  </span>
                </div>
                <ul className="space-y-1.5 text-sm">
                  {actions.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-start gap-2">
                      <span className="mt-0.5 text-primary">•</span>
                      <span className="font-medium">{a.label}</span>
                      {a.vers && (
                        <span className="flex items-center gap-1 text-xs">
                          <ArrowRight className="h-3 w-3" />
                          <Badge className={STATUT_INFO[a.vers].badge}>{a.vers}</Badge>
                        </span>
                      )}
                      <span className="text-muted-foreground">— {a.description}</span>
                      <span className="text-xs text-muted-foreground">
                        ({a.roles.map((r) => ROLE_LABELS[r]).join(", ")})
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Glossaire des statuts */}
      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle>Glossaire des statuts de commande</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 md:grid-cols-2">
            {STATUTS_COMMANDE.map((s) => (
              <div key={s} className="flex items-start gap-3 text-sm">
                <Badge className={`${STATUT_INFO[s].badge} shrink-0`}>{s}</Badge>
                <span className="text-muted-foreground">{STATUT_INFO[s].description}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Modules parallèles */}
      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle>Modules parallèles</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid md:grid-cols-2 gap-4">
            {PARALLELLES.map((mod) => {
              const Icon = mod.icone;
              return (
                <div key={mod.titre} className="rounded-md border p-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary shrink-0">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold mb-1">{mod.titre}</h3>
                      <p className="text-sm text-muted-foreground">{mod.description}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Bonnes pratiques */}
      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" />
            Bonnes pratiques
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="grid md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <h4 className="font-semibold">Réception et références</h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• Enregistrer la demande le jour même, avec le canal (Email / WhatsApp)</li>
                <li>• Indiquer le cas : tracé fourni (A) ou modèle à convertir (B)</li>
                <li>• Le numéro interne est automatique ; la référence commande est attribuée par le service technique</li>
                <li>• Accuser réception au client avec le numéro de commande</li>
              </ul>
            </div>
            <div className="space-y-2">
              <h4 className="font-semibold">Facture et TVA</h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• Commande « avec facture » : montants HT, TVA et TTC</li>
                <li>• Client qui paie en espèces : sans facture, donc sans TVA</li>
                <li>• Une fois le devis validé, seul le gérant peut modifier le montant</li>
              </ul>
            </div>
            <div className="space-y-2">
              <h4 className="font-semibold">Gestion financière</h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• Les versements suivent le principe FIFO (plus ancienne commande d'abord)</li>
                <li>• Les affectations ne sont jamais supprimées, seulement « retirées »</li>
                <li>• Un avoir nécessite obligatoirement un motif</li>
              </ul>
            </div>
            <div className="space-y-2">
              <h4 className="font-semibold">Règle d'or de clôture</h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• Bon de livraison signé</li>
                <li>• Tracé archivé (référence + fichier)</li>
                <li>• Solde encaissé — sinon la commande reste « en cours »</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
