"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { clientSchema, normalizeMode } from "@/lib/validations/client";
import { MODES } from "@/lib/modes";
import { ListeSelect, useListe } from "@/components/parametres/liste-select";
import type { ClientRow } from "./clients-view";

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
  };
}

export function ClientFormDialog({
  open,
  client,
  nomInitial,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  /** null = création */
  client: ClientRow | null;
  /** Création : nom pré-rempli (ex. la recherche qui n'a rien trouvé). */
  nomInitial?: string;
  onOpenChange: (open: boolean) => void;
  /** `id` : identifiant du client créé ou modifié. */
  onSaved: (message: string, id: number) => void;
}) {
  const [serverError, setServerError] = useState<string | null>(null);
  const typesMachine = useListe("types-machine");
  const margesContour = useListe("marges-contour");
  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(clientSchema),
    defaultValues: toFormValues(client, nomInitial),
  });

  // Recharger les valeurs à chaque ouverture (création vierge ou client à modifier)
  useEffect(() => {
    if (open) {
      reset(toFormValues(client, nomInitial));
      setServerError(null);
    }
  }, [open, client, nomInitial, reset]);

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
    <Dialog open={open} onOpenChange={(o) => !isSubmitting && onOpenChange(o)}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{client ? "Modifier le client" : "Nouveau client"}</DialogTitle>
          <DialogDescription>
            {client ? client.nom : "Les champs marqués * sont obligatoires."}
          </DialogDescription>
        </DialogHeader>

        <form
          id="client-form"
          onSubmit={(e) => {
            // Le dialogue est rendu dans un portail, mais React fait remonter l'événement
            // jusqu'au formulaire parent éventuel (nouvelle commande) : on l'arrête ici
            e.stopPropagation();
            onSubmit(e);
          }}
          className="space-y-4"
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
              <select
                id="modePaiement"
                {...register("modePaiement")}
                className={selectClass}
              >
                {MODES.map((m) => (
                  <option key={m} value={m}>{m}</option>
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
          <Field label="Adresse" error={errors.adresse?.message} htmlFor="adresse">
            <Textarea id="adresse" rows={2} {...register("adresse")} />
          </Field>

          {serverError && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
              {serverError}
            </p>
          )}
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
            Annuler
          </Button>
          <Button type="submit" form="client-form" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />}
            {client ? "Enregistrer" : "Créer le client"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
