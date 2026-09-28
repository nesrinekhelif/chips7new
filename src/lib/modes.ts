// Modes de paiement — module sans dépendance serveur, importable côté client.
export const MODES = ["Espèces", "Chèque", "Virement", "Autre"] as const;
export type ModePaiement = (typeof MODES)[number];
