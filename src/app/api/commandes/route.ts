import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { enregistrer } from "@/lib/finances";
import { Prisma } from "@prisma/client";
import { toPlain } from "@/lib/serialize";
import { CAS_B, STATUTS } from "@/lib/workflow";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  // Clés en snake_case : c'est ce que lisent les pages /commandes et /kanban
  const commandes = await db.$queryRaw<Array<Record<string, unknown>>>`
    SELECT c.*, cl.nom AS client_nom,
           (SELECT COUNT(*) FROM commande_fichiers f WHERE f.commande_id = c.id)::int AS nb_fichiers
    FROM commandes c
    LEFT JOIN clients cl ON c.client_id = cl.id
    ORDER BY c.date_commande DESC, c.id DESC
  `;

  return NextResponse.json(commandes.map(toPlain));
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const data = await req.json();
  if (!String(data.nomFichier ?? "").trim()) {
    return NextResponse.json({ error: "Le nom du fichier est obligatoire" }, { status: 400 });
  }

  // Generate unique numero
  const prefix = `CMD-${new Date().toISOString().slice(0, 7).replace("-", "")}`;
  const lastCmd = await db.$queryRaw<Array<{ max: number | null }>>`
    SELECT MAX((regexp_match(numero_commande, '(\\d{4})$'))[1]::INTEGER) as max
    FROM commandes WHERE numero_commande LIKE ${prefix + "-%"}
  `;
  const nextNum = `${prefix}-${String((lastCmd[0]?.max ?? 0) + 1).padStart(4, "0")}`;

  const prixChip7 = Number(data.prixChip7 ?? 0);
  const verse = Number(data.verse ?? 0);

  const commande = await db.commande.create({
    data: {
      clientId: data.clientId ?? null,
      numeroCommande: nextNum,
      nomFichier: String(data.nomFichier).trim(),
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
  });

  // Record initial versement if any
  if (verse > 0 && data.clientId) {
    try {
      await enregistrer(Number(data.clientId), verse, {
        source: "saisie",
        saisiPar: session.user?.name || undefined,
        note: "Versement à la création de la commande",
        affectations: [{ commandeId: commande.id, montant: verse }],
      });
    } catch (e: any) {
      return NextResponse.json(
        { error: e.message || "Erreur versement" },
        { status: 400 }
      );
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

  return NextResponse.json({ id: commande.id, numero: nextNum, message: "Commande créée" }, { status: 201 });
}
