// Backfill : affecte le crédit non affecté des clients à leurs commandes dues non soldées.
//
// Cas visé : versements enregistrés quand la commande n'était pas encore confirmée (ou sans commande
// désignée) — l'affectation automatique n'avait rien trouvé, l'argent est resté en crédit du client.
// Même règle que lib/finances `affecterCredit` : crédits les plus anciens d'abord, commandes dues
// les plus anciennes d'abord. Les acomptes déjà attachés à une commande ne sont pas déplacés.
//
//   npm run backfill:credit               → simulation : liste ce qui serait affecté, n'écrit rien
//   npm run backfill:credit -- --appliquer → écrit les affectations et recalcule les commandes

import { db } from "../src/lib/db";
import { affecterCredit, commandesOuvertes, creditDisponible } from "../src/lib/finances";

const appliquer = process.argv.includes("--appliquer");
const EPS = 0.004;
const da = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} DA`;

async function main() {
  console.log(appliquer ? "Mode APPLICATION : les affectations sont écrites.\n" : "Mode SIMULATION : rien n'est écrit (ajoutez --appliquer).\n");

  // Clients ayant au moins un versement / avoir actif : seuls candidats à un crédit
  const clients = await db.client.findMany({
    where: { versements: { some: { annule: false, type: { in: ["versement", "avoir"] } } } },
    select: { id: true, nom: true },
    orderBy: { nom: "asc" },
  });

  let nbClients = 0;
  let nbCommandes = 0;
  let total = 0;

  for (const client of clients) {
    const credits = await creditDisponible(client.id);
    const credit = credits.reduce((s, c) => s + c.dispo, 0);
    if (credit <= EPS) continue;
    const ouvertes = await commandesOuvertes(client.id);
    if (ouvertes.length === 0) continue;

    // Simulation de la répartition (même ordre que affecterCredit)
    let reste = credit;
    const lignes: string[] = [];
    for (const c of ouvertes) {
      if (reste <= EPS) break;
      const part = Math.min(reste, c.reste);
      lignes.push(`    ${c.numeroCommande.padEnd(12)} reste ${da(c.reste).padStart(16)} → affecté ${da(part)}${part >= c.reste - EPS ? "  (soldée)" : ""}`);
      reste -= part;
    }
    const prevu = credit - reste;

    console.log(`${client.nom} (#${client.id}) — crédit ${da(credit)}, ${ouvertes.length} commande(s) due(s)`);
    lignes.forEach((l) => console.log(l));

    if (appliquer) {
      const fait = await affecterCredit(client.id);
      console.log(`    ✔ ${da(fait)} affecté${Math.abs(fait - prevu) > EPS ? ` (prévu ${da(prevu)})` : ""}`);
      total += fait;
    } else {
      total += prevu;
    }
    console.log(`    crédit restant : ${da(Math.max(reste, 0))}\n`);
    nbClients++;
    nbCommandes += lignes.length;
  }

  console.log(
    nbClients === 0
      ? "Aucun crédit à affecter : rien à faire."
      : `${nbClients} client(s), ${nbCommandes} commande(s), ${da(total)} ${appliquer ? "affectés" : "à affecter"}.`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
