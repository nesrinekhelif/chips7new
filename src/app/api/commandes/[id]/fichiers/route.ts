import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lireFichier, lireFormulaire, route } from "@/lib/api";
import { uploadFile, isConfigured } from "@/lib/storage";
import { estTypeFichier, TYPES_FICHIER, cleStockageCommande, nomSansExtension } from "@/lib/fichiers";
import { refusFichierDepose } from "@/lib/validations/fichier";
import { ROLES } from "@/lib/workflow";

// Lecture : tout utilisateur connecté. Dépôt : au moins un rôle métier (un administrateur passe toujours).
const ACCES_DEPOT = { roles: ROLES, refus: "Dépôt de fichier réservé aux utilisateurs ayant un rôle de la procédure" };

export const GET = route<{ id: string }>(async ({ id }) => {
  const fichiers = await db.commandeFichier.findMany({
    where: { commandeId: id },
    orderBy: { createdAt: "desc" },
  });

  // Clés en snake_case : c'est ce que lit la page /commandes/[id]
  return NextResponse.json(
    fichiers.map((f) => ({
      id: f.id,
      nom_original: f.nomOriginal,
      cle_stockage: f.cleStockage,
      taille: Number(f.taille),
      content_type: f.contentType,
      type: f.type,
      depose_par: f.deposePar,
      created_at: f.createdAt,
    }))
  );
});

export const POST = route<{ id: string }>(async ({ req, id, session }) => {
  const existing = await db.commande.findUnique({
    where: { id },
    include: { client: { select: { id: true, nom: true, slugStockage: true } } },
  });
  if (!existing) return NextResponse.json({ error: "Commande introuvable" }, { status: 404 });

  if (!isConfigured()) {
    return NextResponse.json(
      { error: "Le stockage MinIO n'est pas configuré (MINIO_BUCKET manquant)" },
      { status: 503 }
    );
  }

  // Formulaire illisible ou champ `file` absent / texte → 400 ; fichier vide refusé
  const formData = await lireFormulaire(req);
  const file = lireFichier(formData);
  const refus = refusFichierDepose(file);
  if (refus) return NextResponse.json({ error: refus }, { status: 400 });
  // Type du fichier (lib/fichiers) : AUTRE par défaut
  const type = String(formData.get("type") ?? "").trim() || "AUTRE";
  if (!estTypeFichier(type)) {
    return NextResponse.json(
      { error: `Type de fichier inconnu : ${type} (attendu : ${TYPES_FICHIER.join(", ")})` },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const ext = file.name.split(".").pop() || "dat";
  const suffixe = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  // Arborescence MinIO : <client>/<AAAA-MM-JJ>/<commande>/<nom>-<suffixe>.<ext>
  const key = cleStockageCommande(
    {
      commandeId: existing.id,
      numeroCommande: existing.numeroCommande,
      dateCommande: existing.dateCommande,
      clientId: existing.clientId,
      clientNom: existing.client?.nom,
      clientSlug: existing.client?.slugStockage,
    },
    suffixe,
    ext,
    nomSansExtension(file.name)
  );

  await uploadFile(buffer, key, file.type || "application/octet-stream", file.size);

  const fichier = await db.commandeFichier.create({
    data: {
      commandeId: id,
      nomOriginal: file.name,
      cleStockage: key,
      taille: BigInt(file.size),
      contentType: file.type || "application/octet-stream",
      type,
      deposePar: session.user?.name || undefined,
    },
  });

  // Premier fichier : fichier reçu ; un dossier encore sans nom prend celui du fichier
  await db.commande.update({
    where: { id },
    data: { fichierRecu: true, ...(existing.nomFichier.trim() ? {} : { nomFichier: nomSansExtension(file.name) }) },
  });

  return NextResponse.json(
    { id: fichier.id, nomOriginal: fichier.nomOriginal, type: fichier.type, message: "Fichier uploadé" },
    { status: 201 }
  );
}, ACCES_DEPOT);
