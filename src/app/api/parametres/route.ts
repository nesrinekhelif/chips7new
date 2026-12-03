import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { lireCorps, route } from "@/lib/api";
import { getParametres } from "@/lib/parametres";
import { modeleValide } from "@/lib/numerotation";

// Paramètres généraux (ligne unique id = 1) : TVA, validité et délai d'envoi des devis,
// acompte par défaut, délai maximal par étape (« Ma file »), coordonnées de l'entreprise.

/** Texte facultatif : chaîne vide → null. */
const texte = z
  .string()
  .trim()
  .max(500)
  .nullish()
  .transform((v) => (v ? v : null));

const parametresSchema = z.object({
  tauxTva: z.coerce.number({ invalid_type_error: "Taux de TVA invalide" }).min(0, "Taux de TVA : 0 à 100 %").max(100, "Taux de TVA : 0 à 100 %"),
  validiteDevisJ: z.coerce.number().int("Validité : nombre entier de jours").min(1, "Validité du devis : 1 à 365 jours").max(365, "Validité du devis : 1 à 365 jours"),
  delaiEnvoiDevisH: z.coerce.number().int("Délai : nombre entier d'heures").min(1, "Délai d'envoi : 1 à 720 heures").max(720, "Délai d'envoi : 1 à 720 heures"),
  acomptePctDefaut: z.coerce.number().min(0, "Acompte : 0 à 100 %").max(100, "Acompte : 0 à 100 %"),
  // Facultatif : absent, la valeur enregistrée est conservée
  delaiMaxEtapeJ: z.coerce.number().int("Délai : nombre entier de jours").min(1, "Délai par étape : 1 à 60 jours").max(60, "Délai par étape : 1 à 60 jours").optional(),
  raisonSociale: z.string().trim().min(1, "Raison sociale obligatoire").max(200),
  adresse: texte,
  telephone: texte,
  email: z
    .string()
    .trim()
    .email("Adresse e-mail invalide")
    .or(z.literal(""))
    .nullish()
    .transform((v) => (v ? v : null)),
  identifiantFiscal: texte,
  // Facultatifs : absents, les valeurs enregistrées sont conservées
  factureModele: z
    .string()
    .trim()
    .refine(modeleValide, "Modèle invalide : il doit contenir {NNNNN} (numéro) et {AA} ou {AAAA} (année)")
    .optional(),
  factureNumeroDepart: z.coerce
    .number()
    .int("Numéro de départ : nombre entier")
    .min(1, "Numéro de départ : 1 minimum")
    .max(999999999, "Numéro de départ trop grand")
    .optional(),
});

export const GET = route(async () => NextResponse.json(await getParametres()));

export const PUT = route(
  async ({ req }) => {
    const data = await lireCorps(req, parametresSchema);
    const parametres = await db.parametres.upsert({
      where: { id: 1 },
      create: { id: 1, ...data },
      update: data,
    });
    return NextResponse.json(parametres);
  },
  { roles: ["gerant"], refus: "Réservé au gérant et aux administrateurs" }
);
