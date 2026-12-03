import { z } from "zod";
import { MODES_RECEPTION } from "../bons-livraison";
import { entier, objet, texte } from "./commun";

// Corps des routes d'écriture des bons de livraison : /api/bons-livraison (POST), …/[id]/actions (POST).

const texteFacultatif = (label: string) =>
  texte(label)
    .nullish()
    .transform((v) => v?.trim() || null);

/** Création : commandes d'un même client, mode de réception, adresse (obligatoire en livraison : contrôlé au serveur). */
export const bonLivraisonSchema = objet({
  commandeIds: z
    .array(entier("Commande").positive("Commande invalide"), { invalid_type_error: "Commandes : liste attendue" })
    .min(1, "Choisissez au moins une commande"),
  modeReception: z.enum(MODES_RECEPTION, {
    errorMap: () => ({ message: "Mode de réception : retrait ou livraison" }),
  }),
  adresseLivraison: texteFacultatif("Adresse de livraison"),
  observation: texteFacultatif("Observation"),
});

/** Suivi d'un bon : remise au livreur, livraison, annulation (champs requis contrôlés au serveur). */
export const actionBonSchema = objet({
  action: z.enum(["expedier", "livrer", "annuler"], { errorMap: () => ({ message: "Action inconnue" }) }),
  livreur: texteFacultatif("Livreur").transform((v) => v ?? undefined),
  creneau: texteFacultatif("Créneau").transform((v) => v ?? undefined),
  consignes: texteFacultatif("Consignes").transform((v) => v ?? undefined),
  recuPar: texteFacultatif("Reçu par").transform((v) => v ?? undefined),
  motif: texteFacultatif("Motif").transform((v) => v ?? undefined),
});
