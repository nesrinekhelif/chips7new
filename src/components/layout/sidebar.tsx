"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useSession } from "next-auth/react";
import {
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
  Scissors,
  Settings,
} from "lucide-react";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  /** Réservé aux administrateurs. */
  adminOnly?: boolean;
  /** Réservé à ces rôles métier (un administrateur voit toujours l'entrée). */
  roles?: string[];
};

const navItems: NavItem[] = [
  { href: "/app", label: "Tableau de bord", icon: LayoutDashboard },
  { href: "/app/commandes", label: "Commandes", icon: Package },
  { href: "/app/kanban", label: "Pipeline", icon: KanbanSquare },
  { href: "/app/devis", label: "Devis", icon: FileText },
  { href: "/app/articles", label: "Articles", icon: Boxes },
  { href: "/app/clients", label: "Clients", icon: Users },
  { href: "/app/finances", label: "Finances", icon: Wallet },
  { href: "/app/analyse", label: "Business Analyse", icon: BarChart3 },
  { href: "/app/import", label: "Mise à jour", icon: Upload },
  { href: "/app/processus", label: "Processus", icon: BookOpen },
  { href: "/app/parametres", label: "Paramètres", icon: Settings, roles: ["gerant"] },
  { href: "/app/utilisateurs", label: "Utilisateurs", icon: UserCog, adminOnly: true },
];

export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const { data: session } = useSession();
  const user = (session?.user ?? {}) as { role?: string; roles?: string[] };
  const estAdmin = user.role === "admin";
  const roles = Array.isArray(user.roles) ? user.roles : [];
  const visibles = navItems.filter(
    (item) =>
      estAdmin ||
      (!item.adminOnly && (!item.roles || item.roles.some((r) => roles.includes(r))))
  );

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
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/15 backdrop-blur">
            <Scissors className="h-6 w-6 text-white" />
          </div>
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
