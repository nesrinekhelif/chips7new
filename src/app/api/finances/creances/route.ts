import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { creances, encours } from "@/lib/finances";

export const GET = route(async ({ req }) => {
  const url = new URL(req.url);
  const includeEncours = url.searchParams.get("encours") === "1";

  if (includeEncours) {
    const data = await encours();
    return NextResponse.json(data);
  }

  const data = await creances();
  return NextResponse.json(data);
});
