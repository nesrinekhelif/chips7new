import Image from "next/image";
import { cn } from "@/lib/utils";

// Emblème CHIP7 (public/logo-chip7.png) — la taille se règle par className (h-10 w-10…)
export function Logo({ className }: { className?: string }) {
  return (
    <Image
      src="/logo-chip7.png"
      alt="CHIP7"
      width={256}
      height={256}
      unoptimized
      className={cn("shrink-0", className)}
    />
  );
}
