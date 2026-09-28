import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getServerSession } from "next-auth";
import { creances } from "@/lib/finances";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const rows = await creances();

  const headers = [
    "Client",
    "Téléphone",
    "Facturé",
    "Versé",
    "Avoirs",
    "Balance",
    "0-30j",
    "31-60j",
    "61-90j",
    ">90j",
    "Cmd ouvertes",
    "Plus ancienne (j)",
    "Dernier versement",
  ];

  const escape = (v: string | number | null | undefined) => {
    const s = String(v ?? "");
    if (s.includes(";") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const csv = [
    headers.map(escape).join(";"),
    ...rows.map((r) =>
      [
        r.nom,
        r.telephone || "",
        r.facture.toFixed(2),
        r.verse.toFixed(2),
        r.avoirs.toFixed(2),
        r.balance.toFixed(2),
        r.t1.toFixed(2),
        r.t2.toFixed(2),
        r.t3.toFixed(2),
        r.t4.toFixed(2),
        r.nbOuvertes,
        r.plusAncienne ?? "",
        r.dernier ?? "",
      ]
        .map(escape)
        .join(";")
    ),
  ].join("\r\n");

  return new NextResponse("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="balance_agee_${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
