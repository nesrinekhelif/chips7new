import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lireCorps, route } from "@/lib/api";
import { DEVIS } from "@/lib/devis";
import { creerNouvelleVersion } from "@/lib/devis-serveur";
import { appliquerTentative, emettreDocuments } from "@/lib/documents-serveur";
import { peutDeroger } from "@/lib/credit";
import { controlerAction, resumeCredit } from "@/lib/credit-serveur";
import { chargerDossier } from "@/lib/dossier";
import { autorise, voitMontants } from "@/lib/rbac";
import { annulerFacture, emettreFacture } from "@/lib/factures-serveur";
import { libererTropPercu, recalculerCommandes } from "@/lib/finances";
import { actionSchema } from "@/lib/validations/commande";
import {
  STATUTS,
  actionsDisponibles,
  etapeCourante,
  getAction,
  peutAgir,
  statutCible,
  verifier,
  type Saisie,
} from "@/lib/workflow";

// Actions de la procédure (lib/workflow) : seul chemin pour faire avancer une commande (et son devis).
// Dans la même transaction : effets commande / devis, avenant, tentative de livraison, documents figés (OP, BL),
// facture (émission / annulation), historique.

export const GET = route<{ id: string }>(async ({ id, session, droits }) => {
  const charge = await chargerDossier(id);
  if (!charge) return NextResponse.json({ error: "Commande introuvable" }, { status: 404 });
  const { dossier } = charge;
  const { roles, estAdmin } = droits;

  const disponibles = actionsDisponibles(dossier);
  const voit = voitMontants({ ...droits, droits: session.user.droits });
  return NextResponse.json({
    statut: dossier.statut,
    etape: etapeCourante(dossier),
    actions: await Promise.all(
      disponibles.map(async (a) => ({
        id: a.id,
        label: a.label,
        description: a.description,
        etape: a.etape,
        vers: a.vers ?? null,
        variante: a.variante ?? "default",
        roles: a.roles,
        champs: a.champs ?? [],
        conditions: a.conditions?.(dossier) ?? [],
        avertissements: voit ? (a.avertissements?.(dossier) ?? []) : [],
        autorise: peutAgir(a, roles, estAdmin),
        // Contrôle de crédit client (lib/credit) : affiché avant la confirmation, la dérogation se saisit dans le dialogue
        credit:
          voit && a.controleCredit && dossier.clientId !== null
            ? await resumeCredit(a.controleCredit, id, dossier.clientId, peutDeroger(roles, estAdmin))
            : null,
      }))
    ),
  });
});

export const POST = route<{ id: string }>(async ({ req, id, session, droits }) => {
  // Forme du corps (lib/validations/commande) ; les contrôles métier restent dans verifier()
  const corps = await lireCorps(req, actionSchema);
  const action = getAction(corps.action);
  if (!action) return NextResponse.json({ error: "Action inconnue" }, { status: 400 });
  // Déplacement libre (sans contrôle de procédure) : réservé à la vue globale du pipeline
  if (action.id === "deplacer" && !autorise({ ...droits, droits: session.user.droits }, "pipeline")) {
    return NextResponse.json({ error: "Déplacement libre réservé à la vue globale du pipeline" }, { status: 403 });
  }
  const saisie: Saisie = corps.saisie;

  const charge = await chargerDossier(id);
  if (!charge) return NextResponse.json({ error: "Commande introuvable" }, { status: 404 });
  const { commande, devis, devisAccepteId, dossier } = charge;

  const { roles, estAdmin, nom } = droits;
  if (!peutAgir(action, roles, estAdmin)) {
    return NextResponse.json(
      { error: `Action « ${action.label} » réservée à : ${action.roles.join(", ") || "l’administrateur"}` },
      { status: 403 }
    );
  }

  const controle = verifier(action, dossier, saisie);
  if (!controle.ok) {
    return NextResponse.json({ error: controle.erreurs.join(" · "), erreurs: controle.erreurs }, { status: 400 });
  }

  // Crédit client : plafond de créance et délai de paiement. Franchi → refus (409), sauf dérogation motivée
  // du gérant ou de l'administrateur, tracée dans l'historique.
  let derogation: string | null = null;
  if (action.controleCredit && commande.clientId !== null) {
    const credit = await controlerAction(action.controleCredit, id, commande.clientId);
    if (credit.bloque) {
      const peut = peutDeroger(roles, estAdmin);
      const motif = String(saisie.motifDerogation ?? "").trim();
      if (!peut || saisie.derogation !== true || !motif) {
        const suite = !peut
          ? "Dérogation réservée au gérant ou à l'administrateur"
          : "Cochez la dérogation et indiquez un motif pour passer outre";
        return NextResponse.json(
          {
            error: `Crédit client : ${credit.raisons.join(" · ")} — ${suite}`,
            creditBloque: true,
            raisons: credit.raisons,
            peutDeroger: peut,
          },
          { status: 409 }
        );
      }
      derogation = `Dérogation crédit client par ${nom} : ${motif} (${credit.raisons.join(" ; ")})`;
    }
  }

  const ctx = { maintenant: new Date(), par: nom };
  const effets = action.effets?.(dossier, saisie, ctx) ?? {};
  const nouveauStatut = statutCible(action, saisie) ?? commande.statut;
  // Effets sur le devis courant (sans devis : commande ancienne, seuls les effets commande s'appliquent)
  const effetsDevis: Record<string, unknown> = devis ? (action.effetsDevis?.(dossier, saisie, ctx) ?? {}) : {};
  if (devis && action.nouvelleVersionDevis) effetsDevis.statut = DEVIS.REMPLACE;

  const demandes = action.documents?.(dossier, saisie, ctx) ?? [];

  const emis = await db.$transaction(async (tx) => {
    // Changement de colonne : la position dans l'ancienne colonne du pipeline ne vaut plus
    const ordre = nouveauStatut !== commande.statut ? { ordreKanban: null } : {};
    await tx.commande.update({ where: { id }, data: { ...effets, ...ordre, statut: nouveauStatut } });
    if (devis && Object.keys(effetsDevis).length > 0) {
      await tx.devis.update({ where: { id: devis.id }, data: effetsDevis });
    }
    if (devis && action.nouvelleVersionDevis) {
      await creerNouvelleVersion(tx, devis.id, commande.numeroCommande);
    }
    // Avenant : copie de la version acceptée (qui reste en vigueur) ; à la validation, l'ancienne est remplacée
    if (action.avenant === "etablir" && devisAccepteId) {
      const motif = String(saisie.motif ?? "").trim();
      await creerNouvelleVersion(tx, devisAccepteId, commande.numeroCommande, { motif });
    }
    if (action.avenant === "valider" && devis) {
      await tx.devis.updateMany({
        where: { commandeId: id, statut: DEVIS.ACCEPTE, id: { not: devis.id } },
        data: { statut: DEVIS.REMPLACE },
      });
    }
    if (action.tentative) await appliquerTentative(tx, id, action.tentative, saisie, ctx, commande);
    // Instantanés construits après les effets (type de lame, adresse, délai…)
    const documents = await emettreDocuments(tx, id, demandes, ctx);
    const numeros = documents.map((d) => d.numero);
    if (action.facture === "emettre") numeros.push((await emettreFacture(tx, id, ctx)).numero);
    if (action.facture === "annuler") await annulerFacture(tx, id, String(saisie.motif ?? ""), ctx);
    const commentaire = action.commentaire?.(dossier, saisie) ?? action.label;
    const detail = numeros.length > 0 ? `${commentaire} — ${numeros.join(", ")} émis` : commentaire;
    await tx.historiqueStatut.create({
      data: {
        commandeId: id,
        ancienStatut: commande.statut,
        nouveauStatut,
        action: action.id,
        par: nom,
        commentaire: derogation ? `${detail} — ${derogation}` : detail,
      },
    });
    return numeros;
  });

  // Le montant a pu changer (validation du devis ou d'un avenant) : recalculer versé / reste à payer
  if ("prixChip7" in effets) await recalculerCommandes([id]);

  // Commande annulée (refus du client, abandon) : plus rien n'est dû, ce qui a été versé est détaché de la
  // commande et redevient un crédit du client, utilisable sur ses autres commandes (lib/finances)
  if (nouveauStatut === STATUTS.ANNULEE && commande.statut !== STATUTS.ANNULEE) {
    await libererTropPercu(id, "Commande annulée", nom);
  }

  return NextResponse.json({ message: action.label, ancienStatut: commande.statut, nouveauStatut, documents: emis });
});
