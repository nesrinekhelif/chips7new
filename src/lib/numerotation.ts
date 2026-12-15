import { type Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { numeroDevisDeCommande } from "./devis"; // chemin relatif : vitest ne résout pas l'alias @/

// Numérotation CHIP7.
// - Le code commande (C12/2026) est le code suivi par tout le monde ; son devis a le même numéro, préfixé D (D12/2026).
//   Les anciens codes (01545/26) restent lisibles.
// - Ordre de production et bon de livraison reprennent le code de leur commande (OP C12/2026).
// - Facture et reçu ont leur propre suite, sans trou (FAC 00012/26).
// - Bon de livraison groupé (une ou plusieurs commandes d'un client) : sa propre suite (BL 00001/26) ;
//   les anciens BL d'une seule commande reprenaient le code de la commande (BL 01545/26).
// Un compteur par suite et par année (table `compteurs`), remis à 1 chaque nouvelle année.

/** Suites qui ont leur propre compteur. DEV : devis saisis sans commande (en attendant le lot 2). */
export type Suite = "CMD" | "DEV" | "FAC" | "REC" | "BL";
/** Documents qui reprennent le code de leur commande. */
export type PrefixeDocument = "DEV" | "OP" | "BL";

export const SUITES: readonly Suite[] = ["CMD", "DEV", "FAC", "REC", "BL"];

const CODE = /^(\d{5,})\/(\d{2})$/;
const CODE_PREFIXE = /^([CD])(\d+)\/(\d{4})$/;

/** 01545/26 (FAC, REC, BL) ; au-delà de 99999 le numéro s'allonge. */
export function formaterCode(n: number, annee: number): string {
  return `${String(n).padStart(5, "0")}/${String(annee % 100).padStart(2, "0")}`;
}

/** Lit un code C12/2026 (ou l'ancien 01545/26) → { n: 12, annee: 2026 } ; null si le format ne correspond pas. */
export function lireCode(code: string | null | undefined): { n: number; annee: number } | null {
  const texte = String(code ?? "").trim();
  const p = CODE_PREFIXE.exec(texte);
  if (p) return { n: Number(p[2]), annee: Number(p[3]) };
  const m = CODE.exec(texte);
  return m ? { n: Number(m[1]), annee: 2000 + Number(m[2]) } : null;
}

/** Numéro affiché d'une suite : C12/2026 (commande), D12/2026 (devis), FAC 00012/26 sinon. */
export function formaterNumero(suite: Suite, annee: number, n: number): string {
  if (suite === "CMD") return `C${n}/${annee}`;
  if (suite === "DEV") return `D${n}/${annee}`;
  return `${suite} ${formaterCode(n, annee)}`;
}

export const MODELE_FACTURE_DEFAUT = "FAC {NNNNN}/{AA}";

/** Jetons d'un modèle : {N…N} numéro (autant de N = autant de chiffres), {AA} / {AAAA} année. */
const JETON_NUMERO = /\{(N+)\}/;

/** Valide s'il contient un jeton numéro et l'année (le compteur repart à chaque année : sans elle, les numéros se répéteraient). */
export function modeleValide(modele: string): boolean {
  return modele.length <= 60 && JETON_NUMERO.test(modele) && /\{AA(AA)?\}/.test(modele);
}

/** Applique un modèle : "FAC {NNNNN}/{AA}" + (12, 2026) → "FAC 00012/26". */
export function formaterModele(modele: string, annee: number, n: number): string {
  return modele
    .replace(/\{(N+)\}/g, (_m, ns: string) => String(n).padStart(ns.length, "0"))
    .replace(/\{AAAA\}/g, String(annee))
    .replace(/\{AA\}/g, String(annee % 100).padStart(2, "0"));
}

/** Numéro d'un document rattaché à une commande : D12/2026, OP C12/2026, BL C12/2026. */
export function numeroDocument(prefixe: PrefixeDocument, codeCommande: string): string {
  return prefixe === "DEV" ? numeroDevisDeCommande(codeCommande) : `${prefixe} ${codeCommande}`;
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
  date: Date = new Date(),
  /** Modèle d'affichage et numéro de départ (plancher du prochain numéro), ex. pour les factures. */
  config?: { modele?: string; depart?: number }
): Promise<string> {
  const client = tx ?? db;
  const annee = date.getFullYear();
  const depart = Math.max(1, Math.floor(config?.depart ?? 1));
  const rows = await client.$queryRaw<Array<{ dernier: number }>>`
    INSERT INTO compteurs (prefixe, annee, dernier)
    VALUES (${suite}, ${annee}, ${depart})
    ON CONFLICT (prefixe, annee) DO UPDATE SET dernier = GREATEST(compteurs.dernier + 1, ${depart})
    RETURNING dernier
  `;
  const n = Number(rows[0].dernier);
  return config?.modele ? formaterModele(config.modele, annee, n) : formaterNumero(suite, annee, n);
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
