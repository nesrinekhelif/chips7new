import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authOptions, droits } from "@/lib/auth";
import { jsonErreur, refusAcces } from "@/lib/api";
import { getServerSession } from "next-auth";
import { Prisma } from "@prisma/client";
import * as XLSX from "xlsx";
import { STATUTS } from "@/lib/workflow";
import { lireCode, prochainNumero, reserverCode } from "@/lib/numerotation";

const MOIS_FR = [
  "JANVIER", "FEVRIER", "MARS", "AVRIL", "MAI", "JUIN",
  "JUILLET", "AOUT", "SEPTEMBRE", "OCTOBRE", "NOVEMBRE", "DECEMBRE",
];

interface ImportLigne {
  annee: number;
  date: string;
  nomClient: string;
  nomFichier: string;
  codeFichier: string;
  longueurMm: number;
  largeurMm: number;
  surfaceM2: number;
  metrageCoupantMm: number;
  metrageRainantMm: number;
  metragePerforantMm: number;
  metrageMousseNoireMm: number;
  metrageMousseMm: number;
  prixChip7: number;
  prixPublic: number;
  verse: number;
  reste: number;
  observation: string;
  delaiEnlevementJ: number;
  statut: string;
}

function toFloat(v: unknown): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number") return v;
  const s = String(v).trim().replace(/\s/g, "").replace(/\u00a0/g, "").replace(",", ".");
  if (!s) return 0;
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

function toInt(v: unknown): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number") return Math.floor(v);
  const s = String(v).trim();
  if (!s) return 0;
  const n = parseInt(s, 10);
  return isNaN(n) ? Math.floor(parseFloat(s) || 0) : n;
}

function cleanText(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

function excelDate(v: unknown): Date | null {
  if (v instanceof Date) return v;
  if (typeof v === "number") {
    // Excel serial date (days since 1899-12-30)
    const base = new Date(Date.UTC(1899, 11, 30));
    const dt = new Date(base.getTime() + v * 86400000);
    return dt;
  }
  if (typeof v === "string") {
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d;
  }
  return null;
}

function parseWorkbook(buffer: Buffer): ImportLigne[] {
  const wb = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const lignes: ImportLigne[] = [];

  for (const feuille of MOIS_FR) {
    if (!wb.SheetNames.includes(feuille)) continue;
    const ws = wb.Sheets[feuille];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, blankrows: false });

    for (let i = 0; i < rows.length; i++) {
      // Skip header rows (first 3 rows: index 0-2, data starts at row 4 = index 3)
      if (i < 3) continue;
      const row = rows[i];
      if (!row || row.length < 19) continue;

      const dt = excelDate(row[0]);
      if (!dt) continue;

      const nomFichier = cleanText(row[2]);
      if (!nomFichier) continue;

      const nomClient = cleanText(row[1]) || "INCONNU";
      const observation = cleanText(row[17]);
      let delai = toInt(row[18]);
      if (!delai && /^\d+$/.test(observation)) delai = parseInt(observation, 10);

      const prixChip7 = toFloat(row[13]);
      const prixPublic = toFloat(row[14]);
      let verse = toFloat(row[15]);
      let reste = toFloat(row[16]);
      if (reste <= 0 && prixChip7 > 0) reste = prixChip7 - verse;

      const obsLower = observation.toLowerCase();
      let statut: string;
      if (obsLower.includes("sold") || (!obsLower.includes("reste") && reste <= 0 && verse > 0)) {
        statut = STATUTS.CLOTUREE;
      } else {
        statut = STATUTS.LIVREE;
      }

      lignes.push({
        annee: dt.getFullYear(),
        date: dt.toISOString().split("T")[0],
        nomClient,
        nomFichier,
        codeFichier: cleanText(row[3]),
        longueurMm: toFloat(row[4]),
        largeurMm: toFloat(row[5]),
        surfaceM2: toFloat(row[6]),
        metrageCoupantMm: toFloat(row[7]),
        metrageRainantMm: toFloat(row[8]),
        metragePerforantMm: toFloat(row[9]),
        metrageMousseNoireMm: toFloat(row[10]),
        metrageMousseMm: toFloat(row[11]),
        prixChip7,
        prixPublic,
        verse,
        reste,
        observation,
        delaiEnlevementJ: delai,
        statut,
      });
    }
  }

  return lignes;
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });
  // L'import crée et met à jour des commandes, des clients et des versements en masse
  const refus = refusAcces(droits(session), { roles: ["gerant"], refus: "Import réservé au gérant" });
  if (refus) return jsonErreur(403, refus);

  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  if (!file) {
    return NextResponse.json({ error: "Aucun fichier fourni" }, { status: 400 });
  }

  if (!file.name.toLowerCase().endsWith(".xlsx")) {
    return NextResponse.json({ error: "Format non supporté : seul .xlsx est accepté" }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  let lignes: ImportLigne[];

  try {
    lignes = parseWorkbook(buffer);
  } catch (e: any) {
    return NextResponse.json(
      { error: `Erreur de lecture du fichier: ${e.message}` },
      { status: 400 }
    );
  }

  if (lignes.length === 0) {
    return NextResponse.json(
      { error: "Aucune ligne exploitable trouvée dans le fichier" },
      { status: 400 }
    );
  }

  // Determine reference year
  const yearCounts: Record<number, number> = {};
  for (const l of lignes) {
    yearCounts[l.annee] = (yearCounts[l.annee] || 0) + 1;
  }
  const anneeRef = Object.entries(yearCounts).sort((a, b) => b[1] - a[1])[0][0];

  let cree = 0;
  let maj = 0;
  let ignore = 0;
  let clientsCrees = 0;

  // Build client lookup (normalized name -> id)
  const allClients = await db.client.findMany({ select: { id: true, nom: true } });
  const refClients: Record<string, number> = {};
  for (const c of allClients) {
    refClients[c.nom.toUpperCase().trim()] = c.id;
  }

  // Build match pool: (date, filename) -> [ids]
  const allCommandes = await db.$queryRaw<
    Array<{ id: number; date_commande: Date; nom_fichier: string; origine: string }>
  >`SELECT id, date_commande, UPPER(TRIM(nom_fichier)) AS nom_fichier, origine FROM commandes ORDER BY id`;
  const matchPool: Record<string, number[]> = {};
  // Les commandes saisies dans l'application suivent la procédure : l'import ne touche pas leur statut
  const suiviesDansApp = new Set(allCommandes.filter((c) => c.origine !== "IMPORT").map((c) => c.id));
  for (const c of allCommandes) {
    const key = `${c.date_commande.toISOString().split("T")[0]}|${c.nom_fichier}`;
    if (!matchPool[key]) matchPool[key] = [];
    matchPool[key].push(c.id);
  }

  for (const ligne of lignes) {
    if (ligne.annee !== Number(anneeRef)) {
      ignore++;
      continue;
    }

    // Find or create client
    let clientId: number | null = null;
    if (ligne.nomClient) {
      const nomKey = ligne.nomClient.toUpperCase().trim();
      clientId = refClients[nomKey] ?? null;
      if (clientId === null) {
        const newClient = await db.client.create({ data: { nom: ligne.nomClient } });
        clientId = newClient.id;
        refClients[nomKey] = newClient.id;
        clientsCrees++;
      }
    }

    const key = `${ligne.date}|${ligne.nomFichier.toUpperCase()}`;
    const ids = matchPool[key];

    if (ids && ids.length > 0) {
      // UPDATE existing
      const cmdId = ids.shift()!;

      await db.commande.update({
        where: { id: cmdId },
        data: {
          clientId: clientId ?? undefined,
          codeFichier: ligne.codeFichier || null,
          longueurMm: ligne.longueurMm || null,
          largeurMm: ligne.largeurMm || null,
          surfaceM2: ligne.surfaceM2 || null,
          metrageCoupantMm: ligne.metrageCoupantMm,
          metrageRainantMm: ligne.metrageRainantMm,
          metragePerforantMm: ligne.metragePerforantMm,
          metrageMousseNoireMm: ligne.metrageMousseNoireMm,
          metrageMousseMm: ligne.metrageMousseMm,
          prixChip7: new Prisma.Decimal(ligne.prixChip7),
          prixPublic: new Prisma.Decimal(ligne.prixPublic),
          statut: suiviesDansApp.has(cmdId) ? undefined : ligne.statut,
          observation: ligne.observation || null,
          delaiEnlevementJ: ligne.delaiEnlevementJ,
        },
      });

      maj++;
    } else {
      // CREATE new
      // Le code du fichier (01545/26) devient le numéro de commande s'il est libre ; sinon numéro
      // attribué dans l'année de la commande importée, avec la création (tout ou rien)
      const cmd = await db.$transaction(async (tx) => {
        let numeroCommande: string;
        const code = lireCode(ligne.codeFichier) ? ligne.codeFichier.trim() : null;
        if (code && !(await tx.commande.findUnique({ where: { numeroCommande: code }, select: { id: true } }))) {
          await reserverCode("CMD", code, tx);
          numeroCommande = code;
        } else {
          numeroCommande = await prochainNumero("CMD", tx, new Date(ligne.annee, 0, 1));
        }
        return tx.commande.create({
        data: {
          clientId: clientId ?? null,
          numeroCommande,
          codeFichier: ligne.codeFichier || null,
          nomFichier: ligne.nomFichier,
          dateCommande: new Date(ligne.date),
          statut: ligne.statut,
          origine: "IMPORT",
          fichierRecu: true,
          saisiPar: "Import",
          longueurMm: ligne.longueurMm || null,
          largeurMm: ligne.largeurMm || null,
          surfaceM2: ligne.surfaceM2 || null,
          metrageCoupantMm: ligne.metrageCoupantMm,
          metrageRainantMm: ligne.metrageRainantMm,
          metragePerforantMm: ligne.metragePerforantMm,
          metrageMousseNoireMm: ligne.metrageMousseNoireMm,
          metrageMousseMm: ligne.metrageMousseMm,
          prixChip7: new Prisma.Decimal(ligne.prixChip7),
          prixPublic: new Prisma.Decimal(ligne.prixPublic),
          verse: new Prisma.Decimal(0),
          resteAPayer: new Prisma.Decimal(ligne.prixChip7 || 0),
          observation: ligne.observation || null,
          delaiEnlevementJ: ligne.delaiEnlevementJ,
        },
        });
      });

      if (!matchPool[key]) matchPool[key] = [];
      matchPool[key].push(cmd.id);
      cree++;
    }
  }

  // Log the import
  const log = await db.importLog.create({
    data: {
      nomFichier: file.name,
      nbCree: cree,
      nbMaj: maj,
      nbIgnore: ignore,
      anneeReference: Number(anneeRef),
      detail: `${cree} créées, ${maj} mises à jour, ${ignore} ignorées, ${clientsCrees} clients créés`,
    },
  });

  return NextResponse.json({
    logId: log.id,
    total: lignes.length,
    cree,
    maj,
    ignore,
    clientsCrees,
    annee: anneeRef,
    message: `Import terminé: ${cree} créées, ${maj} mises à jour, ${ignore} ignorées`,
  });
}
