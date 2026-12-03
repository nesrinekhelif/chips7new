import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { canAccess } from "@/lib/rbac";

// Le site vitrine (/) est public ; seule l'application (/app) et l'API demandent une connexion
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const protectedPath =
    pathname === "/app" || pathname.startsWith("/app/") || pathname.startsWith("/api/");
  const publicPaths = ["/app/login", "/api/auth"];
  if (!protectedPath || publicPaths.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  // Check auth
  const token = await getToken({ req: request });
  if (!token) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Authentification requise" }, { status: 401 });
    }
    const url = new URL("/app/login", request.url);
    url.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(url);
  }

  // RBAC : droits par module (voir src/lib/rbac.ts) ; les contrôles métier des routes s'ajoutent
  const autorise =
    !token.inactif &&
    canAccess(
      { estAdmin: token.role === "admin", roles: token.roles, droits: token.droits },
      pathname,
      request.method
    );
  if (!autorise) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Accès refusé : votre rôle ne permet pas cette action" },
        { status: 403 }
      );
    }
    const url = new URL("/app/acces-refuse", request.url);
    url.searchParams.set("page", pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|public).*)"],
};
