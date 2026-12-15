"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { KanbanSquare } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AtelierBoard } from "@/components/atelier/atelier-board";
import { CommercialBoard } from "@/components/pipeline/commercial-board";
import { FinanceBoard } from "@/components/pipeline/finance-board";
import { LogistiqueBoard } from "@/components/pipeline/logistique-board";
import { PipelineGlobal } from "@/components/pipeline/pipeline-global";
import { autorise } from "@/lib/rbac";

/** Pipeline : un onglet par métier, chacun ouvert par un module des droits (Rôles et permissions). */
export default function PipelinePage() {
  const { data: session, status } = useSession();
  const utilisateur = {
    estAdmin: session?.user?.role === "admin",
    roles: session?.user?.roles,
    droits: session?.user?.droits,
  };
  const onglets = [
    // Dans l'ordre de la procédure ; la vue globale en dernier
    { id: "commercial", label: "Commercial", permis: autorise(utilisateur, "commercial") },
    { id: "atelier", label: "Technique et atelier", permis: autorise(utilisateur, "atelier") },
    { id: "logistique", label: "Logistique", permis: autorise(utilisateur, "logistique") },
    { id: "finance", label: "Finance", permis: autorise(utilisateur, "encaissement") },
    { id: "global", label: "Vue globale", permis: autorise(utilisateur, "pipeline") },
  ].filter((o) => o.permis);

  // Onglet demandé dans l'adresse (?onglet=, ex. depuis l'ancienne page /app/atelier), lu une fois
  const [demande, setDemande] = useState<string | null>(null);
  useEffect(() => setDemande(new URLSearchParams(window.location.search).get("onglet")), []);
  const onglet = demande && onglets.some((o) => o.id === demande) ? demande : onglets[0]?.id;

  return (
    <div className="space-y-6">
      <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
        <KanbanSquare className="h-6 w-6 text-primary" />
        Pipeline
      </h1>
      {status === "loading" ? null : !onglet ? (
        <p className="text-sm text-muted-foreground">Aucun pipeline n&apos;est ouvert à votre rôle.</p>
      ) : (
        <Tabs value={onglet} onValueChange={setDemande}>
          {onglets.length > 1 && (
            <TabsList className="h-auto flex-wrap justify-start">
              {onglets.map((o) => (
                <TabsTrigger key={o.id} value={o.id}>
                  {o.label}
                </TabsTrigger>
              ))}
            </TabsList>
          )}
          <TabsContent value="commercial">
            <CommercialBoard />
          </TabsContent>
          <TabsContent value="finance">
            <FinanceBoard />
          </TabsContent>
          <TabsContent value="global">
            <PipelineGlobal />
          </TabsContent>
          <TabsContent value="atelier">
            <AtelierBoard />
          </TabsContent>
          <TabsContent value="logistique">
            <LogistiqueBoard />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
