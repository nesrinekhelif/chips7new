import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authOptions, droits } from "@/lib/auth";
import { jsonErreur, refusAcces } from "@/lib/api";
import { getServerSession } from "next-auth";
import { enregistrer } from "@/lib/finances";
import { MODES } from "@/lib/modes";
import { Prisma } from "@/generated/prisma/client";
import { toPlain } from "@/lib/serialize";
import { CAS_B, STATUTS } from "@/lib/workflow";
import { prochainNumero } from "@/lib/numerotation";
import { statutFinancier } from "@/lib/finance-statut";
import { champsManquants, messageManquants } from "@/lib/commande-obligatoires";
import { masquerMontants, voitMontants } from "@/lib/rbac";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  // Clés en snake_case : c'est ce que lisent les pages /commandes et /kanban
  const commandes = await db.$queryRaw<Array<Record<string, unknown>>>`
    SELECT c.*, cl.nom AS client_nom,
           (SELECT COUNT(*) FROM commande_fichiers f WHERE f.commande_id = c.id)::int AS nb_fichiers,
           EXISTS (SELECT 1 FROM factures fa WHERE fa.commande_id = c.id AND fa.annulee_le IS NULL) AS facture_active
    FROM commandes c
    LEFT JOIN clients cl ON c.client_id = cl.id
    ORDER BY c.date_commande DESC, c.id DESC
  `;

  const voit = voitMontants({ ...droits(session), droits: session.user.droits });
  // statut_financier : calculé (lib/finance-statut) ; montants retirés pour qui ne doit pas les voir
  return NextResponse.json(
    commandes.map((row) => {
      const c = toPlain(row);
      return masquerMontants({
        ...c,
        statut_financier: statutFinancier({
          statut: String(c.statut),
          prix: Number(c.prix_chip7),
          verse: Number(c.verse),
          reste: Number(c.reste_a_payer),
          avecFacture: Boolean(c.avec_facture),
          factureActive: Boolean(c.facture_active),
        }),
      }, voit);
    })
  );
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const data = await req.json();
  // Contrôlé avant l'attribution du numéro : un refus ne consomme pas de code commande
  const manquants = champsManquants(data);
  if (manquants.length > 0) {
    return NextResponse.json({ error: messageManquants(manquants), manquants }, { status: 400 });
  }

  // Toute commande a un client (champsManquants l'a contrôlé) : il doit exister
  const clientId = Number(data.clientId);
  if (!(await db.client.findUnique({ where: { id: clientId }, select: { id: true } }))) {
    return NextResponse.json({ error: "Client introuvable" }, { status: 400 });
  }

  const prixChip7 = Number(data.prixChip7 ?? 0);
  // Versement reçu avec la commande (choix Oui / Non obligatoire, montant et client contrôlés ci-dessus)
  const verse = data.versement === true ? Math.round(Number(data.verse) * 100) / 100 : 0;
  const modeVersement = String(data.modeVersement || "Espèces");
  if (verse > 0) {
    // Mêmes droits que l'enregistrement d'un versement depuis la fiche client
    const refus = refusAcces(droits(session), { roles: ["finance", "administration", "gerant"] });
    if (refus) return jsonErreur(403, `Versement : ${refus}`);
    if (!(MODES as readonly string[]).includes(modeVersement)) {
      return NextResponse.json({ error: `Mode de paiement inconnu : ${modeVersement}` }, { status: 400 });
    }
  }

  // Code commande (01545/26) attribué dans la même transaction que la création (non consommé en cas d'échec)
  const commande = await db.$transaction(async (tx) => tx.commande.create({
    data: {
      clientId,
      numeroCommande: await prochainNumero("CMD", tx),
      nomFichier: String(data.nomFichier ?? "").trim(),
      dateCommande: new Date(data.dateCommande || new Date()),
      // Toute commande entre par l'étape 1 ; elle avance ensuite par les actions de la procédure
      statut: STATUTS.RECUE,
      canalReception: data.canalReception || null,
      typeEntree: data.typeEntree === CAS_B ? CAS_B : "TRACE_FOURNI",
      avecFacture: Boolean(data.avecFacture ?? false),
      quantite: Math.max(1, Number(data.quantite) || 1),
      recuPar: session.user?.name || null,
      fichierRecu: Boolean(data.fichierRecu ?? false),
      saisiPar: data.saisiPar || session.user?.name || "Gérant",
      effetMiroir: Boolean(data.effetMiroir ?? false),
      largeurContourMm: Number(data.largeurContourMm ?? 0),
      typeCarton: data.typeCarton || null,
      typeMachine: data.typeMachine || null,
      longueurMm: data.longueurMm ? Number(data.longueurMm) : null,
      largeurMm: data.largeurMm ? Number(data.largeurMm) : null,
      surfaceM2: data.surfaceM2 ? Number(data.surfaceM2) : null,
      metrageCoupantMm: Number(data.metrageCoupantMm ?? 0),
      metrageRainantMm: Number(data.metrageRainantMm ?? 0),
      metragePerforantMm: Number(data.metragePerforantMm ?? 0),
      metrageMousseNoireMm: Number(data.metrageMousseNoireMm ?? 0),
      metrageMousseMm: Number(data.metrageMousseMm ?? 0),
      prixChip7: new Prisma.Decimal(prixChip7),
      prixPublic: new Prisma.Decimal(Number(data.prixPublic ?? 0)),
      resteAPayer: new Prisma.Decimal(prixChip7),
      observation: data.observation || null,
      delaiEnlevementJ: Number(data.delaiEnlevementJ ?? 0),
    },
  }));
  const nextNum = commande.numeroCommande;

  // Versement à la réception : rattaché à cette commande même si son prix n'est pas encore fixé
  // (il vient du devis ; le reste à payer se recalcule à la validation). Statut financier : « Acompte encaissé ».
  let numeroRecu: string | null = null;
  let avertissement: string | null = null;
  if (verse > 0) {
    try {
      const versementId = await enregistrer(clientId, verse, {
        source: "saisie",
        mode: modeVersement,
        saisiPar: session.user?.name || undefined,
        note: "Versement à la création de la commande",
        affectations: [{ commandeId: commande.id, montant: verse }],
        autoriserTropPercu: true,
      });
      numeroRecu =
        (await db.versement.findUnique({ where: { id: versementId }, select: { numeroRecu: true } }))?.numeroRecu ?? null;
    } catch (e: any) {
      // La commande existe déjà : ne pas la faire passer pour un échec (elle serait ressaisie en double)
      avertissement = `Commande créée, mais le versement n'a pas été enregistré : ${e.message || "erreur inconnue"}. Enregistrez-le depuis la fiche client.`;
    }
  }

  // Record history
  await db.historiqueStatut.create({
    data: {
      commandeId: commande.id,
      nouveauStatut: STATUTS.RECUE,
      action: "creation",
      par: session.user?.name || null,
      commentaire: `Commande reçue${commande.canalReception ? ` (${commande.canalReception})` : ""}`,
    },
  });

  return NextResponse.json(
    { id: commande.id, numero: nextNum, message: "Commande créée", verse, numeroRecu, avertissement },
    { status: 201 }
  );
}
