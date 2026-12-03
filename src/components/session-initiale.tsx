"use client";

import type { Session } from "next-auth";
import { SessionProvider } from "next-auth/react";

/**
 * Fournit aux composants clients la session déjà lue par le serveur : pas d'état « non connecté »
 * transitoire (en-tête « Utilisateur », liens admin masqués) ni d'appel /api/auth/session au montage.
 * Pas de rechargement au retour sur l'onglet : la session JWT dure 12 h.
 */
export function SessionInitiale({ session, children }: { session: Session; children: React.ReactNode }) {
  return (
    <SessionProvider session={session} refetchOnWindowFocus={false}>
      {children}
    </SessionProvider>
  );
}
