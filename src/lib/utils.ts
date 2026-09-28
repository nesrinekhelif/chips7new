import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { STATUT_INFO } from "./workflow";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ── Format helpers ──

export function formatDA(value: number | null | undefined, decimals = 2): string {
  const v = Number(value ?? 0);
  return (
    v.toLocaleString("fr-FR", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }) + " DA"
  );
}

export function formatNumber(value: number | null | undefined, decimals = 0): string {
  return Number(value ?? 0).toLocaleString("fr-FR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function formatDateShort(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

// ── Date helpers ──

export function todayISO(): string {
  return new Date().toISOString().split("T")[0];
}

export function daysBetween(start: Date | string, end: Date | string): number {
  const s = typeof start === "string" ? new Date(start) : start;
  const e = typeof end === "string" ? new Date(end) : end;
  return Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));
}

export function addDays(date: Date | string, days: number): Date {
  const d = typeof date === "string" ? new Date(date) : new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

// ── Number helpers ──

export function round2(value: number | null | undefined): number {
  return Math.round((Number(value ?? 0) + Number.EPSILON) * 100) / 100;
}

export function toFloat(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  return isNaN(n) || !isFinite(n) ? 0 : n;
}

// ── String helpers ──

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str;
  return str.slice(0, length) + "…";
}

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

// ── Status helpers ──

// Statuts de commande : définis par la procédure dans lib/workflow
export { STATUTS_COMMANDE } from "./workflow";

export const STATUTS_DEVIS = [
  "En attente",
  "Validé par gérant",
  "Transmis au client",
  "Converti en commande",
  "Refusé",
] as const;

export const STATUT_BADGE: Record<string, string> = {
  ...Object.fromEntries(Object.entries(STATUT_INFO).map(([s, i]) => [s, i.badge])),
  "En attente": "badge-info",
  "Validé par gérant": "badge-system",
  "Transmis au client": "badge-warning",
  "Converti en commande": "badge-success",
  Refusé: "badge-danger",
  Prospect: "badge-neutral",
  Actif: "badge-success",
  Dormant: "badge-warning",
  Inactif: "badge-danger",
};
