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

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

// ── String helpers ──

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

export const STATUT_BADGE: Record<string, string> = {
  ...Object.fromEntries(Object.entries(STATUT_INFO).map(([s, i]) => [s, i.badge])),
  "En attente": "badge-info",
  // Devis
  Brouillon: "badge-neutral",
  Soumis: "badge-info",
  Validé: "badge-system",
  Envoyé: "badge-warning",
  Accepté: "badge-success",
  Refusé: "badge-danger",
  Remplacé: "badge-neutral",
  Prospect: "badge-neutral",
  Actif: "badge-success",
  Dormant: "badge-warning",
  Inactif: "badge-danger",
};
