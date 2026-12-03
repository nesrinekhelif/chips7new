// Augmentation des types NextAuth : identifiant, rôle principal et rôles métier portés par la session.
import type { DefaultSession, DefaultUser } from "next-auth";
import type { DefaultJWT } from "next-auth/jwt";
import type { DroitsCompacts } from "@/lib/rbac";

declare module "next-auth" {
  interface User extends DefaultUser {
    role: string;
    roles: string[];
  }

  interface Session {
    user: DefaultSession["user"] & {
      id: string;
      role: string;
      roles: string[];
      /** Droits par module (RBAC), cumulés sur les rôles métier. */
      droits: DroitsCompacts;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT extends DefaultJWT {
    id?: string;
    role?: string;
    roles?: string[];
    droits?: DroitsCompacts;
    /** Compte désactivé depuis la connexion : plus aucun droit. */
    inactif?: boolean;
  }
}
