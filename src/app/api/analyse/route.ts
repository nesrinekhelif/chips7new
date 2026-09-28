import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { buildContext } from "@/lib/analysis";

export const GET = route(async () => {
  try {
    const context = await buildContext();
    return NextResponse.json(context);
  } catch (error: any) {
    console.error("Analysis error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
});
