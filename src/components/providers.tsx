"use client";

import { SessionProvider } from "next-auth/react";
import { ToastContextProvider } from "@/components/ui/toast";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    // Relit la session chaque minute : un changement de rôle ou de permissions
    // s'applique sans reconnexion.
    <SessionProvider refetchInterval={60}>
      <ToastContextProvider>{children}</ToastContextProvider>
    </SessionProvider>
  );
}
