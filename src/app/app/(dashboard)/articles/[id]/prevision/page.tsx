"use client";

import { useParams } from "next/navigation";
import { PrevisionView } from "@/components/articles/prevision-view";

export default function PrevisionArticlePage() {
  const { id } = useParams<{ id: string }>();
  return <PrevisionView articleId={parseInt(id, 10)} />;
}
