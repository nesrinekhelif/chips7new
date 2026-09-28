import { Prisma } from "@prisma/client";
import { db } from "./db"; // chemin relatif : vitest ne résout pas l'alias @/

// Numérotation CHIP7 : 5 chiffres / année sur 2 chiffres (01545/26).
// - Le code commande (01545/26) est le code suivi par tout le monde.
// - Devis, ordre de production et bon de livraison reprennent le code de leur commande (DEV 01545/26).
// - Facture et reçu ont leur propre suite, sans trou (FAC 00012/26).
// Un compteur par suite et par année (table `compteurs`), remis à 1 chaque nouvelle année.

/** Suites qui ont leur propre compteur. DEV : devis saisis sans commande (en attendant le lot 2). */
export type Suite = "CMD" | "DEV" | "FAC" | "REC";
/** Documents qui reprennent le code de leur commande. */
export type PrefixeDocument = "DEV" | "OP" | "BL";

export const SUITES: readonly Suite[] = ["CMD", "DEV", "FAC", "REC"];

const CODE = /^(\d{5,})\/(\d{2})$/;

/** 01545/26 ; au-delà de 99999 le numéro s'allonge. */
export function formaterCode(n: number, annee: number): string {
  return `${String(n).padStart(5, "0")}/${String(annee % 100).padStart(2, "0")}`;
}

/** Lit un code 01545/26 → { n: 1545, annee: 2026 } ; null si le format ne correspond pas. */
export function lireCode(code: string | null | undefined): { n: number; annee: number } | null {
  const m = CODE.exec(String(code ?? "").trim());
  return m ? { n: Number(m[1]), annee: 2000 + Number(m[2]) } : null;
}

/** Numéro affiché d'une suite : le code seul pour une commande, préfixé sinon (FAC 00012/26). */
export function formaterNumero(suite: Suite, annee: number, n: number): string {
  const code = formaterCode(n, annee);
  return suite === "CMD" ? code : `${suite} ${code}`;
}

/** Numéro d'un document rattaché à une commande : DEV 01545/26, OP 01545/26, BL 01545/26. */
export function numeroDocument(prefixe: PrefixeDocument, codeCommande: string): string {
  return `${prefixe} ${codeCommande}`;
}

/**
 * Attribue le prochain numéro de la suite pour l'année de `date`.
 * Incrément atomique en une seule requête (INSERT … ON CONFLICT … RETURNING) : pas de doublon
 * en cas de saisies simultanées. Passer le client `tx` d'une transaction interactive pour que
 * le numéro ne soit pas consommé si la création du document échoue.
 */
export async function prochainNumero(
  suite: Suite,
  tx?: Prisma.TransactionClient,
  date: Date = new Date()
): Promise<string> {
  const client = tx ?? db;
  const annee = date.getFullYear();
  const rows = await client.$queryRaw<Array<{ dernier: number }>>`
    INSERT INTO compteurs (prefixe, annee, dernier)
    VALUES (${suite}, ${annee}, 1)
    ON CONFLICT (prefixe, annee) DO UPDATE SET dernier = compteurs.dernier + 1
    RETURNING dernier
  `;
  return formaterNumero(suite, annee, Number(rows[0].dernier));
}

/** Code déjà attribué hors application (import) : le compteur ne redescend jamais en dessous. */
export async function reserverCode(suite: Suite, code: string, tx?: Prisma.TransactionClient): Promise<void> {
  const lu = lireCode(code);
  if (!lu) return;
  const client = tx ?? db;
  await client.$executeRaw`
    INSERT INTO compteurs (prefixe, annee, dernier)
    VALUES (${suite}, ${lu.annee}, ${lu.n})
    ON CONFLICT (prefixe, annee) DO UPDATE SET dernier = GREATEST(compteurs.dernier, EXCLUDED.dernier)
  `;
}
