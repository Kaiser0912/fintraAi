import { NextResponse } from "next/server";
import { getAuthUser } from "@/utils/supabase/auth";
import { getRequestDb } from "@/utils/supabase/db";
import { purposeShare } from "@/lib/purposeMetric";
export const dynamic = "force-dynamic";

// GET /api/metrics/purpose?month=YYYY-MM (FIN-38): share of the month's
// payments logged with a purpose. The client sends its own month so the
// phone's time zone decides where a month starts.
export async function GET(request: Request) {
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ message: "Not signed in" }, { status: 401 });

  const param = new URL(request.url).searchParams.get("month");
  const now = new Date();
  const [y, m] = param && /^\d{4}-(0[1-9]|1[0-2])$/.test(param)
    ? param.split("-").map(Number)
    : [now.getFullYear(), now.getMonth() + 1];
  const pad = (n: number) => String(n).padStart(2, "0");
  const start = `${y}-${pad(m)}-01`;
  const end = `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;

  const db = await getRequestDb();
  const { data, error } = await db
    .from("transactions")
    .select("type, status, description, needs_purpose, split_payer, counterparty, payee_id")
    .eq("user_id", user.id)
    .eq("type", "expense")
    .eq("status", "paid")
    .gte("date", start)
    .lte("date", end);

  if (error) {
    console.error("[GET /api/metrics/purpose]", error.code, error.message);
    return NextResponse.json({ message: "Couldn't load" }, { status: 500 });
  }
  // Payee names, to tell a real purpose from the payee name Pay saves when you skip it.
  const ids = [...new Set((data ?? []).map((r) => r.payee_id).filter(Boolean))] as string[];
  const names = new Map<string, { name: string | null; upi_id: string | null }>();
  if (ids.length) {
    const { data: payees } = await db.from("payees").select("id, name, upi_id").eq("user_id", user.id).in("id", ids);
    for (const p of payees ?? []) names.set(p.id, { name: p.name, upi_id: p.upi_id });
  }
  const rows = (data ?? []).map((r) => ({ ...r, payees: r.payee_id ? names.get(r.payee_id) ?? null : null }));
  return NextResponse.json({ month: `${y}-${pad(m)}`, ...purposeShare(rows) });
}
