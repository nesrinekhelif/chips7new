import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

// Page affichée par le middleware quand le rôle de l'utilisateur ne donne pas accès à une page.
export default function AccesRefusePage() {
  return (
    <div className="mx-auto max-w-lg pt-10">
      <Card>
        <CardContent className="space-y-4 p-8 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-[#b40063]" />
          <h1 className="text-xl font-bold">Accès refusé</h1>
          <p className="text-sm text-muted-foreground">
            Votre rôle ne donne pas accès à cette page. Si vous en avez besoin, demandez à un
            administrateur d'ajuster vos droits dans « Rôles et permissions ».
          </p>
          <p className="text-sm">
            Utilisez le menu à gauche pour aller vers les pages qui vous sont ouvertes, ou{" "}
            <Link href="/app/processus" className="font-medium text-[#00658e] underline">
              consultez la procédure
            </Link>
            .
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
