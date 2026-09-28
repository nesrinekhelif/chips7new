"use client";

import { Button } from "@/components/ui/button";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex h-[calc(100vh-200px)] flex-col items-center justify-center gap-4">
      <div className="text-center">
        <h2 className="text-xl font-bold text-destructive">Une erreur est survenue</h2>
        <p className="mt-2 text-sm text-muted-foreground">{error.message}</p>
        {error.digest && (
          <p className="mt-1 text-xs text-muted-foreground">ID: {error.digest}</p>
        )}
      </div>
      <Button onClick={reset}>Reessayer</Button>
    </div>
  );
}
