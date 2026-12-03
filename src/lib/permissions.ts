// CHIP7 — Droits par rôle stockés en base (table role_permissions).
// Côté serveur uniquement (Prisma). Les règles et les valeurs par défaut sont dans rbac.ts.

import { db } from "./db";
import {
  ACTIONS,
  DROITS_PAR_DEFAUT,
  MODULES,
  PROFILS,
  cumuler,
  estProfil,
  getModule,
  nettoyerDroits,
  profilsDe,
  type DroitsCompacts,
  type Matrice,
  type ModuleId,
  type Profil,
} from "./rbac";

const DUREE_CACHE_MS = 30_000;
let cache: { at: number; matrice: Matrice } | null = null;

function copieDefauts(): Matrice {
  return JSON.parse(JSON.stringify(DROITS_PAR_DEFAUT));
}

/** Matrice complète : valeurs par défaut, surchargées par ce qui est en base. */
export async function chargerMatrice(): Promise<Matrice> {
  if (cache && Date.now() - cache.at < DUREE_CACHE_MS) return cache.matrice;

  const matrice = copieDefauts();
  try {
    const lignes = await db.rolePermission.findMany();
    for (const l of lignes) {
      if (!estProfil(l.role)) continue;
      const mod = getModule(l.module);
      if (!mod || mod.verrouille) continue;
      matrice[l.role][mod.id as ModuleId] = nettoyerDroits(mod.id as ModuleId, l);
    }
  } catch (e) {
    // Table absente (migration pas encore appliquée) : on garde les droits par défaut.
    console.warn("Permissions : lecture de role_permissions impossible, droits par défaut utilisés.", e);
  }

  cache = { at: Date.now(), matrice };
  return matrice;
}

/** Droits cumulés d'un utilisateur d'après ses rôles métier. */
export async function droitsDesRoles(roles: unknown): Promise<DroitsCompacts> {
  return cumuler(await chargerMatrice(), profilsDe(roles));
}

export class MatriceInvalide extends Error {}

/**
 * Enregistre la matrice envoyée par la page « Rôles et permissions ».
 * Seules les lignes qui diffèrent des valeurs par défaut sont stockées.
 */
export async function enregistrerMatrice(entree: unknown, par?: string): Promise<Matrice> {
  if (!entree || typeof entree !== "object") throw new MatriceInvalide("Matrice manquante");
  const brut = entree as Record<string, Record<string, Record<string, unknown>>>;

  const lignes: Array<{ role: Profil; module: ModuleId; lecture: boolean; ecriture: boolean; suppression: boolean }> = [];

  for (const profil of PROFILS) {
    const parModule = brut[profil];
    if (!parModule || typeof parModule !== "object") {
      throw new MatriceInvalide(`Droits manquants pour le rôle « ${profil} »`);
    }
    for (const mod of MODULES) {
      if ("verrouille" in mod) continue;
      const d = parModule[mod.id] ?? {};
      const propres = nettoyerDroits(mod.id, {
        lecture: d.lecture === true,
        ecriture: d.ecriture === true,
        suppression: d.suppression === true,
      });
      const defaut = DROITS_PAR_DEFAUT[profil][mod.id];
      if (ACTIONS.some((a) => propres[a] !== defaut[a])) {
        lignes.push({ role: profil, module: mod.id, ...propres });
      }
    }
  }

  await db.$transaction([
    db.rolePermission.deleteMany({}),
    db.rolePermission.createMany({
      data: lignes.map((l) => ({ ...l, modifiePar: par ?? null })),
    }),
  ]);

  cache = null;
  return chargerMatrice();
}

/** Revient aux droits par défaut. */
export async function reinitialiserMatrice(): Promise<Matrice> {
  await db.rolePermission.deleteMany({});
  cache = null;
  return chargerMatrice();
}
