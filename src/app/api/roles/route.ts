import { NextResponse } from "next/server";
import { lireCorps, route } from "@/lib/api";
import { DROITS_PAR_DEFAUT, MODULES, PROFILS, PROFIL_LABELS } from "@/lib/rbac";
import { MatriceInvalide, chargerMatrice, enregistrerMatrice, reinitialiserMatrice } from "@/lib/permissions";

// Page « Rôles et permissions » : réservée à l'administrateur
// (le middleware le vérifie déjà, `admin: true` le revérifie ici).

async function reponse() {
  return NextResponse.json({
    roles: PROFILS.map((id) => ({ id, label: PROFIL_LABELS[id] })),
    modules: MODULES,
    matrice: await chargerMatrice(),
    defauts: DROITS_PAR_DEFAUT,
  });
}

export const GET = route(async () => reponse(), { admin: true });

export const PUT = route(
  async ({ req, session }) => {
    const corps = (await lireCorps(req)) as { matrice?: unknown } | null;
    try {
      await enregistrerMatrice(corps?.matrice, session.user?.name || undefined);
    } catch (e) {
      if (e instanceof MatriceInvalide) {
        return NextResponse.json({ error: e.message }, { status: 400 });
      }
      throw e;
    }
    return reponse();
  },
  { admin: true }
);

/** Revient aux droits par défaut. */
export const DELETE = route(
  async () => {
    await reinitialiserMatrice();
    return reponse();
  },
  { admin: true }
);
