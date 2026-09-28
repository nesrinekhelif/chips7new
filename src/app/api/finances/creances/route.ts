import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { creances, encours } from "@/lib/finances";

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const url = new URL(req.url);
  const includeEncours = url.searchParams.get("encours") === "1";

  if (includeEncours) {
    const data = await encours();
    return NextResponse.json(data);
  }

  const data = await creances();
  return NextResponse.json(data);
}
