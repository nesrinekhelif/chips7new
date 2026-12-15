import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";
import { slugClient } from "../src/lib/fichiers";

// Référentiel de départ (seed-donnees.json, export de la base) : paramètres, articles et clients.
// Rien n'est écrasé : seuls les listes vides, les champs vides et les fiches absentes sont ajoutés.
// Les commandes, devis, versements, utilisateurs et compteurs de l'export sont ignorés.
// Chemin depuis la racine du projet : npm run db:seed et prisma db seed y sont lancés
const FICHIER_DONNEES = path.resolve("seed-donnees.json");
const LISTES = ["typesMachine", "typesCarton", "margesContourMm"] as const;
const CHAMPS_FACULTATIFS = ["adresse", "telephone", "email", "identifiantFiscal"] as const;

async function seedReferentiel() {
  if (!fs.existsSync(FICHIER_DONNEES)) return console.log("seed-donnees.json absent : référentiel non chargé.");
  const { tables } = JSON.parse(fs.readFileSync(FICHIER_DONNEES, "utf8"));

  // Paramètres
  const { id: _id, updatedAt: _maj, ...params } = tables.Parametres?.[0] ?? {};
  const actuels = await db.parametres.findUnique({ where: { id: 1 } });
  if (!actuels) {
    await db.parametres.create({ data: { id: 1, ...params } });
    console.log("Paramètres créés depuis l'export.");
  } else {
    const data: Record<string, unknown> = {};
    for (const c of LISTES) if (!actuels[c].length && params[c]?.length) data[c] = params[c];
    for (const c of CHAMPS_FACULTATIFS) if (!actuels[c] && params[c]) data[c] = params[c];
    if (Object.keys(data).length) await db.parametres.update({ where: { id: 1 }, data });
    console.log(`Paramètres complétés : ${Object.keys(data).join(", ") || "rien à ajouter"}.`);
  }

  // Articles (désignation unique), puis composants des seuls articles ajoutés
  const articles: { id: number; designation: string }[] = tables.Article ?? [];
  const deja = new Set((await db.article.findMany({ select: { designation: true } })).map((a) => a.designation));
  const nouveaux = articles.filter((a) => !deja.has(a.designation));
  await db.article.createMany({ data: nouveaux.map(({ id: _i, ...a }) => a) as never, skipDuplicates: true });
  const idParNom = new Map(
    (await db.article.findMany({ select: { id: true, designation: true } })).map((a) => [a.designation, a.id])
  );
  const nomParAncienId = new Map(articles.map((a) => [a.id, a.designation]));
  const ajoutes = new Set(nouveaux.map((a) => a.designation));
  const composants = (tables.ArticleComposant ?? [])
    .filter((c: { articleId: number }) => ajoutes.has(nomParAncienId.get(c.articleId) ?? ""))
    .map((c: { articleId: number; composantId: number; quantite: number }) => ({
      articleId: idParNom.get(nomParAncienId.get(c.articleId)!)!,
      composantId: idParNom.get(nomParAncienId.get(c.composantId) ?? ""),
      quantite: c.quantite,
    }))
    .filter((c: { composantId?: number }) => c.composantId !== undefined);
  await db.articleComposant.createMany({ data: composants, skipDuplicates: true });
  console.log(`Articles ajoutés : ${nouveaux.length} (composants : ${composants.length}).`);

  // Clients : nouveaux identifiants ; un nom déjà présent (casse et espaces ignorés) est sauté
  const cle = (nom: string) => nom.trim().replace(/\s+/g, " ").toLocaleLowerCase("fr");
  const connus = new Set((await db.client.findMany({ select: { nom: true } })).map((c) => cle(c.nom)));
  const clients = [];
  for (const { id: _i, ...c } of tables.Client ?? []) {
    if (!c.nom?.trim() || connus.has(cle(c.nom))) continue;
    connus.add(cle(c.nom));
    clients.push({ ...c, slugStockage: slugClient(c.nom) });
  }
  await db.client.createMany({ data: clients });
  console.log(`Clients ajoutés : ${clients.length}.`);
}

async function main() {
  await seedReferentiel();

  const adminUsername = process.env.ADMIN_USERNAME || "admin";
  const adminPassword = process.env.ADMIN_PASSWORD || "chip7admin";
  const adminName = process.env.ADMIN_NAME || "Gérant";

  const existing = await db.utilisateur.findUnique({
    where: { username: adminUsername },
  });

  if (existing) {
    console.log(`L'utilisateur "${adminUsername}" existe déjà.`);
    return;
  }

  const passwordHash = await bcrypt.hash(adminPassword, 10);

  await db.utilisateur.create({
    data: {
      username: adminUsername,
      passwordHash,
      nom: adminName,
      role: "admin",
      roles: ["gerant"],
      actif: true,
    },
  });

  console.log(`Utilisateur admin créé : ${adminUsername} / ${adminPassword}`);
  console.log("Veuillez changer ce mot de passe après la première connexion.");
}

main()
  .catch((e) => {
    console.error("Erreur lors du seed :", e);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
