import { getServerSession } from "next-auth";
import { authOptions, droits } from "@/lib/auth";
import { db } from "@/lib/db";
import { voitMontants } from "@/lib/rbac";
import { encours } from "@/lib/finances";
import { getParametres } from "@/lib/parametres";
import { DEVIS, echeances } from "@/lib/devis";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Package,
  TrendingUp,
  Wallet,
  Clock,
  FileWarning,
  FileText,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Users,
  Send,
  CalendarX,
} from "lucide-react";
import { formatDA, formatNumber, formatDate, STATUT_BADGE } from "@/lib/utils";
import Link from "next/link";
import { STATUTS, STATUTS_DUS, STATUTS_NON_CLOTURES, STATUTS_SORTIS } from "@/lib/workflow";

const STATUTS_LIVREES = [STATUTS.LIVREE, STATUTS.CLOTUREE];

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const [
    totalCommandes,
    commandesEnCours,
    caResult,
    enc,
    statsStatut,
    topClients,
    dernieres,
    aDonnerPrix,
    fichiersManquants,
    devisAEmettre,
    alertesDelai,
    dureeMoyenne,
    devisValides,
    devisEnvoyes,
    parametres,
  ] = await Promise.all([
    db.commande.count(),
    db.commande.count({ where: { statut: { in: STATUTS_NON_CLOTURES } } }),
    // CA : commandes confirmées et non annulées
    db.commande.aggregate({ where: { statut: { in: STATUTS_DUS } }, _sum: { prixChip7: true } }),
    encours(),
    db.commande.groupBy({ by: ["statut"], _count: true }),
    db.$queryRaw`
      SELECT cl.nom, COUNT(c.id) as "nbCommandes", COALESCE(SUM(c.prix_chip7), 0) as total
      FROM commandes c JOIN clients cl ON c.client_id = cl.id
      WHERE c.statut = ANY(${STATUTS_DUS}::text[])
      GROUP BY cl.id ORDER BY total DESC LIMIT 10
    `,
    db.$queryRaw`
      SELECT c.*, cl.nom as "clientNom"
      FROM commandes c LEFT JOIN clients cl ON c.client_id = cl.id
      ORDER BY c.created_at DESC LIMIT 10
    `,
    db.commande.count({
      where: { statut: { notIn: STATUTS_SORTIS }, prixChip7: { lte: 0 } },
    }),
    db.commande.count({
      where: { statut: { notIn: STATUTS_SORTIS }, fichierRecu: false },
    }),
    db.commande.count({
      where: {
        statut: { notIn: STATUTS_SORTIS },
        prixChip7: { gt: 0 },
        devis: { none: {} },
      },
    }),
    db.$queryRaw<any[]>`
      SELECT c.id, c.numero_commande as "numeroCommande", c.nom_fichier as "nomFichier",
             c.date_commande as "dateCommande", c.delai_enlevement_j as "delaiEnlevementJ",
             cl.nom as "clientNom"
      FROM commandes c LEFT JOIN clients cl ON c.client_id = cl.id
      WHERE c.statut <> ALL(${STATUTS_SORTIS}::text[]) AND c.delai_enlevement_j > 0
        AND (CURRENT_DATE - c.date_commande::date) > c.delai_enlevement_j
      ORDER BY (CURRENT_DATE - c.date_commande::date - c.delai_enlevement_j) DESC
    `,
    db.$queryRaw<{ duree: unknown }[]>`
      SELECT AVG(COALESCE(date_livraison, date_logistique, date_recuperation, date_production)::date
               - date_commande::date) as duree
      FROM commandes WHERE statut = ANY(${STATUTS_LIVREES}::text[]) AND date_commande IS NOT NULL
    `,
    // Devis validés par le gérant, pas encore envoyés (commande « Reçue ») : délai d'envoi à surveiller
    db.devis.findMany({
      where: { statut: DEVIS.VALIDE, dateValidationGerant: { not: null }, commande: { is: { statut: STATUTS.RECUE } } },
      select: {
        id: true,
        numeroDevis: true,
        dateValidationGerant: true,
        validiteJ: true,
        commande: { select: { id: true, numeroCommande: true, client: { select: { nom: true } } } },
      },
    }),
    // Devis envoyés en attente de réponse (commande « Devis envoyé ») : validité à surveiller
    db.devis.findMany({
      where: { statut: DEVIS.ENVOYE, dateReceptionClient: { not: null }, commande: { is: { statut: STATUTS.DEVIS_ENVOYE } } },
      select: {
        id: true,
        numeroDevis: true,
        dateReceptionClient: true,
        validiteJ: true,
        commande: { select: { id: true, numeroCommande: true, client: { select: { nom: true } } } },
      },
    }),
    getParametres(),
  ]);

  const session = await getServerSession(authOptions);
  const voit = !!session && voitMontants({ ...droits(session), droits: session.user.droits });
  const ca = Number(caResult._sum.prixChip7 ?? 0);
  const enAttente = enc.creances;
  const debiteurs = voit ? enc.clients.filter((l) => l.balance > 0.004) : [];
  const duree = dureeMoyenne[0]?.duree ? Math.round(Number(dureeMoyenne[0].duree)) : null;

  // Échéances des devis : validation gérant + délai d'envoi (h) ; envoi + validité (j)
  const maintenant = new Date();
  const devisEnRetard = devisValides
    .map((d) => {
      const e = echeances(
        { dateValidationGerant: d.dateValidationGerant, dateEnvoi: null, validiteJ: d.validiteJ, delaiEnvoiDevisH: parametres.delaiEnvoiDevisH, statut: DEVIS.VALIDE },
        maintenant
      );
      return { ...d, retard: e.envoiEnRetard, echeance: e.envoyerAvant };
    })
    .filter((d) => d.retard)
    .sort((a, b) => (a.echeance?.getTime() ?? 0) - (b.echeance?.getTime() ?? 0));
  const devisExpires = devisEnvoyes
    .map((d) => {
      const e = echeances(
        { dateValidationGerant: null, dateEnvoi: d.dateReceptionClient, validiteJ: d.validiteJ, delaiEnvoiDevisH: parametres.delaiEnvoiDevisH, statut: DEVIS.ENVOYE },
        maintenant
      );
      return { ...d, expire: e.expire, echeance: e.valableJusquau };
    })
    .filter((d) => d.expire)
    .sort((a, b) => (a.echeance?.getTime() ?? 0) - (b.echeance?.getTime() ?? 0));

  const clientsDebiteurs = new Set(
    enc.clients.filter((l) => l.balance > 0.004).map((l) => l.id)
  );

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Tableau de bord</h1>
          <p className="text-sm text-muted-foreground">
            Vue d'ensemble de l'activité
          </p>
        </div>
        <Link href="/app/devis/nouveau">
          <Button>
            Nouveau devis
            <ArrowRight className="h-4 w-4" />
          </Button>
        </Link>
      </div>

      {/* KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="cmyk-border-top">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Commandes totales</p>
                <p className="mt-1 text-2xl font-bold">{formatNumber(totalCommandes)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatNumber(commandesEnCours)} en cours
                </p>
              </div>
              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
                <Package className="h-6 w-6 text-primary" />
              </div>
            </div>
          </CardContent>
        </Card>

        {voit && (<>
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Chiffre d'affaires</p>
                <p className="mt-1 text-2xl font-bold">{formatDA(ca, 0)}</p>
                <p className="mt-1 text-xs text-muted-foreground">cumul</p>
              </div>
              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-tertiary/10">
                <TrendingUp className="h-6 w-6 text-tertiary" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Reste à encaisser</p>
                <p className="mt-1 text-2xl font-bold text-destructive">
                  {formatDA(enAttente, 0)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Taux recouvrement {formatNumber(enc.verse + enAttente > 0 ? Math.round((enc.verse / (enc.verse + enAttente)) * 100) : 100)}%
                </p>
              </div>
              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-destructive/10">
                <Wallet className="h-6 w-6 text-destructive" />
              </div>
            </div>
          </CardContent>
        </Card>
        </>)}

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Durée moyenne cycle</p>
                <p className="mt-1 text-2xl font-bold">
                  {duree !== null ? `${duree} j` : "—"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">commandes livrées</p>
              </div>
              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-secondary/10">
                <Clock className="h-6 w-6 text-secondary" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* To-do today */}
      <Card>
        <CardHeader>
          <CardTitle>À faire aujourd'hui</CardTitle>
          <CardDescription>Actions requises sur les commandes en cours</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <TodoCard
              icon={<FileWarning className="h-5 w-5" />}
              label="À chiffrer"
              count={aDonnerPrix}
              color="text-tertiary"
              bg="bg-tertiary/10"
              href="/app/commandes?filter=achiffrer"
            />
            <TodoCard
              icon={<Package className="h-5 w-5" />}
              label="Fichier manquant"
              count={fichiersManquants}
              color="text-secondary"
              bg="bg-secondary/10"
              href="/app/commandes?filter=fichier"
            />
            <TodoCard
              icon={<FileText className="h-5 w-5" />}
              label="Devis à émettre"
              count={devisAEmettre}
              color="text-primary"
              bg="bg-primary/10"
              href="/app/devis"
            />
            <TodoCard
              icon={<Send className="h-5 w-5" />}
              label="Devis à envoyer (délai dépassé)"
              count={devisEnRetard.length}
              color="text-destructive"
              bg="bg-destructive/10"
              href="/app/devis"
            />
            <TodoCard
              icon={<CalendarX className="h-5 w-5" />}
              label="Devis expirés"
              count={devisExpires.length}
              color="text-amber-600"
              bg="bg-amber-500/10"
              href="/app/devis"
            />
            <TodoCard
              icon={<Wallet className="h-5 w-5" />}
              label="À relancer"
              count={enc.clients.filter((l) => l.balance > 0.004).length}
              color="text-destructive"
              bg="bg-destructive/10"
              href="/app/finances"
            />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Recent orders */}
        <Card>
          <CardHeader>
            <CardTitle>Dernières commandes</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {(dernieres as any[]).slice(0, 6).map((cmd) => (
                <div
                  key={cmd.id}
                  className="flex items-center justify-between rounded-lg border border-border p-3 transition-colors hover:bg-muted/50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{cmd.nom_fichier}</p>
                    <p className="text-xs text-muted-foreground">
                      {cmd.clientNom || "Sans client"} · {formatDate(cmd.date_commande)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge className={STATUT_BADGE[cmd.statut] || "badge-neutral"}>
                      {cmd.statut}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Alerts */}
        <Card>
          <CardHeader>
            <CardTitle>Alertes &amp; relances</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {(alertesDelai as any[]).slice(0, 5).map((a) => (
                <div
                  key={a.id}
                  className="flex items-center gap-3 rounded-lg border border-destructive/20 bg-destructive/5 p-3"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{a.numeroCommande}</p>
                    <p className="text-xs text-muted-foreground">
                      {a.clientNom} · délai {a.delaiEnlevementJ}j dépassé
                    </p>
                  </div>
                </div>
              ))}
              {devisEnRetard.slice(0, 5).map((d) => (
                <Link
                  key={`envoi-${d.id}`}
                  href={`/app/commandes/${d.commande?.id}`}
                  className="flex items-center gap-3 rounded-lg border border-destructive/20 bg-destructive/5 p-3 transition-colors hover:bg-destructive/10"
                >
                  <Send className="h-4 w-4 shrink-0 text-destructive" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{d.commande?.numeroCommande ?? d.numeroDevis}</p>
                    <p className="text-xs text-muted-foreground">
                      {d.commande?.client?.nom || "Sans client"} · devis à envoyer avant le {formatDate(d.echeance)}
                    </p>
                  </div>
                </Link>
              ))}
              {devisExpires.slice(0, 5).map((d) => (
                <Link
                  key={`expire-${d.id}`}
                  href={`/app/commandes/${d.commande?.id}`}
                  className="flex items-center gap-3 rounded-lg border border-amber-400/40 bg-amber-50 p-3 transition-colors hover:bg-amber-100"
                >
                  <CalendarX className="h-4 w-4 shrink-0 text-amber-600" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{d.commande?.numeroCommande ?? d.numeroDevis}</p>
                    <p className="text-xs text-muted-foreground">
                      {d.commande?.client?.nom || "Sans client"} · devis expiré le {formatDate(d.echeance)} — relancer ou renégocier
                    </p>
                  </div>
                </Link>
              ))}
              {debiteurs.slice(0, 5).map((c) => (
                <div
                  key={c.id}
                  className="flex items-center gap-3 rounded-lg border border-border p-3"
                >
                  <Wallet className="h-4 w-4 shrink-0 text-destructive" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{c.nom}</p>
                    <p className="text-xs text-muted-foreground">
                      {c.nbOuvertes} commande(s) impayée(s)
                    </p>
                  </div>
                  <Badge variant="danger">{formatDA(c.balance, 0)}</Badge>
                </div>
              ))}
              {alertesDelai.length === 0 && devisEnRetard.length === 0 && devisExpires.length === 0 && debiteurs.length === 0 && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 text-green-600" />
                  Aucune alerte — tout est sous contrôle.
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Top clients */}
      {voit && (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Top clients
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {(topClients as any[]).slice(0, 5).map((c, i) => (
              <div
                key={i}
                className="rounded-lg border border-border p-4 text-center"
              >
                <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                  {i + 1}
                </div>
                <p className="truncate text-sm font-medium">{c.nom}</p>
                <p className="mt-1 text-lg font-bold">{formatDA(Number(c.total), 0)}</p>
                <p className="text-xs text-muted-foreground">{c.nbCommandes} commande(s)</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      )}
    </div>
  );
}

function TodoCard({
  icon,
  label,
  count,
  color,
  bg,
  href,
}: {
  icon: React.ReactNode;
  label: string;
  count: number;
  color: string;
  bg: string;
  href: string;
}) {
  return (
    <Link href={href}>
      <div className="flex items-center gap-3 rounded-lg border border-border p-4 transition-all hover:border-primary hover:shadow-level-1-hover">
        <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${bg} ${color}`}>
          {icon}
        </div>
        <div>
          <p className="text-2xl font-bold">{count}</p>
          <p className="text-xs text-muted-foreground">{label}</p>
        </div>
      </div>
    </Link>
  );
}
