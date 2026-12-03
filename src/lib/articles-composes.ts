// CHIP7 — Articles composés : un article qui propose une liste d'articles simples (composants).
// Ce n'est pas un pack figé : dans chaque ligne de devis, les quantités des composants se saisissent
// (et des composants s'ajoutent ou se retirent). Le prix unitaire de la ligne est la somme des composants ;
// le client ne voit que la désignation de l'article composé et ce prix.
// Au catalogue, les quantités de l'article sont des quantités proposées (prix indicatif).

import { arrondi2, totalLigne } from "./devis";

export interface ComposantSaisi {
  composantId: number;
  quantite: number;
}

/** Prix unitaire d'un article composé : somme des composants × quantités (arrondi au centime). */
export function prixCompose(composants: { quantite: number; prixUnitaire: number }[]): number {
  return arrondi2(composants.reduce((s, c) => s + totalLigne(c.quantite, c.prixUnitaire), 0));
}

/**
 * Contrôles d'une composition, sans accès base. `articles` : les composants connus (id, composé ou non).
 * Renvoie les erreurs lisibles (vide = composition valable).
 */
export function erreursComposition(
  articleId: number | null,
  composants: ComposantSaisi[],
  articles: { id: number; designation: string; compose: boolean }[]
): string[] {
  const erreurs: string[] = [];
  if (composants.length === 0) erreurs.push("Un article composé doit avoir au moins un composant");
  const vus = new Set<number>();
  for (const c of composants) {
    const a = articles.find((x) => x.id === c.composantId);
    if (!a) {
      erreurs.push(`Composant introuvable (article n° ${c.composantId})`);
      continue;
    }
    if (articleId !== null && c.composantId === articleId) erreurs.push("Un article ne peut pas être son propre composant");
    // Un seul niveau : pas d'article composé dans un autre (ni de boucle possible)
    else if (a.compose) erreurs.push(`« ${a.designation} » est lui-même composé : choisissez des articles simples`);
    if (vus.has(c.composantId)) erreurs.push(`« ${a.designation} » figure deux fois : regroupez les quantités`);
    vus.add(c.composantId);
    // Quantité proposée dans le devis (0 : composant proposé, quantité à saisir)
    if (!(c.quantite >= 0)) erreurs.push(`Quantité de « ${a.designation} » : 0 ou plus attendu`);
  }
  return erreurs;
}
