"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import {
  Inbox,
  LayoutDashboard,
  Package,
  KanbanSquare,
  FileText,
  Boxes,
  Users,
  Wallet,
  BarChart3,
  Upload,
  BookOpen,
  UserCog,
  ChevronsLeft,
  ChevronsRight,
  Settings,
  FolderArchive,
  Gauge,
  Truck,
  Receipt,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/layout/logo";
import { canAccess, type DroitsCompacts } from "@/lib/rbac";

// Visibilité des entrées : droits « Voir » du module (page « Rôles et permissions »)
type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
};

/** Entrée « Ma file » : badge = commandes avec une action prête (GET /api/file?compte=1). */
const HREF_FILE = "/app/file";
/** Rafraîchissement du badge « Ma file ». */
const RAFRAICHISSEMENT_FILE_MS = 60_000;

const navItems: NavItem[] = [
  { href: "/app", label: "Tableau de bord", icon: LayoutDashboard },
  { href: "/app/kanban", label: "Pipeline", icon: KanbanSquare },
  { href: "/app/clients", label: "Clients", icon: Users },
  { href: "/app/devis", label: "Devis", icon: FileText },
  { href: "/app/commandes", label: "Commandes", icon: Package },
  { href: "/app/livraisons", label: "Bons de livraison", icon: Truck },
  { href: "/app/factures", label: "Factures", icon: Receipt },
  { href: "/app/finances", label: "Finances", icon: Wallet },
  { href: HREF_FILE, label: "Ma file", icon: Inbox },
  { href: "/app/articles", label: "Articles", icon: Boxes },
  { href: "/app/traces", label: "Base de tracés", icon: FolderArchive },
  { href: "/app/indicateurs", label: "Indicateurs", icon: Gauge },
  { href: "/app/analyse", label: "Business Analyse", icon: BarChart3 },
  { href: "/app/processus", label: "Processus", icon: BookOpen },
  { href: "/app/import", label: "Mise à jour", icon: Upload },
  { href: "/app/parametres", label: "Paramètres", icon: Settings },
  { href: "/app/utilisateurs", label: "Utilisateurs", icon: UserCog },
  { href: "/app/roles", label: "Rôles et permissions", icon: ShieldCheck },
];

export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const { data: session } = useSession();
  const [aFaire, setAFaire] = useState<number | null>(null);
  const connecte = !!session;

  // Badge « Ma file » : au chargement, à chaque changement de page et toutes les 60 s
  useEffect(() => {
    if (!connecte) return;
    let actif = true;
    const charger = async () => {
      try {
        const res = await fetch("/api/file?compte=1");
        const data = await res.json().catch(() => null);
        if (actif && res.ok && typeof data?.total === "number") setAFaire(data.total);
      } catch {
        // Badge simplement non mis à jour
      }
    };
    charger();
    const t = setInterval(charger, RAFRAICHISSEMENT_FILE_MS);
    return () => {
      actif = false;
      clearInterval(t);
    };
  }, [connecte, pathname]);

  // Compteur repris dans le titre de l'onglet : « (3) CHIP7 — … »
  useEffect(() => {
    const titre = document.title.replace(/^\(\d+\+?\) /, "");
    document.title = aFaire ? `(${aFaire > 99 ? "99+" : aFaire}) ${titre}` : titre;
  }, [aFaire, pathname]);

  const user = (session?.user ?? {}) as { role?: string; roles?: string[]; droits?: DroitsCompacts };
  const acces = { estAdmin: user.role === "admin", roles: user.roles, droits: user.droits };
  const visibles = navItems.filter((item) => canAccess(acces, item.href));

  return (
    <>
      {/* Mobile overlay */}
      {!collapsed && (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setCollapsed(true)}
        />
      )}

      <aside
        className={cn(
          "fixed left-0 top-0 z-40 flex h-screen flex-col transition-all duration-300",
          "bg-gradient-to-br from-[#00658e] to-[#b40063]",
          collapsed ? "-translate-x-full md:translate-x-0 md:w-0" : "w-64"
        )}
      >
        {/* Logo */}
        <div className="flex items-center gap-3 border-b border-white/20 px-5 py-5">
          <Logo className="h-10 w-10" />
          {!collapsed && (
            <div className="flex-1">
              <span className="text-lg font-bold text-white">CHIP7</span>
              <p className="text-xs text-white/70">Formes de découpe</p>
            </div>
          )}
        </div>

        {/* Nav */}
        <nav className="scrollbar-thin flex-1 overflow-y-auto py-3">
          {visibles.map((item) => {
            const active =
              item.href === "/app"
                ? pathname === "/app"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "group flex items-center gap-3 px-5 py-2.5 text-sm font-medium transition-all",
                  active
                    ? "bg-white/20 text-white border-l-4 border-white"
                    : "text-white/80 hover:bg-white/10 hover:text-white border-l-4 border-transparent"
                )}
                title={collapsed ? item.label : undefined}
              >
                <item.icon className="h-5 w-5 shrink-0" />
                <span className={cn(collapsed && "hidden", "truncate")}>
                  {item.label}
                </span>
                {item.href === HREF_FILE && !!aFaire && !collapsed && (
                  <span
                    className="ml-auto rounded-full bg-white px-2 py-0.5 text-xs font-bold text-[#b40063]"
                    title={`${aFaire} commande${aFaire > 1 ? "s" : ""} avec une action prête`}
                  >
                    {aFaire > 99 ? "99+" : aFaire}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Collapse toggle (desktop) */}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="hidden md:flex items-center gap-2 border-t border-white/20 px-5 py-3 text-sm text-white/70 hover:bg-white/10 hover:text-white transition-colors"
        >
          {collapsed ? (
            <ChevronsRight className="h-4 w-4" />
          ) : (
            <>
              <ChevronsLeft className="h-4 w-4" />
              <span>Réduire</span>
            </>
          )}
        </button>
      </aside>

      {/* Mobile toggle button */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className="fixed top-3 left-3 z-50 flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-white shadow-md md:hidden"
      >
        {collapsed ? <ChevronsRight className="h-5 w-5" /> : <ChevronsLeft className="h-5 w-5" />}
      </button>
    </>
  );
}
