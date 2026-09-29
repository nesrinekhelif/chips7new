"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { ClientForm } from "@/components/clients/client-form";

export default function NouveauClientPage() {
  const router = useRouter();
  const { toast } = useToast();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/app/clients" aria-label="Retour aux clients">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Nouveau client</h1>
          <p className="text-sm text-muted-foreground">Les champs marqués * sont obligatoires.</p>
        </div>
      </div>

      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserPlus className="h-5 w-5" />
            Fiche client
          </CardTitle>
          <CardDescription>
            Machine, marge contour et mode de paiement sont repris par défaut dans ses commandes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ClientForm
            client={null}
            onSaved={(message) => {
              toast({ title: "Client créé", description: message, variant: "success" });
              router.push("/app/clients");
              router.refresh();
            }}
            actions={(envoi) => (
              <div className="flex justify-end gap-2 border-t pt-4">
                <Button type="button" variant="outline" asChild>
                  <Link href="/app/clients">Annuler</Link>
                </Button>
                <Button type="submit" disabled={envoi}>
                  {envoi && <Loader2 className="animate-spin" />}
                  Créer le client
                </Button>
              </div>
            )}
          />
        </CardContent>
      </Card>
    </div>
  );
}
