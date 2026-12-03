"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

export default function ArticleLayout({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const pathname = usePathname();
  const [nom, setNom] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/articles/${id}`)
      .then((r) => r.json())
      .then((a) => setNom(a?.designation ?? null))
      .catch(() => setNom(null));
  }, [id]);

  const base = `/app/articles/${id}`;
  const onglets = [
    { href: base, label: "Infos" },
    { href: `${base}/consommations`, label: "Consommations" },
    { href: `${base}/prevision`, label: "Prévision" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/app/articles" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />
          Articles
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">{nom ?? "Article"}</h1>
      </div>
      <div className="flex gap-1 border-b">
        {onglets.map((o) => (
          <Link
            key={o.href}
            href={o.href}
            className={cn(
              "-mb-px border-b-2 px-4 py-2 text-sm font-medium",
              pathname === o.href ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {o.label}
          </Link>
        ))}
      </div>
      {children}
    </div>
  );
}
