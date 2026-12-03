import { type NextAuthOptions, type Session, getServerSession } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { db } from "./db";
import { verifierEnv } from "./env";
import { cleConnexion, limiteConnexion } from "./rate-limit";
import { droitsDesRoles } from "./permissions";

// Production : secret par défaut ou trop court = échec explicite au chargement
verifierEnv();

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

        // Trop d'échecs récents pour ce nom : refus neutre (même réponse qu'un mauvais mot de passe)
        const cle = cleConnexion(credentials.username);
        if (limiteConnexion.bloque(cle)) return null;

        const user = await db.utilisateur.findUnique({
          where: { username: credentials.username.trim() },
        });

        const valid = user && user.actif && (await bcrypt.compare(credentials.password, user.passwordHash));
        if (!user || !valid) {
          limiteConnexion.echec(cle);
          return null;
        }
        limiteConnexion.reussite(cle);

        await db.utilisateur.update({
          where: { id: user.id },
          data: { dernierLogin: new Date() },
        });

        return {
          id: String(user.id),
          name: user.nom || user.username,
          role: user.role,
          roles: user.roles,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = user.role;
        token.roles = user.roles ?? [];
        token.id = user.id;
      } else if (token.id) {
        // Relit rôle et rôles métier en base : un changement (ou une désactivation)
        // s'applique sans attendre une reconnexion.
        const dbUser = await db.utilisateur.findUnique({
          where: { id: Number(token.id) },
          select: { role: true, roles: true, actif: true },
        });
        if (dbUser && dbUser.actif) {
          token.role = dbUser.role;
          token.roles = dbUser.roles;
        } else {
          token.role = "";
          token.roles = [];
          token.inactif = true;
        }
      }
      // Droits par module (page « Rôles et permissions »), lus par le middleware et le menu.
      token.droits = token.inactif ? {} : await droitsDesRoles(token.roles);
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = token.role ?? "";
        session.user.roles = token.roles ?? [];
        session.user.id = token.id ?? "";
        session.user.droits = token.droits ?? {};
      }
      return session;
    },
  },
};

export async function getSession() {
  return getServerSession(authOptions);
}

/** Rôles métier de l'utilisateur connecté ; un administrateur a tous les droits. */
export function droits(session: Session | null): { roles: string[]; estAdmin: boolean; nom: string } {
  const user = session?.user;
  return {
    roles: Array.isArray(user?.roles) ? user.roles : [],
    estAdmin: user?.role === "admin",
    nom: user?.name || "Inconnu",
  };
}
