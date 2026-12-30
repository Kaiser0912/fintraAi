import { NextResponse } from "next/server";
import { getAuthUser } from "@/utils/supabase/auth";
import { getRequestDb } from "@/utils/supabase/db";
import { weekSummary } from "@/lib/weekSummary";
export const dynamic = "force-dynamic";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// GET /api/metrics/week?start=&end=&prevStart= (FIN-46): last week's total,
// change vs the week before, top category and biggest payment. The phone sends
// the dates (lib/weekSummary lastWeekStart) so its own time zone decides.
export async function GET(request: Request) {
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ message: "Not signed in" }, { status: 401 });

  const p = new URL(request.url).searchParams;
  const start = p.get("start") ?? "";
  const end = p.get("end") ?? "";
  const prevStart = p.get("prevStart") ?? "";
  if (![start, end, prevStart].every((d) => DAY.test(d)) || !(prevStart < start && start <= end)) {
    return NextResponse.json({ message: "start, end and prevStart must be YYYY-MM-DD, prevStart < start <= end" }, { status: 400 });
  }

  const db = await getRequestDb();
  const { data, error } = await db
    .from("transactions")
    .select("type, status, amount, date, description, counterparty, categories(name)")
    .eq("user_id", user.id)
    .eq("type", "expense")
    .eq("status", "paid")
    .gte("date", prevStart)
    .lte("date", end);

  if (error) {
    console.error("[GET /api/metrics/week]", error.code, error.message);
    return NextResponse.json({ message: "Couldn't load" }, { status: 500 });
  }
  return NextResponse.json(weekSummary(data ?? [], start, end, prevStart));
}
