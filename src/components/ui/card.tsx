"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

// Cartes repliables : sous <CartesRepliables>, chaque carte munie d'un en-tête se replie
// (contenu et pied masqués, mais conservés montés pour ne pas perdre les saisies en cours).
const RepliableContext = React.createContext<{ ouvertes: boolean } | null>(null);
const EtatCarteContext = React.createContext<{ ouvert: boolean; basculer: () => void } | null>(null);

function CartesRepliables({ ouvertes = false, children }: { ouvertes?: boolean; children: React.ReactNode }) {
  const valeur = React.useMemo(() => ({ ouvertes }), [ouvertes]);
  return <RepliableContext.Provider value={valeur}>{children}</RepliableContext.Provider>;
}

const Card = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, children, ...props }, ref) => {
  const repliable = React.useContext(RepliableContext);
  const [ouvert, setOuvert] = React.useState(repliable?.ouvertes ?? true);
  // Ouverture demandée après coup (ex. arrivée sur une section précise) : la carte s'ouvre
  React.useEffect(() => {
    if (repliable?.ouvertes) setOuvert(true);
  }, [repliable?.ouvertes]);
  const etat = React.useMemo(
    () => (repliable ? { ouvert, basculer: () => setOuvert((o) => !o) } : null),
    [repliable, ouvert]
  );
  return (
    <div
      ref={ref}
      className={cn(
        "rounded-lg border bg-card text-card-foreground shadow-level-1 transition-shadow",
        className
      )}
      {...props}
    >
      <EtatCarteContext.Provider value={etat}>
        {/* Les cartes imbriquées ne sont pas repliables */}
        <RepliableContext.Provider value={null}>{children}</RepliableContext.Provider>
      </EtatCarteContext.Provider>
    </div>
  );
});
Card.displayName = "Card";

const CardHeader = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, children, onClick, ...props }, ref) => {
  const etat = React.useContext(EtatCarteContext);
  if (!etat) {
    return (
      <div
        ref={ref}
        className={cn("flex flex-col space-y-1.5 p-5", className)}
        onClick={onClick}
        {...props}
      >
        {children}
      </div>
    );
  }
  return (
    <div
      ref={ref}
      className={cn("relative flex flex-col space-y-1.5 p-5 pr-14 cursor-pointer select-none", className)}
      onClick={(e) => {
        onClick?.(e);
        // Les commandes placées dans l'en-tête (boutons, listes…) gardent leur propre effet
        const cible = e.target as HTMLElement;
        if (e.defaultPrevented || cible.closest("button, a, input, select, textarea, label, [role=button]")) return;
        etat.basculer();
      }}
      {...props}
    >
      {children}
      <button
        type="button"
        aria-expanded={etat.ouvert}
        aria-label={etat.ouvert ? "Replier" : "Déplier"}
        title={etat.ouvert ? "Replier" : "Déplier"}
        onClick={etat.basculer}
        className="absolute right-4 top-4 !mt-0 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground"
      >
        <ChevronDown className={cn("h-5 w-5 transition-transform", etat.ouvert && "rotate-180")} />
      </button>
    </div>
  );
});
CardHeader.displayName = "CardHeader";

const CardTitle = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      "text-lg font-semibold leading-none tracking-tight",
      className
    )}
    {...props}
  />
));
CardTitle.displayName = "CardTitle";

const CardDescription = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
));
CardDescription.displayName = "CardDescription";

const CardContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => {
  const etat = React.useContext(EtatCarteContext);
  return (
    <div ref={ref} className={cn("p-5 pt-0", className, etat && !etat.ouvert && "hidden")} {...props} />
  );
});
CardContent.displayName = "CardContent";

const CardFooter = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => {
  const etat = React.useContext(EtatCarteContext);
  return (
    <div
      ref={ref}
      className={cn("flex items-center p-5 pt-0", className, etat && !etat.ouvert && "hidden")}
      {...props}
    />
  );
});
CardFooter.displayName = "CardFooter";

// Carte en cours de chargement : occupe la place de la carte définitive (en-tête + description)
// pour que la fiche ne saute pas quand les données arrivent
function CarteEnChargement({ icone, titre }: { icone?: React.ReactNode; titre: string }) {
  return (
    <Card className="cmyk-border-top" aria-busy="true">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {icone}
          {titre}
        </CardTitle>
        <CardDescription>
          <span className="block h-4 w-56 max-w-full animate-pulse rounded bg-muted" />
        </CardDescription>
      </CardHeader>
    </Card>
  );
}

export {
  CartesRepliables,
  CarteEnChargement,
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardDescription,
  CardContent,
};
