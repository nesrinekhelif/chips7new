import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lireFichier, lireFormulaire, route } from "@/lib/api";
import { estClasseurExcel, refusFichierImport } from "@/lib/validations/fichier";
import { Prisma } from "@/generated/prisma/client";
import { lireClasseur, type ImportLigne } from "@/lib/import-excel";
import { lireCode, prochainNumero, reserverCode } from "@/lib/numerotation";
import { slugClient } from "@/lib/fichiers";

// L'import crée et met à jour des commandes, des clients et des versements en masse
export const POST = route(async ({ req }) => {
  // Contrôle du fichier reçu (lib/validations/fichier) : présent, .xlsx, non vide, taille, contenu Excel
  const file = lireFichier(await lireFormulaire(req));
  const refus = refusFichierImport(file);
  if (refus) return NextResponse.json({ error: refus }, { status: 400 });

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!estClasseurExcel(buffer)) {
    return NextResponse.json({ error: "Le fichier n'est pas un classeur Excel valide" }, { status: 400 });
  }
  let lignes: ImportLigne[];

  try {
    lignes = await lireClasseur(buffer);
  } catch (e) {
    return NextResponse.json(
      { error: `Erreur de lecture du fichier: ${e instanceof Error ? e.message : String(e)}` },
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
  let sansClient = 0;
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

    // Toute commande a un client : une ligne sans nom de client n'est pas importée
    if (!ligne.nomClient?.trim()) {
      sansClient++;
      ignore++;
      continue;
    }

    // Find or create client
    const nomKey = ligne.nomClient.toUpperCase().trim();
    let clientId: number | null = refClients[nomKey] ?? null;
    if (clientId === null) {
      const newClient = await db.client.create({
        data: { nom: ligne.nomClient, slugStockage: slugClient(ligne.nomClient) },
      });
      clientId = newClient.id;
      refClients[nomKey] = newClient.id;
      clientsCrees++;
    }

    const key = `${ligne.date}|${ligne.nomFichier.toUpperCase()}`;
    const ids = matchPool[key];

    if (ids && ids.length > 0) {
      // UPDATE existing
      const cmdId = ids.shift()!;

      await db.commande.update({
        where: { id: cmdId },
        data: {
          clientId,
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
          clientId,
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
      detail: `${cree} créées, ${maj} mises à jour, ${ignore} ignorées (dont ${sansClient} sans client), ${clientsCrees} clients créés`,
    },
  });

  return NextResponse.json({
    logId: log.id,
    total: lignes.length,
    cree,
    maj,
    ignore,
    clientsCrees,
    sansClient,
    annee: anneeRef,
    message:
      `Import terminé: ${cree} créées, ${maj} mises à jour, ${ignore} ignorées` +
      (sansClient > 0 ? ` (dont ${sansClient} sans nom de client : à compléter dans le classeur)` : ""),
  });
}, { roles: ["gerant"], refus: "Import réservé au gérant" });
