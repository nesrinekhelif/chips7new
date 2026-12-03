"use client";

import { useParams } from "next/navigation";
import { ConsommationsView } from "@/components/articles/consommations-view";

export default function ConsommationsArticlePage() {
  const { id } = useParams<{ id: string }>();
  return <ConsommationsView articleFixe={parseInt(id, 10)} />;
}
