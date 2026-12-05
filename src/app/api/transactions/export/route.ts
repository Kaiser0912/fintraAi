import { getAuthUser } from "@/utils/supabase/auth";
import { getRequestDb } from "@/utils/supabase/db";
export const dynamic = "force-dynamic";

// Streams every transaction for the signed-in user as a CSV download.
// Columns match what the import route expects, so an export can be edited and
// re-imported round-trip (import ignores the extra columns). The extra
// columns make it a full copy of your data (FIN-21): what you paid, splits,
// who paid, transfers, status and where each entry came from.

function csvCell(value: unknown): string {
  const s = value == null ? "" : String(value);
  // Quote if the cell contains a comma, quote, or newline; double inner quotes.
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function GET() {
  const user = await getAuthUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const userId = user.id;

  const db = await getRequestDb();
  const { data, error } = await db
    .from("transactions")
    .select("date, type, amount, description, paid_amount, split_total, split_people, split_payer, transfer_direction, counterparty, status, source, needs_purpose, categories(name)")
    .eq("user_id", userId)
    .order("date", { ascending: false });

  if (error) {
    console.error("[GET /api/transactions/export]", error);
    return new Response("Internal Server Error", { status: 500 });
  }

  const header = [
    "Date", "Type", "Category", "Amount", "Description",
    "Paid amount", "Split total", "Split people", "Paid by", "Transfer direction",
    "Paid to", "Status", "Source", "Needs purpose",
  ];
  const lines = [header.join(",")];
  for (const row of data ?? []) {
    const cat = Array.isArray(row.categories) ? row.categories[0] : row.categories;
    lines.push(
      [
        csvCell(String(row.date).split("T")[0]),
        csvCell(row.type),
        csvCell((cat as { name?: string } | null)?.name ?? ""),
        csvCell(Number(row.amount)),
        csvCell(row.description ?? ""),
        csvCell(row.paid_amount == null ? "" : Number(row.paid_amount)),
        csvCell(row.split_total == null ? "" : Number(row.split_total)),
        csvCell(row.split_people ?? ""),
        csvCell(row.split_payer ?? ""),
        csvCell(row.transfer_direction ?? ""),
        csvCell(row.counterparty ?? ""),
        csvCell(row.status ?? ""),
        csvCell(row.source ?? ""),
        csvCell(row.needs_purpose ? "yes" : ""),
      ].join(",")
    );
  }

  // Prepend a UTF-8 BOM so Excel reads ₹/non-ASCII notes correctly.
  const body = "﻿" + lines.join("\r\n") + "\r\n";
  const today = new Date().toISOString().split("T")[0];

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fintra-transactions-${today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
