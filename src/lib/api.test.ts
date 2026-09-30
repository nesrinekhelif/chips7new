import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

// Pas de base ni de vraie session : Prisma et getServerSession sont simulés.
vi.mock("./db", () => ({ db: {} }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

import { getServerSession } from "next-auth";
import {
  ErreurApi,
  formatErreurZod,
  lireCorps,
  lireFichier,
  lireFormulaire,
  lireId,
  refusAcces,
  reponseErreur,
  route,
} from "./api";

const sessionMock = vi.mocked(getServerSession);
const connecte = (user: Record<string, unknown>) => sessionMock.mockResolvedValue({ user, expires: "" } as any);
const requete = (corps?: string) =>
  new Request("http://localhost/api/test", { method: "POST", body: corps }) as any;

beforeEach(() => {
  sessionMock.mockReset();
});

describe("lireId", () => {
  it("lit un entier en base 10", () => {
    expect(lireId("42")).toBe(42);
    expect(lireId("007")).toBe(7);
    expect(lireId("12abc")).toBe(12); // comme parseInt
  });

  it("refuse ce qui n'est pas un nombre (400 « ID invalide »)", () => {
    for (const v of ["abc", "", undefined]) {
      try {
        lireId(v);
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(ErreurApi);
        expect((e as ErreurApi).status).toBe(400);
        expect((e as ErreurApi).message).toBe("ID invalide");
      }
    }
  });
});

describe("reponseErreur", () => {
  it("ErreurApi → { error, ...details } avec son statut", async () => {
    const r = reponseErreur(new ErreurApi(409, "Conflit", { counts: { a: 1 } }));
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "Conflit", counts: { a: 1 } });
  });

  it("ZodError → 400 { error, fieldErrors } lisible", async () => {
    const schema = z.object({ nom: z.string().min(1, "Le nom est obligatoire"), age: z.number({ invalid_type_error: "Âge invalide" }) });
    const res = schema.safeParse({ nom: "", age: "x" });
    expect(res.success).toBe(false);
    const r = reponseErreur(!res.success ? res.error : null);
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({
      error: "Le nom est obligatoire · Âge invalide",
      fieldErrors: { nom: "Le nom est obligatoire", age: "Âge invalide" },
    });
  });

  it("relance les autres erreurs (500 de Next.js inchangé)", () => {
    const e = new Error("boom");
    expect(() => reponseErreur(e)).toThrow(e);
  });
});

describe("formatErreurZod", () => {
  it("garde le premier message par champ et nomme « _ » la racine", () => {
    const err = new z.ZodError([
      { code: "custom", path: ["a", 0], message: "m1" },
      { code: "custom", path: ["a", 0], message: "m2" },
      { code: "custom", path: [], message: "racine" },
    ]);
    expect(formatErreurZod(err)).toEqual({ error: "m1 · racine", fieldErrors: { "a.0": "m1", _: "racine" } });
  });

  it("n'écrit qu'une fois un message porté par plusieurs champs", () => {
    const err = new z.ZodError([
      { code: "custom", path: ["username"], message: "Identifiants requis" },
      { code: "custom", path: ["password"], message: "Identifiants requis" },
      { code: "custom", path: ["nom"], message: "Nom invalide" },
    ]);
    expect(formatErreurZod(err)).toEqual({
      error: "Identifiants requis · Nom invalide",
      fieldErrors: { username: "Identifiants requis", password: "Identifiants requis", nom: "Nom invalide" },
    });
  });
});

describe("lireCorps", () => {
  it("renvoie le JSON brut sans schéma", async () => {
    expect(await lireCorps(requete('{"a":1}'))).toEqual({ a: 1 });
  });

  it("JSON illisible → ErreurApi 400", async () => {
    await expect(lireCorps(requete("{pas du json"))).rejects.toMatchObject({
      status: 400,
      message: "Corps de requête JSON invalide",
    });
  });

  it("valide et transforme avec le schéma", async () => {
    const schema = z.object({ nom: z.string().trim() });
    expect(await lireCorps(requete('{"nom":"  A  "}'), schema)).toEqual({ nom: "A" });
    await expect(lireCorps(requete('{"nom":3}'), schema)).rejects.toBeInstanceOf(z.ZodError);
  });
});

describe("lireFormulaire / lireFichier", () => {
  const formulaire = (champs: Record<string, string | Blob>) => {
    const f = new FormData();
    for (const [cle, v] of Object.entries(champs)) f.append(cle, v);
    return new Request("http://localhost/api/test", { method: "POST", body: f });
  };

  it("lit le fichier du champ demandé", async () => {
    const f = await lireFormulaire(formulaire({ file: new File(["abc"], "trace.dxf"), type: "TRACE_CLIENT" }));
    expect(f.get("type")).toBe("TRACE_CLIENT");
    const fichier = lireFichier(f);
    expect(fichier.name).toBe("trace.dxf");
    expect(fichier.size).toBe(3);
  });

  it("champ absent ou texte → ErreurApi 400 « Aucun fichier fourni »", async () => {
    const cas: Record<string, string | Blob>[] = [{}, { file: "pas un fichier" }, { autre: new File(["abc"], "a.txt") }];
    for (const champs of cas) {
      const f = await lireFormulaire(formulaire(champs));
      expect(() => lireFichier(f)).toThrowError(expect.objectContaining({ status: 400, message: "Aucun fichier fourni" }));
    }
  });

  it("corps qui n'est pas un formulaire → ErreurApi 400", async () => {
    await expect(lireFormulaire(requete('{"file":"x"}'))).rejects.toMatchObject({
      status: 400,
      message: "Formulaire invalide : envoi de fichier (multipart/form-data) attendu",
    });
  });
});

describe("refusAcces", () => {
  const d = (roles: string[], estAdmin = false) => ({ roles, estAdmin, nom: "X" });

  it("sans option : tout utilisateur connecté passe", () => {
    expect(refusAcces(d([]), {})).toBeNull();
  });

  it("admin : réservé aux administrateurs, message personnalisable", () => {
    expect(refusAcces(d(["gerant"]), { admin: true })).toBe("Réservé aux administrateurs");
    expect(refusAcces(d([]), { admin: true, refus: "Non" })).toBe("Non");
    expect(refusAcces(d([], true), { admin: true })).toBeNull();
  });

  it("roles : un rôle commun suffit, l'administrateur passe toujours", () => {
    expect(refusAcces(d(["finance"]), { roles: ["gerant", "finance"] })).toBeNull();
    expect(refusAcces(d(["atelier"]), { roles: ["gerant", "finance"] })).toBe("Réservé à : gerant, finance");
    expect(refusAcces(d([], true), { roles: ["gerant"] })).toBeNull();
  });
});

describe("route", () => {
  const ok = vi.fn(async (ctx: any) => Response.json({ id: ctx.id, nom: ctx.droits.nom }));
  beforeEach(() => {
    ok.mockClear();
  });

  it("401 sans session, sans appeler le handler", async () => {
    sessionMock.mockResolvedValue(null);
    const r = await route(ok)(requete(), { params: {} });
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: "Authentification requise" });
    expect(ok).not.toHaveBeenCalled();
  });

  it("403 avant la lecture de l'id si le rôle manque", async () => {
    connecte({ role: "user", roles: [] });
    const r = await route<{ id: string }>(ok, { admin: true, refus: "Interdit" })(requete(), { params: { id: "abc" } });
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: "Interdit" });
  });

  it("400 « ID invalide » si params.id n'est pas un nombre", async () => {
    connecte({ role: "user", roles: [] });
    const r = await route<{ id: string }>(ok)(requete(), { params: { id: "abc" } });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "ID invalide" });
  });

  it("passe l'id, la session et les droits au handler", async () => {
    connecte({ role: "admin", roles: [], name: "Alice" });
    const r = await route<{ id: string }>(ok, { admin: true })(requete(), { params: { id: "12" } });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ id: 12, nom: "Alice" });
  });

  it("option id : lit un autre paramètre et ignore params.id", async () => {
    connecte({ role: "user" });
    const h = route<{ id: string; fichierId: string }>(ok, { id: "fichierId" });
    expect(await (await h(requete(), { params: { id: "x", fichierId: "5" } })).json()).toMatchObject({ id: 5 });
  });

  it("route sans paramètre (contexte absent) : id indéfini", async () => {
    connecte({ role: "user" });
    const r = await route(ok)(requete());
    expect(await r.json()).toEqual({ nom: "Inconnu" });
  });

  it("traduit les ErreurApi / ZodError levées par le handler", async () => {
    connecte({ role: "user" });
    const r1 = await route(async () => {
      throw new ErreurApi(404, "Introuvable");
    })(requete());
    expect(r1.status).toBe(404);
    expect(await r1.json()).toEqual({ error: "Introuvable" });

    const r2 = await route(async ({ req }) => {
      await lireCorps(req, z.object({ n: z.number({ invalid_type_error: "n doit être un nombre" }) }));
      return Response.json({});
    })(requete('{"n":"x"}'));
    expect(r2.status).toBe(400);
    expect(await r2.json()).toEqual({ error: "n doit être un nombre", fieldErrors: { n: "n doit être un nombre" } });
  });

  it("laisse remonter les erreurs inattendues", async () => {
    connecte({ role: "user" });
    await expect(route(async () => { throw new Error("boom"); })(requete())).rejects.toThrow("boom");
  });
});
