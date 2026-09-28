import { NextAuthOptions, Session, getServerSession } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { db } from "./db";

export const authOptions: NextAuthOptions = {
  session: {
    strategy: "jwt",
    maxAge: 12 * 60 * 60, // 12 hours
  },
  pages: {
    signIn: "/app/login",
  },
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: {
        username: { label: "Nom d'utilisateur", type: "text" },
        password: { label: "Mot de passe", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.username || !credentials?.password) return null;

        const user = await db.utilisateur.findUnique({
          where: { username: credentials.username.trim() },
        });

        if (!user || !user.actif) return null;

        const valid = await bcrypt.compare(credentials.password, user.passwordHash);
        if (!valid) return null;

        await db.utilisateur.update({
          where: { id: user.id },
          data: { dernierLogin: new Date() },
        });

        return {
          id: String(user.id),
          name: user.nom || user.username,
          role: user.role,
          roles: user.roles,
        } as any;
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = (user as any).role;
        token.roles = (user as any).roles ?? [];
        token.id = (user as any).id;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).role = token.role;
        (session.user as any).roles = token.roles ?? [];
        (session.user as any).id = token.id;
      }
      return session;
    },
  },
};

export async function getSession() {
  return getServerSession(authOptions);
}

export async function requireAuth() {
  const session = await getSession();
  if (!session) {
    throw new Error("UNAUTHORIZED");
  }
  return session;
}

/** Rôles métier de l'utilisateur connecté ; un administrateur a tous les droits. */
export function droits(session: Session | null): { roles: string[]; estAdmin: boolean; nom: string } {
  const user = (session?.user ?? {}) as { role?: string; roles?: string[]; name?: string | null };
  return {
    roles: Array.isArray(user.roles) ? user.roles : [],
    estAdmin: user.role === "admin",
    nom: user.name || "Inconnu",
  };
}

export async function requireAdmin() {
  const session = await requireAuth();
  if ((session.user as any).role !== "admin") {
    throw new Error("FORBIDDEN");
  }
  return session;
}
