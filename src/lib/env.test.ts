import { describe, expect, it } from "vitest";
import { analyserEnv, ErreurEnv, SECRETS_PAR_DEFAUT } from "./env";

const SECRET = "a".repeat(40);
const prod = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://x/y",
  NEXTAUTH_SECRET: SECRET,
  NEXTAUTH_URL: "https://chip7.example",
};

describe("analyserEnv", () => {
  it("tolère un environnement vide en développement et en test", () => {
    expect(analyserEnv({ NODE_ENV: "development" }).NODE_ENV).toBe("development");
    expect(() => analyserEnv({ NODE_ENV: "test" })).not.toThrow();
    expect(() => analyserEnv({})).not.toThrow();
  });

  it("accepte le secret par défaut hors production", () => {
    expect(() => analyserEnv({ NODE_ENV: "development", NEXTAUTH_SECRET: SECRETS_PAR_DEFAUT[0] })).not.toThrow();
  });

  it("refuse une NEXTAUTH_URL mal formée même en développement", () => {
    expect(() => analyserEnv({ NODE_ENV: "development", NEXTAUTH_URL: "pas une url" })).toThrow(ErreurEnv);
  });

  it("accepte une configuration de production correcte", () => {
    expect(analyserEnv(prod).NEXTAUTH_URL).toBe("https://chip7.example");
  });

  it("refuse en production un secret court, par défaut ou absent", () => {
    expect(() => analyserEnv({ ...prod, NEXTAUTH_SECRET: "court" })).toThrow(/32 caractères/);
    expect(() => analyserEnv({ ...prod, NEXTAUTH_SECRET: undefined })).toThrow(/32 caractères/);
    expect(() => analyserEnv({ ...prod, NEXTAUTH_SECRET: SECRETS_PAR_DEFAUT[0] })).toThrow(/par défaut/);
  });

  it("refuse en production une base ou une URL d'application manquante", () => {
    expect(() => analyserEnv({ ...prod, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
    expect(() => analyserEnv({ ...prod, NEXTAUTH_URL: undefined })).toThrow(/NEXTAUTH_URL/);
  });

  it("liste tous les problèmes", () => {
    try {
      analyserEnv({ NODE_ENV: "production" });
      expect.unreachable();
    } catch (e) {
      expect((e as ErreurEnv).problemes.length).toBeGreaterThanOrEqual(3);
    }
  });
});
