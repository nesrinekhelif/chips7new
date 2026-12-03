// CHIP7 — Prévision de consommation d'une matière première et point de commande.
// Fonctions pures (méthodes de prévision, essai sur l'historique, stock de sécurité) :
// l'écran est dans components/articles/prevision-view.tsx.

export type Methode = "ma" | "ses" | "holt" | "croston" | "snaive";

export const METHODES: { cle: Methode; libelle: string }[] = [
  { cle: "ma", libelle: "Moyenne mobile (3 mois)" },
  { cle: "ses", libelle: "Lissage exponentiel simple" },
  { cle: "holt", libelle: "Holt, tendance amortie" },
  { cle: "croston", libelle: "Croston, demande par à-coups" },
  { cle: "snaive", libelle: "Même mois l'an dernier" },
];

/** Quantile de la loi normale pour chaque niveau de service. */
export const Z_SERVICE: Record<string, number> = { "90": 1.2816, "95": 1.6449, "97.5": 1.96, "99": 2.3263 };

export type ParamsPrevision = { alpha: number; beta: number };

const PHI = 0.9; // amortissement de la tendance (Holt)

const constante = (v: number, h: number) => new Array<number>(h).fill(v);

/** Prévision sur `h` mois ; null si la méthode n'est pas applicable (même mois l'an dernier sans 12 mois). */
export function prevoir(methode: Methode, s: number[], h: number, p: ParamsPrevision): number[] | null {
  const n = s.length;
  if (n === 0) return constante(0, h);

  if (methode === "ma") {
    const k = Math.min(3, n);
    return constante(s.slice(n - k).reduce((a, b) => a + b, 0) / k, h);
  }
  if (methode === "ses") {
    let l = s[0];
    for (let t = 1; t < n; t++) l = p.alpha * s[t] + (1 - p.alpha) * l;
    return constante(l, h);
  }
  if (methode === "holt") {
    if (n < 2) return constante(s[0], h);
    let l = s[0];
    const k = Math.min(3, n - 1);
    let b = (s[k] - s[0]) / k;
    for (let t = 1; t < n; t++) {
      const prec = l;
      l = p.alpha * s[t] + (1 - p.alpha) * (l + PHI * b);
      b = p.beta * (l - prec) + (1 - p.beta) * PHI * b;
    }
    const out: number[] = [];
    let phiPuiss = 1;
    let cumul = 0;
    for (let i = 1; i <= h; i++) {
      phiPuiss *= PHI;
      cumul += phiPuiss;
      out.push(Math.max(0, l + b * cumul));
    }
    return out;
  }
  if (methode === "croston") {
    let z: number | null = null;
    let intervalle = 0;
    let q = 1;
    for (const v of s) {
      if (v > 0) {
        if (z === null) {
          z = v;
          intervalle = q;
        } else {
          z += p.alpha * (v - z);
          intervalle += p.alpha * (q - intervalle);
        }
        q = 1;
      } else {
        q++;
      }
    }
    return constante(z === null ? 0 : z / intervalle, h);
  }
  // snaive
  if (n < 12) return null;
  return Array.from({ length: h }, (_, i) => s[n - 12 + (i % 12)]);
}

export type Erreurs = { mae: number; rmse: number; mape: number | null };

/** Chaque mois (à partir du 5ᵉ) est prévu avec les mois précédents, puis comparé au réel. */
export function essai(methode: Methode, s: number[], p: ParamsPrevision): Erreurs | null {
  const erreurs: number[] = [];
  const ape: number[] = [];
  for (let t = 4; t < s.length; t++) {
    const f = prevoir(methode, s.slice(0, t), 1, p);
    if (!f) return null;
    const e = s[t] - f[0];
    erreurs.push(e);
    if (s[t] > 0) ape.push(Math.abs(e) / s[t]);
  }
  if (erreurs.length === 0) return null;
  const mae = erreurs.reduce((a, e) => a + Math.abs(e), 0) / erreurs.length;
  const rmse = Math.sqrt(erreurs.reduce((a, e) => a + e * e, 0) / erreurs.length);
  const mape = ape.length ? (ape.reduce((a, b) => a + b, 0) / ape.length) * 100 : null;
  return { mae, rmse, mape };
}

export function ecartType(a: number[]): number {
  if (a.length === 0) return 0;
  const m = a.reduce((x, y) => x + y, 0) / a.length;
  return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, a.length - 1));
}

export type EntreePrevision = {
  historique: number[]; // 12 derniers mois, du plus ancien au plus récent
  methode: Methode;
  params: ParamsPrevision;
  service: string; // clé de Z_SERVICE
  delaiJours: number;
  couvertureMois: number;
  stock: number;
  transit: number;
  besoinCarnet: number; // déjà majoré de la chute
};

export type ResultatPrevision = {
  prevision: number[]; // 12 mois à venir
  erreur: Erreurs | null;
  sigma: number;
  z: number;
  consoDelai: number;
  stockSecurite: number;
  pointCommande: number;
  niveauCible: number;
  position: number;
  jourPointCommande: number | null; // jours avant d'atteindre le point de commande (0 : déjà atteint)
  jourRupture: number | null;
  moyenne3Mois: number;
};

export function analyser(e: EntreePrevision): ResultatPrevision {
  const HORIZON = 12;
  const prevision = prevoir(e.methode, e.historique, HORIZON, e.params) ?? constante(0, HORIZON);
  const erreur = essai(e.methode, e.historique, e.params);
  const sigma = erreur ? erreur.rmse : ecartType(e.historique);
  const z = Z_SERVICE[e.service] ?? Z_SERVICE["95"];

  // Consommation cumulée par jour (mois de 30 jours)
  const cumul = [0];
  for (let d = 0; d < 360; d++) cumul.push(cumul[d] + prevision[Math.min(HORIZON - 1, Math.floor(d / 30))] / 30);
  const demande = (jours: number) => cumul[Math.min(360, Math.max(0, Math.round(jours)))];

  const delai = Math.max(1, e.delaiJours || 1);
  const couverture = Math.max(1, e.couvertureMois || 1);
  const consoDelai = demande(delai);
  const stockSecurite = z * sigma * Math.sqrt(delai / 30);
  const pointCommande = consoDelai + stockSecurite;
  const niveauCible = demande(delai + couverture * 30) + stockSecurite;
  const position = (e.stock || 0) + (e.transit || 0);

  let jourPointCommande: number | null = null;
  let jourRupture: number | null = null;
  for (let d = 0; d <= 360; d++) {
    if (jourPointCommande === null && position - demande(d) <= pointCommande) jourPointCommande = d;
    if (jourRupture === null && position - demande(d) <= 0) jourRupture = d;
    if (jourPointCommande !== null && jourRupture !== null) break;
  }
  return {
    prevision,
    erreur,
    sigma,
    z,
    consoDelai,
    stockSecurite,
    pointCommande,
    niveauCible,
    position,
    jourPointCommande,
    jourRupture,
    moyenne3Mois: (prevision[0] + prevision[1] + prevision[2]) / 3,
  };
}

/** Quantité à commander tout de suite : remonte la position au niveau cible ou au besoin du carnet. */
export function quantiteACommander(r: ResultatPrevision, besoinCarnet: number): number {
  return Math.ceil(Math.max(r.niveauCible - r.position, besoinCarnet - r.position, 0));
}
