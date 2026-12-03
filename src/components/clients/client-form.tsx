"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { clientSchema, normalizeMode } from "@/lib/validations/client";
import { peutDeroger } from "@/lib/credit";
import { MODES } from "@/lib/modes";
import { ListeSelect, useListe } from "@/components/parametres/liste-select";
import type { ClientRow } from "./clients-view";

// Formulaire client (création ou modification), partagé par la page « Nouveau client »
// et le dialogue ClientFormDialog (modification, création rapide depuis une commande).

const selectClass = "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

type FormValues = {
  nom: string;
  personnel: string;
  telephone: string;
  email: string;
  localisation: string;
  adresse: string;
  typeMachine: string;
  contour: string;
  modePaiement: string;
  coefficientMarge: string;
  plafondCreance: string;
  delaiPaiementJours: string;
};

function toFormValues(client: ClientRow | null, nomInitial = ""): FormValues {
  const mode = client ? String(normalizeMode(client.modePaiement)) : MODES[0];
  return {
    nom: client?.nom ?? nomInitial,
    personnel: client?.personnel ?? "",
    telephone: client?.telephone ?? "",
    email: client?.email ?? "",
    localisation: client?.localisation ?? "",
    adresse: client?.adresse ?? "",
    typeMachine: client?.typeMachine ?? "",
    contour: client?.contour ?? "",
    modePaiement: (MODES as readonly string[]).includes(mode) ? mode : MODES[0],
    coefficientMarge: String(client?.coefficientMarge ?? 1),
    plafondCreance: client?.plafondCreance != null ? String(client.plafondCreance) : "",
    delaiPaiementJours: client?.delaiPaiementJours != null ? String(client.delaiPaiementJours) : "",
  };
}

/**
 * Valeurs lues au montage : pour repartir de zéro (autre client, nouvelle ouverture),
 * remonter le composant (`key`). Les boutons sont fournis par `actions` (reçoit l'état d'envoi).
 */
export function ClientForm({
  client,
  nomInitial,
  onSaved,
  actions,
  className,
}: {
  /** null = création */
  client: ClientRow | null;
  /** Création : nom pré-rempli (ex. la recherche qui n'a rien trouvé). */
  nomInitial?: string;
  /** `id` : identifiant du client créé ou modifié. */
  onSaved: (message: string, id: number) => void;
  actions: (envoi: boolean) => React.ReactNode;
  className?: string;
}) {
  const [serverError, setServerError] = useState<string | null>(null);
  const { data: session } = useSession();
  // Plafond et délai de paiement : modifiables par le gérant ou l'administrateur seulement (contrôlé aussi par l'API)
  const peutRegler = peutDeroger(session?.user?.roles ?? [], session?.user?.role === "admin");
  const typesMachine = useListe("types-machine");
  const margesContour = useListe("marges-contour");
  const {
    register,
    handleSubmit,
    setError,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(clientSchema),
    defaultValues: toFormValues(client, nomInitial),
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    const isEdit = client !== null;
    try {
      const res = await fetch(isEdit ? `/api/clients/${client.id}` : "/api/clients", {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Erreurs de validation renvoyées par l'API → rattachées aux champs
        const fieldErrors: Record<string, string> = data.fieldErrors ?? {};
        for (const [field, message] of Object.entries(fieldErrors)) {
          if (field in values) setError(field as keyof FormValues, { message });
        }
        setServerError(data.error || `Erreur ${res.status}`);
        return;
      }
      onSaved(isEdit ? `« ${values.nom} » mis à jour` : `« ${values.nom} » créé`, isEdit ? client.id : data.id);
    } catch {
      setServerError("Impossible de joindre le serveur");
    }
  });

  return (
    <form
      onSubmit={(e) => {
        // Dans un dialogue (portail), React fait remonter l'événement jusqu'au formulaire
        // parent éventuel (nouvelle commande) : on l'arrête ici
        e.stopPropagation();
        onSubmit(e);
      }}
      className={className ?? "space-y-4"}
      noValidate
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nom *" error={errors.nom?.message} htmlFor="nom">
          <Input id="nom" autoFocus {...register("nom")} aria-invalid={!!errors.nom} />
        </Field>
        <Field label="Personnel (contact)" error={errors.personnel?.message} htmlFor="personnel">
          <Input id="personnel" {...register("personnel")} />
        </Field>
        <Field label="Téléphone" error={errors.telephone?.message} htmlFor="telephone">
          <Input id="telephone" type="tel" {...register("telephone")} />
        </Field>
        <Field label="Email" error={errors.email?.message} htmlFor="email">
          <Input id="email" type="email" {...register("email")} aria-invalid={!!errors.email} />
        </Field>
        <Field label="Localisation" error={errors.localisation?.message} htmlFor="localisation">
          <Input id="localisation" {...register("localisation")} />
        </Field>
        <Field label="Type de machine" error={errors.typeMachine?.message} htmlFor="typeMachine">
          <ListeSelect
            id="typeMachine"
            liste="types-machine"
            valeurs={typesMachine}
            value={watch("typeMachine")}
            onChange={(v) => setValue("typeMachine", v, { shouldDirty: true })}
            className={selectClass}
          />
        </Field>
        <Field label="Marge contour" error={errors.contour?.message} htmlFor="contour">
          <ListeSelect
            id="contour"
            liste="marges-contour"
            valeurs={margesContour}
            value={watch("contour")}
            onChange={(v) => setValue("contour", v, { shouldDirty: true })}
            className={selectClass}
          />
        </Field>
        <Field label="Mode de paiement" error={errors.modePaiement?.message} htmlFor="modePaiement">
          <select id="modePaiement" {...register("modePaiement")} className={selectClass}>
            {MODES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Coefficient de marge" error={errors.coefficientMarge?.message} htmlFor="coefficientMarge">
          <Input
            id="coefficientMarge"
            inputMode="decimal"
            {...register("coefficientMarge")}
            aria-invalid={!!errors.coefficientMarge}
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plafond de créance (DA HT)" error={errors.plafondCreance?.message} htmlFor="plafondCreance">
          <Input
            id="plafondCreance"
            inputMode="decimal"
            placeholder="Pas de limite"
            disabled={!peutRegler}
            {...register("plafondCreance")}
            aria-invalid={!!errors.plafondCreance}
          />
          <p className="text-xs text-muted-foreground">
            Encours maximal autorisé. Vide : pas de limite ; 0 : paiement d&apos;avance.
          </p>
        </Field>
        <Field label="Délai de paiement (jours)" error={errors.delaiPaiementJours?.message} htmlFor="delaiPaiementJours">
          <Input
            id="delaiPaiementJours"
            inputMode="numeric"
            placeholder="Pas de limite"
            disabled={!peutRegler}
            {...register("delaiPaiementJours")}
            aria-invalid={!!errors.delaiPaiementJours}
          />
          <p className="text-xs text-muted-foreground">
            Au-delà, une commande impayée bloque les nouvelles confirmations. Vide : pas de limite.
          </p>
        </Field>
      </div>
      <Field label="Adresse" error={errors.adresse?.message} htmlFor="adresse">
        <Textarea id="adresse" rows={2} {...register("adresse")} />
      </Field>

      {serverError && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {serverError}
        </p>
      )}

      {actions(isSubmitting)}
    </form>
  );
}

function Field({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
