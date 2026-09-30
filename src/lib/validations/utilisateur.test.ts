import { describe, expect, it, vi } from "vitest";

// formatErreurZod (lib/api) : forme de la réponse 400 ; ni base ni session dans ces tests.
vi.mock("../db", () => ({ db: {} }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

import { formatErreurZod } from "../api";
import { interactionSchema } from "./interaction";
import { utilisateurCreationSchema, utilisateurUpdateSchema } from "./utilisateur";

const erreur = (schema: { safeParse: (v: unknown) => any }, corps: unknown) => {
  const r = schema.safeParse(corps);
  expect(r.success).toBe(false);
  return formatErreurZod(r.error);
};

describe("utilisateurCreationSchema (POST /api/utilisateurs)", () => {
  it("identifiants seuls : accès user, actif, aucun rôle métier", () => {
    expect(utilisateurCreationSchema.parse({ username: " atelier1 ", password: " secret " })).toEqual({
      username: "atelier1",
      password: " secret ",
      nom: null,
      role: "user",
      roles: [],
      actif: true,
    });
  });

  it("formulaire complet : rôles métier inconnus écartés, dans l'ordre de la procédure", () => {
    expect(
      utilisateurCreationSchema.parse({
        username: "nadia",
        password: "x",
        nom: "Nadia B.",
        role: "admin",
        roles: ["finance", "pirate", "gerant", 3],
        actif: false,
      })
    ).toEqual({ username: "nadia", password: "x", nom: "Nadia B.", role: "admin", roles: ["gerant", "finance"], actif: false });
  });

  it("identifiants manquants : message d'origine, écrit une seule fois", () => {
    for (const corps of [{}, { username: "a" }, { password: "x" }, { username: "  ", password: "" }, { username: null, password: 3 }]) {
      expect(erreur(utilisateurCreationSchema, corps).error).toBe("Nom d'utilisateur et mot de passe requis");
    }
  });

  it("refuse les autres valeurs illisibles", () => {
    expect(
      erreur(utilisateurCreationSchema, { username: "a", password: "b", nom: 3, roles: "gerant", actif: "oui" }).fieldErrors
    ).toEqual({ nom: "Nom : texte attendu", roles: "Rôles métier : liste attendue", actif: "Actif : oui / non attendu" });
  });
});

describe("utilisateurUpdateSchema (PUT /api/utilisateurs/[id])", () => {
  it("corps vide : rien à modifier", () => {
    expect(utilisateurUpdateSchema.parse({})).toEqual({});
  });

  it("formulaire de modification : mot de passe vide conservé, nom vide effacé, username ignoré", () => {
    expect(
      utilisateurUpdateSchema.parse({ username: "nadia", nom: "", role: "user", roles: ["technique"], actif: true, password: "" })
    ).toEqual({ nom: null, role: "user", roles: ["technique"], actif: true });
    expect(utilisateurUpdateSchema.parse({ password: "nouveau", roles: null })).toEqual({ password: "nouveau", roles: [] });
  });

  it("refuse un accès vide ou des rôles qui ne sont pas une liste", () => {
    expect(erreur(utilisateurUpdateSchema, { role: "" }).error).toBe("Accès : valeur obligatoire");
    expect(erreur(utilisateurUpdateSchema, { role: null }).error).toBe("Accès : texte attendu");
    expect(erreur(utilisateurUpdateSchema, { roles: { gerant: true } }).error).toBe("Rôles métier : liste attendue");
    expect(erreur(utilisateurUpdateSchema, { password: 1234 }).error).toBe("Mot de passe : texte attendu");
  });
});

describe("interactionSchema (POST /api/clients/[id]/interactions)", () => {
  it("corps vide : appel, sans objet ni contenu ; collaborateur et date laissés à la route", () => {
    expect(interactionSchema.parse({})).toEqual({ typeInteraction: "Appel", objet: null, contenu: null });
  });

  it("échange complet", () => {
    expect(
      interactionSchema.parse({
        typeInteraction: "Email",
        objet: "Relance",
        contenu: "Devis renvoyé",
        collaborateur: "Nadia",
        dateInteraction: "2026-09-30T10:00:00Z",
      })
    ).toEqual({
      typeInteraction: "Email",
      objet: "Relance",
      contenu: "Devis renvoyé",
      collaborateur: "Nadia",
      dateInteraction: new Date("2026-09-30T10:00:00Z"),
    });
  });

  it("date illisible ou texte attendu : 400 lisible", () => {
    expect(erreur(interactionSchema, { dateInteraction: "hier" }).error).toBe("Date de l'échange invalide");
    expect(erreur(interactionSchema, { objet: 12 }).error).toBe("Objet : texte attendu");
  });
});
