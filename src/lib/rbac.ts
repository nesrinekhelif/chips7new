// CHIP7 — Contrôle d'accès par rôle (RBAC) : qui voit / modifie quel MODULE.
//
// Deux niveaux de contrôle coexistent :
//   1. Ce fichier (RBAC par module) : accès aux pages, au menu, et aux appels API
//      d'écriture / suppression d'un module. Vérifié par le middleware.
//   2. Les contrôles métier déjà en place dans les routes (procédure, `roles` de `route()`,
//      `peutAgir`, `peutDeroger`…) : ils restent appliqués en plus.
//   Une action n'est donc permise que si les DEUX niveaux l'autorisent.
//
// Les droits sont définis par rôle métier (gerant, administration, technique, atelier, finance)
// et par module, avec trois actions : lecture, écriture, suppression.
//   - Valeurs par défaut : DROITS_PAR_DEFAUT ci-dessous.
//   - L'administrateur les modifie depuis la page « Rôles et permissions » (/app/roles) ;
//     ils sont stockés dans la table role_permissions (voir permissions.ts).
//   - Un utilisateur qui a plusieurs rôles métier cumule leurs droits.
//   - L'administrateur (role = "admin") a toujours tous les droits ; le module
//     « Utilisateurs, rôles et permissions » lui est réservé (impossible de se verrouiller dehors).
//
// Ce fichier ne doit rien importer de Node ni de Prisma : il tourne aussi dans le middleware (Edge).

// ─────────────────────────── Rôles ───────────────────────────

/** Rôles métier (identiques à ROLES de workflow.ts, vérifié par rbac.test.ts). */
export const ROLES_RBAC = ["gerant", "administration", "technique", "atelier", "finance"] as const;
/** Pseudo-rôle des comptes sans aucun rôle métier. */
export const SANS_ROLE = "aucun" as const;

export const PROFILS = [...ROLES_RBAC, SANS_ROLE] as const;
export type Profil = (typeof PROFILS)[number];

export const PROFIL_LABELS: Record<Profil, string> = {
  gerant: "Gérant",
  administration: "Administration",
  technique: "Service technique",
  atelier: "Atelier",
  finance: "Finance",
  aucun: "Sans rôle métier",
};

export function estProfil(v: unknown): v is Profil {
  return typeof v === "string" && (PROFILS as readonly string[]).includes(v);
}

/** Profils effectifs d'un utilisateur : ses rôles métier connus, sinon « aucun ». */
export function profilsDe(roles: unknown): Profil[] {
  const connus = Array.isArray(roles) ? ROLES_RBAC.filter((r) => roles.includes(r)) : [];
  return connus.length ? connus : [SANS_ROLE];
}

// ─────────────────────────── Modules et actions ───────────────────────────

export const ACTIONS = ["lecture", "ecriture", "suppression"] as const;
export type Action = (typeof ACTIONS)[number];

export const ACTION_LABELS: Record<Action, string> = {
  lecture: "Voir",
  ecriture: "Créer / modifier",
  suppression: "Supprimer",
};

export interface ModuleDef {
  id: string;
  label: string;
  description: string;
  /** Actions qui ont un sens pour ce module (les autres ne sont pas proposées). */
  actions: readonly Action[];
  /** Réservé à l'administrateur, non modifiable. */
  verrouille?: boolean;
}

export const MODULES = [
  { id: "dashboard", label: "Tableau de bord", description: "Indicateurs de la page d'accueil", actions: ["lecture"] },
  { id: "file", label: "Ma file", description: "Commandes avec une action à faire", actions: ["lecture"] },
  { id: "atelier", label: "Pipeline — technique et atelier", description: "Onglet du pipeline, du tracé à la forme prête (liste et kanban) : tracé, lancement, fin de production, réception", actions: ["lecture"] },
  { id: "pipeline", label: "Pipeline — vue globale", description: "Tous les statuts ; une commande s'y déplace librement, sans les contrôles de la procédure", actions: ["lecture"] },
  { id: "commercial", label: "Pipeline — commercial", description: "Onglet du pipeline, de la demande reçue à la commande confirmée : accusé, devis, validation, envoi, réponse du client", actions: ["lecture"] },
  { id: "logistique", label: "Pipeline — logistique", description: "Onglet du pipeline, de la forme prête à la livraison : BL, retrait, livreur, livraison confirmée", actions: ["lecture"] },
  { id: "encaissement", label: "Pipeline — finance", description: "Onglet du pipeline, de la remise au client à la clôture : encaissement, facture, clôture", actions: ["lecture"] },
  { id: "commandes", label: "Commandes", description: "Liste, fiche, pipeline, création, modification", actions: ["lecture", "ecriture", "suppression"] },
  { id: "procedure", label: "Actions de la procédure", description: "Faire avancer une commande (le rôle exigé par chaque étape reste vérifié)", actions: ["ecriture"] },
  { id: "fichiers", label: "Fichiers et documents", description: "Dessins, documents joints, aperçus", actions: ["lecture", "ecriture", "suppression"] },
  { id: "devis", label: "Devis", description: "Création, validation, conversion en commande", actions: ["lecture", "ecriture", "suppression"] },
  { id: "livraisons", label: "Bons de livraison", description: "Émission et suivi des BL", actions: ["lecture", "ecriture", "suppression"] },
  { id: "factures", label: "Factures", description: "Émission et consultation des factures", actions: ["lecture", "ecriture"] },
  { id: "paiements", label: "Paiements et versements", description: "Encaissements, versements, crédit client", actions: ["lecture", "ecriture", "suppression"] },
  { id: "finances", label: "Finances", description: "Créances, encours, export CSV", actions: ["lecture"] },
  { id: "clients", label: "Clients et CRM", description: "Fiches clients, interactions", actions: ["lecture", "ecriture", "suppression"] },
  { id: "articles", label: "Articles", description: "Catalogue, stock, consommations", actions: ["lecture", "ecriture", "suppression"] },
  { id: "traces", label: "Base de tracés", description: "Archive des tracés", actions: ["lecture"] },
  { id: "indicateurs", label: "Indicateurs", description: "Indicateurs de la procédure", actions: ["lecture"] },
  { id: "analyse", label: "Business Analyse", description: "Tableaux d'analyse des ventes", actions: ["lecture"] },
  { id: "processus", label: "Processus", description: "Documentation de la procédure", actions: ["lecture"] },
  { id: "import", label: "Mise à jour (import Excel)", description: "Importer le fichier de suivi", actions: ["lecture", "ecriture"] },
  { id: "parametres", label: "Paramètres", description: "Listes et réglages de l'application", actions: ["lecture", "ecriture", "suppression"] },
  { id: "utilisateurs", label: "Utilisateurs, rôles et permissions", description: "Réservé à l'administrateur", actions: ["lecture", "ecriture", "suppression"], verrouille: true },
] as const satisfies readonly ModuleDef[];

export type ModuleId = (typeof MODULES)[number]["id"];

export function getModule(id: string): ModuleDef | undefined {
  return (MODULES as readonly ModuleDef[]).find((m) => m.id === id);
}

export type Droits = Record<Action, boolean>;
export type MatriceProfil = Record<ModuleId, Droits>;
export type Matrice = Record<Profil, MatriceProfil>;

/** Forme compacte stockée dans le jeton de session : { commandes: "rwd", devis: "r", … } */
export type DroitsCompacts = Partial<Record<ModuleId, string>>;

// ─────────────────────────── Droits par défaut ───────────────────────────

const LETTRES: Record<Action, string> = { lecture: "r", ecriture: "w", suppression: "d" };

function lire(spec: Partial<Record<ModuleId, string>>): MatriceProfil {
  const out = {} as MatriceProfil;
  for (const m of MODULES) {
    const s = spec[m.id] ?? "";
    out[m.id] = nettoyerDroits(m.id, {
      lecture: s.includes("r"),
      ecriture: s.includes("w"),
      suppression: s.includes("d"),
    });
  }
  return out;
}

const TOUT_SAUF_UTILISATEURS = Object.fromEntries(
  MODULES.filter((m) => !("verrouille" in m)).map((m) => [m.id, "rwd"])
) as Partial<Record<ModuleId, string>>;

export const DROITS_PAR_DEFAUT: Matrice = {
  gerant: lire(TOUT_SAUF_UTILISATEURS),
  administration: lire({
    dashboard: "r", file: "r", pipeline: "r", commercial: "r", logistique: "r", commandes: "rw", procedure: "w", fichiers: "rwd", devis: "rw",
    livraisons: "rw", factures: "rw", paiements: "rw", finances: "r", clients: "rw",
    articles: "r", traces: "r", indicateurs: "r", processus: "r", parametres: "r",
  }),
  technique: lire({
    dashboard: "r", file: "r", atelier: "r", commandes: "r", procedure: "w", fichiers: "rwd", devis: "r",
    clients: "r", articles: "r", traces: "r", indicateurs: "r", processus: "r", parametres: "r",
  }),
  atelier: lire({
    dashboard: "r", file: "r", atelier: "r", commandes: "r", procedure: "w", fichiers: "rw", articles: "r",
    traces: "r", processus: "r", parametres: "r",
  }),
  finance: lire({
    dashboard: "r", file: "r", pipeline: "r", encaissement: "r", commandes: "r", procedure: "w", fichiers: "r", devis: "r",
    livraisons: "r", factures: "rw", paiements: "rw", finances: "r", clients: "rw",
    indicateurs: "r", analyse: "r", processus: "r", parametres: "r",
  }),
  aucun: lire({ dashboard: "r", processus: "r" }),
};

/** Ne garde que les actions valides du module ; « modifier / supprimer » implique « voir ». */
export function nettoyerDroits(moduleId: ModuleId, d: Partial<Droits>): Droits {
  const mod = getModule(moduleId)!;
  const ok = (a: Action) => mod.actions.includes(a) && Boolean(d[a]);
  const ecriture = ok("ecriture");
  const suppression = ok("suppression");
  const lecture = ok("lecture") || (mod.actions.includes("lecture") && (ecriture || suppression));
  return { lecture, ecriture, suppression };
}

export function compacter(m: MatriceProfil): DroitsCompacts {
  const out: DroitsCompacts = {};
  for (const mod of MODULES) {
    const s = ACTIONS.filter((a) => m[mod.id][a]).map((a) => LETTRES[a]).join("");
    if (s) out[mod.id] = s;
  }
  return out;
}

/** Cumule les droits de plusieurs profils (un utilisateur peut avoir plusieurs rôles métier). */
export function cumuler(matrice: Matrice, profils: readonly Profil[]): DroitsCompacts {
  const out: DroitsCompacts = {};
  for (const mod of MODULES) {
    const s = ACTIONS.filter((a) => profils.some((p) => matrice[p][mod.id][a]))
      .map((a) => LETTRES[a])
      .join("");
    if (s) out[mod.id] = s;
  }
  return out;
}

// ─────────────────────────── Routes → modules ───────────────────────────

interface Rule {
  pattern: RegExp;
  module: ModuleId;
  /**
   * API seulement : la lecture (GET) est ouverte à tout utilisateur connecté, car ces
   * données servent aussi aux autres écrans (listes déroulantes, fiches liées, file…).
   * Seules l'écriture et la suppression sont alors contrôlées par le module.
   */
  lectureLibre?: boolean;
}

// Ordre important : la première règle qui correspond s'applique.
const RULES: Rule[] = [
  // ── API ──
  { pattern: /^\/api\/(utilisateurs|roles)(\/|$)/, module: "utilisateurs" },
  { pattern: /^\/api\/commandes\/[^/]+\/actions(\/|$)/, module: "procedure", lectureLibre: true },
  { pattern: /^\/api\/commandes\/ordre-kanban(\/|$)/, module: "procedure" },
  { pattern: /^\/api\/commandes\/[^/]+\/(paiement|finance)(\/|$)/, module: "paiements" },
  { pattern: /^\/api\/commandes\/[^/]+\/(fichiers|documents|archive)(\/|$)/, module: "fichiers", lectureLibre: true },
  { pattern: /^\/api\/commandes\/[^/]+\/devis(\/|$)/, module: "devis" },
  { pattern: /^\/api\/commandes(\/|$)/, module: "commandes", lectureLibre: true },
  { pattern: /^\/api\/apercu(\/|$)/, module: "fichiers", lectureLibre: true },
  { pattern: /^\/api\/devis(\/|$)/, module: "devis" },
  { pattern: /^\/api\/bons-livraison(\/|$)/, module: "livraisons", lectureLibre: true },
  { pattern: /^\/api\/factures(\/|$)/, module: "factures" },
  { pattern: /^\/api\/clients\/[^/]+\/(versements|credit|finances)(\/|$)/, module: "paiements" },
  { pattern: /^\/api\/clients(\/|$)/, module: "clients", lectureLibre: true },
  { pattern: /^\/api\/finances\/versements(\/|$)/, module: "paiements" },
  { pattern: /^\/api\/finances(\/|$)/, module: "finances" },
  { pattern: /^\/api\/articles(\/|$)/, module: "articles", lectureLibre: true },
  { pattern: /^\/api\/traces(\/|$)/, module: "traces" },
  { pattern: /^\/api\/indicateurs(\/|$)/, module: "indicateurs" },
  { pattern: /^\/api\/analyse(\/|$)/, module: "analyse" },
  { pattern: /^\/api\/import(\/|$)/, module: "import" },
  { pattern: /^\/api\/parametres(\/|$)/, module: "parametres", lectureLibre: true },
  { pattern: /^\/api\/file(\/|$)/, module: "file", lectureLibre: true },
  { pattern: /^\/api\/atelier(\/|$)/, module: "atelier" },
  { pattern: /^\/api\/logistique(\/|$)/, module: "logistique" },
  { pattern: /^\/api\/pipeline\/commercial(\/|$)/, module: "commercial" },
  { pattern: /^\/api\/pipeline\/finance(\/|$)/, module: "encaissement" },
  { pattern: /^\/api\/stats(\/|$)/, module: "dashboard" },

  // ── Pages (sous /app) ──
  { pattern: /^\/app\/(utilisateurs|roles)(\/|$)/, module: "utilisateurs" },
  { pattern: /^\/app\/(commandes|kanban)(\/|$)/, module: "commandes" },
  { pattern: /^\/app\/devis(\/|$)/, module: "devis" },
  { pattern: /^\/app\/livraisons(\/|$)/, module: "livraisons" },
  { pattern: /^\/app\/factures(\/|$)/, module: "factures" },
  { pattern: /^\/app\/finances\/versements(\/|$)/, module: "paiements" },
  { pattern: /^\/app\/finances(\/|$)/, module: "finances" },
  { pattern: /^\/app\/(clients|crm)(\/|$)/, module: "clients" },
  { pattern: /^\/app\/articles(\/|$)/, module: "articles" },
  { pattern: /^\/app\/traces(\/|$)/, module: "traces" },
  { pattern: /^\/app\/indicateurs(\/|$)/, module: "indicateurs" },
  { pattern: /^\/app\/analyse(\/|$)/, module: "analyse" },
  { pattern: /^\/app\/processus(\/|$)/, module: "processus" },
  { pattern: /^\/app\/import(\/|$)/, module: "import" },
  { pattern: /^\/app\/parametres(\/|$)/, module: "parametres" },
  { pattern: /^\/app\/file(\/|$)/, module: "file" },
  { pattern: /^\/app\/atelier(\/|$)/, module: "atelier" }, // ancienne adresse, redirigée vers l'onglet du pipeline
  // Impressions : rattachées au module du document imprimé
  { pattern: /^\/app\/imprimer\/devis(\/|$)/, module: "devis" },
  { pattern: /^\/app\/imprimer\/bon-livraison(\/|$)/, module: "livraisons" },
  { pattern: /^\/app\/imprimer\/facture(\/|$)/, module: "factures" },
  { pattern: /^\/app\/imprimer\/recu(\/|$)/, module: "paiements" },
  { pattern: /^\/app\/imprimer(\/|$)/, module: "commandes" },
  { pattern: /^\/app\/?$/, module: "dashboard" },
];

function actionDeMethode(method: string): Action {
  const m = method.toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return "lecture";
  if (m === "DELETE") return "suppression";
  return "ecriture";
}

/** Le jeu de droits a-t-il cette action sur ce module ? */
export function peut(droits: DroitsCompacts | null | undefined, module: ModuleId, action: Action): boolean {
  return (droits?.[module] ?? "").includes(LETTRES[action]);
}

/** Module qui gouverne ce chemin (undefined : route non rattachée). */
export function moduleDe(pathname: string): ModuleId | undefined {
  return RULES.find((r) => r.pattern.test(pathname))?.module;
}

/**
 * L'utilisateur peut-il appeler `method` sur `pathname` ?
 * `droits` vient de la session ; s'il manque (session ouverte avant le RBAC),
 * on recalcule les droits par défaut à partir des rôles métier.
 */
export function canAccess(
  user: { estAdmin: boolean; roles?: unknown; droits?: DroitsCompacts | null },
  pathname: string,
  method = "GET"
): boolean {
  if (user.estAdmin) return true;

  const action = actionDeMethode(method);
  const rule = RULES.find((r) => r.pattern.test(pathname));

  // Route non rattachée (ex. page « accès refusé ») : lecture pour tous, écriture réservée à l'admin.
  if (!rule) return action === "lecture";

  const mod = getModule(rule.module)!;
  if (mod.verrouille) return false;
  if (action === "lecture" && rule.lectureLibre) return true;

  const d = user.droits ?? cumuler(DROITS_PAR_DEFAUT, profilsDe(user.roles));
  return peut(d, rule.module, action);
}

type Utilisateur = { estAdmin: boolean; roles?: unknown; droits?: DroitsCompacts | null };

const droitsEffectifs = (u: Utilisateur) => u.droits ?? cumuler(DROITS_PAR_DEFAUT, profilsDe(u.roles));

/** Même test que canAccess pour un module, utilisable dans un écran (onglets de la fiche commande). */
export function autorise(u: Utilisateur, module: ModuleId, action: Action = "lecture"): boolean {
  return u.estAdmin || peut(droitsEffectifs(u), module, action);
}

/**
 * Montants (prix, versé, reste à payer, devis, chiffre d'affaires, créances) : visibles
 * de qui lit les devis, les paiements ou les finances. L'atelier, par défaut, n'en voit aucun.
 */
export function voitMontants(u: Utilisateur): boolean {
  if (u.estAdmin) return true;
  const d = droitsEffectifs(u);
  return peut(d, "devis", "lecture") || peut(d, "paiements", "lecture") || peut(d, "finances", "lecture");
}

/** Colonnes d'argent de la table commandes (noms SQL, tels que renvoyés par les requêtes brutes). */
const COLONNES_MONTANTS = ["prix_chip7", "prix_public", "verse", "reste_a_payer", "statut_financier", "facture_active", "avec_facture"];

/** Retire les montants d'une ligne commande pour qui ne doit pas les voir. */
export function masquerMontants<T extends Record<string, unknown>>(ligne: T, voit: boolean): T {
  if (voit) return ligne;
  const copie: Record<string, unknown> = { ...ligne };
  for (const c of COLONNES_MONTANTS) delete copie[c];
  return copie as T;
}
