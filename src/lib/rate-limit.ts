// Limitation des tentatives (connexion) : fenêtre glissante en mémoire, par clé (nom d'utilisateur).
// Pur et testable : l'horloge est injectable. La mémoire est celle du processus (une instance de l'application) ;
// le compteur repart à zéro au redémarrage, ce qui suffit contre les essais en rafale.

export interface OptionsLimiteur {
  /** Nombre d'échecs tolérés dans la fenêtre (le suivant est refusé). */
  max: number;
  /** Largeur de la fenêtre glissante, en millisecondes. */
  fenetreMs: number;
  /** Horloge (millisecondes) ; défaut : Date.now. */
  maintenant?: () => number;
}

export interface Limiteur {
  /** Vrai si la clé a épuisé ses essais dans la fenêtre. */
  bloque(cle: string): boolean;
  /** Secondes avant la prochaine tentative possible (0 si non bloquée). */
  attenteSecondes(cle: string): number;
  /** Enregistre un échec. */
  echec(cle: string): void;
  /** Efface les échecs (connexion réussie). */
  reussite(cle: string): void;
  /** Oublie tout (tests). */
  vider(): void;
}

export function creerLimiteur({ max, fenetreMs, maintenant = Date.now }: OptionsLimiteur): Limiteur {
  const echecs = new Map<string, number[]>();

  /** Échecs encore dans la fenêtre ; purge les autres. */
  function recents(cle: string): number[] {
    const limite = maintenant() - fenetreMs;
    const liste = (echecs.get(cle) ?? []).filter((t) => t > limite);
    if (liste.length > 0) echecs.set(cle, liste);
    else echecs.delete(cle);
    return liste;
  }

  return {
    bloque: (cle) => recents(cle).length >= max,
    attenteSecondes(cle) {
      const liste = recents(cle);
      if (liste.length < max) return 0;
      // Le plus ancien échec qui compte sort de la fenêtre à cette échéance
      const sortie = liste[liste.length - max] + fenetreMs;
      return Math.max(1, Math.ceil((sortie - maintenant()) / 1000));
    },
    echec(cle) {
      const liste = recents(cle);
      liste.push(maintenant());
      echecs.set(cle, liste);
      // Garde-fou mémoire : une clé ne conserve jamais plus que `max` horodatages
      if (liste.length > max) liste.splice(0, liste.length - max);
    },
    reussite: (cle) => void echecs.delete(cle),
    vider: () => echecs.clear(),
  };
}

/** Connexion : 5 échecs par nom d'utilisateur et par 15 minutes. */
export const limiteConnexion = creerLimiteur({ max: 5, fenetreMs: 15 * 60 * 1000 });

/** Clé normalisée (casse et espaces ignorés) pour qu'on ne contourne pas la limite en variant l'écriture. */
export const cleConnexion = (username: string) => username.trim().toLowerCase();
