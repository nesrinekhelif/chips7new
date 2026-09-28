import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";

async function main() {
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
