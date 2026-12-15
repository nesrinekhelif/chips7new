import { Prisma } from "@/generated/prisma/client";

// Convertit Decimal / BigInt (renvoyés par Prisma et $queryRaw) en nombres JSON.
// NextResponse.json() plante sur un BigInt et envoie les Decimal en chaîne.
export function toPlain<T extends Record<string, unknown>>(row: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (typeof value === "bigint") out[key] = Number(value);
    else if (Prisma.Decimal.isDecimal(value)) out[key] = Number(value);
    else out[key] = value;
  }
  return out as T;
}
