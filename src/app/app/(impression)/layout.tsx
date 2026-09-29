import { BarreImpression } from "@/components/impression/barre-outils";
import "@/components/impression/impression.css";

// Documents imprimables (/app/imprimer/…) : sans menu ni en-tête, fond blanc.
// Chaque page contrôle la session (lib/impression-serveur `sessionImpression`).

export default function ImpressionLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white text-black print:min-h-0">
      <BarreImpression />
      <main className="px-2 py-6 sm:px-4 print:p-0">{children}</main>
    </div>
  );
}
