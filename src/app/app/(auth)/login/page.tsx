"use client";

import { Suspense, useState } from "react";
import { getSession, signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Lock, User, AlertCircle } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// useSearchParams() doit être dans un <Suspense> pour le build de production
export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Uniquement une page de l'application (évite une redirection vers un site externe)
  const demande = params.get("callbackUrl") || "";
  const pageDemandee = demande.startsWith("/app/") ? demande : null;

  /** Sans page demandée : tableau de bord pour le gérant et l'administrateur, « Ma file » pour les autres rôles. */
  async function pageAccueil() {
    const user = ((await getSession())?.user ?? {}) as { role?: string; roles?: string[] };
    const roles = Array.isArray(user.roles) ? user.roles : [];
    return user.role === "admin" || roles.includes("gerant") || roles.length === 0 ? "/app" : "/app/file";
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const res = await signIn("credentials", {
      username,
      password,
      redirect: false,
    });

    if (res?.error) {
      setError("Identifiants invalides ou compte désactivé.");
      setLoading(false);
    } else if (res?.ok) {
      router.push(pageDemandee ?? (await pageAccueil()));
      router.refresh();
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#00658e] via-[#00658e] to-[#b40063] p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="mb-8 text-center">
          <Logo className="mx-auto mb-4 h-20 w-20" />
          <h1 className="text-3xl font-bold text-white">CHIP7</h1>
          <p className="mt-1 text-white/70">Gestion des formes de découpe</p>
        </div>

        {/* Card */}
        <div className="cmyk-border-top rounded-xl bg-white p-8 shadow-level-3">
          <h2 className="mb-6 text-xl font-bold text-foreground">Connexion</h2>

          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username">Nom d'utilisateur</Label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="pl-10"
                  placeholder="admin"
                  required
                  autoFocus
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Mot de passe</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-10"
                  placeholder="••••••"
                  required
                />
              </div>
            </div>

            <Button
              type="submit"
              className="w-full"
              size="lg"
              disabled={loading}
            >
              {loading ? "Connexion…" : "Se connecter"}
            </Button>
          </form>
        </div>

        <p className="mt-6 text-center text-xs text-white/50">
          Session protégée — expire après 12 h
        </p>
        <p className="mt-3 text-center text-sm">
          <Link href="/" className="text-white/80 underline-offset-4 hover:text-white hover:underline">
            ← Retour au site
          </Link>
        </p>
      </div>
    </div>
  );
}
