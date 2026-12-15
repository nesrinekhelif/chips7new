import { describe, expect, it } from "vitest";
import { actionDuDeplacement, colonneDe, echeance, joursRestants, trierAtelier, type EtatCommande } from "./atelier";
import { CAS_B, STATUTS } from "./workflow";

describe("atelier", () => {
  it("échéance = lancement + délai", () => {
    expect(echeance(new Date("2026-12-01T10:00:00Z"), 5)?.toISOString()).toBe("2026-12-06T10:00:00.000Z");
    expect(echeance(null, 5)).toBeNull();
    expect(echeance(new Date(), null)).toBeNull();
  });

  it("jours restants, négatif en retard", () => {
    const maintenant = new Date("2026-12-10T08:00:00Z");
    expect(joursRestants("2026-12-12T10:00:00Z", maintenant)).toBe(3);
    expect(joursRestants("2026-12-08T10:00:00Z", maintenant)).toBe(-1);
  });

  it("échéance la plus proche d'abord, sans échéance en dernier", () => {
    const f = (id: number, e: string | null) => ({ id, echeance: e });
    const tri = trierAtelier([f(1, null), f(2, "2026-12-09T00:00:00Z"), f(3, null), f(4, "2026-12-05T00:00:00Z")]);
    expect(tri.map((x) => x.id)).toEqual([4, 2, 1, 3]);
  });

  it("colonne selon l'étape technique ou de production", () => {
    const c = (o: Partial<EtatCommande>): EtatCommande => ({
      statut: STATUTS.CONFIRMEE, typeEntree: "TRACE_FOURNI", demandeTraceLe: null, traceValideLe: null,
      traceValideClientLe: null, dateFinProduction: null, ...o,
    });
    const d = new Date();
    expect(colonneDe(c({}))).toBe("trace");
    expect(colonneDe(c({ traceValideLe: d }))).toBe("lancement");
    expect(colonneDe(c({ typeEntree: CAS_B, traceValideLe: d }))).toBe("client");
    expect(colonneDe(c({ typeEntree: CAS_B, traceValideLe: d, traceValideClientLe: d }))).toBe("lancement");
    // Cas B avant devis : seulement si la conception a été demandée et pas encore validée
    expect(colonneDe(c({ statut: STATUTS.RECUE, typeEntree: CAS_B, demandeTraceLe: d }))).toBe("trace");
    expect(colonneDe(c({ statut: STATUTS.RECUE, typeEntree: CAS_B, demandeTraceLe: d, traceValideLe: d }))).toBeNull();
    expect(colonneDe(c({ statut: STATUTS.RECUE }))).toBeNull();
    expect(colonneDe(c({ statut: STATUTS.EN_PRODUCTION }))).toBe("production");
    expect(colonneDe(c({ statut: STATUTS.EN_PRODUCTION, dateFinProduction: d }))).toBe("terminee");
    expect(colonneDe(c({ statut: STATUTS.PRETE_LIVRAISON }))).toBe("prete");
  });

  it("glisser : vers l'étape suivante seulement", () => {
    expect(actionDuDeplacement("trace", "lancement")).toBe("valider_trace");
    expect(actionDuDeplacement("client", "lancement")).toBe("valider_trace_client");
    expect(actionDuDeplacement("lancement", "production")).toBe("lancer_production");
    expect(actionDuDeplacement("production", "terminee")).toBe("fin_production");
    expect(actionDuDeplacement("terminee", "prete")).toBe("receptionner");
    expect(actionDuDeplacement("trace", "production")).toBeNull();
    expect(actionDuDeplacement("terminee", "production")).toBeNull();
  });
});
