"use client";

import { useParams } from "next/navigation";
import { ArticleEdition } from "@/components/articles/article-form";

export default function ModifierArticlePage() {
  const { id } = useParams<{ id: string }>();
  return <ArticleEdition id={parseInt(id, 10)} />;
}
