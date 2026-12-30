/**
 * FIN-46: last week at a glance (Monday to Sunday). Pure, so it can be tested;
 * GET /api/metrics/week feeds it the rows.
 */

import { isCounted } from "@/lib/ledger"

const pad = (n: number) => String(n).padStart(2, "0")
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Monday of the week before the one `now` is in, and the Monday before that (YYYY-MM-DD). */
export function lastWeekStart(now: Date): { start: string; end: string; prevStart: string } {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const sinceMonday = (d.getDay() + 6) % 7 // Mon 0 … Sun 6
  const thisMonday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - sinceMonday)
  const start = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - 7)
  const end = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - 1)
  const prevStart = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7)
  return { start: ymd(start), end: ymd(end), prevStart: ymd(prevStart) }
}

export interface WeekRow {
  type: string
  status?: string | null
  amount: number | string
  date: string
  description?: string | null
  counterparty?: string | null
  categories?: { name: string } | { name: string }[] | null
}

export interface WeekSummary {
  start: string
  end: string
  total: number
  count: number
  prevTotal: number
  /** Percent change against the week before, or null when that week had no spending. */
  change: number | null
  topCategory: { name: string; amount: number } | null
  biggest: { what: string; amount: number; date: string } | null
}

const r2 = (n: number) => Math.round(n * 100) / 100
const catName = (c: WeekRow["categories"]) => (Array.isArray(c) ? c[0]?.name : c?.name) ?? "Others"

/** Summarises `rows` (which may cover both weeks) for the week starting `start`. */
export function weekSummary(rows: WeekRow[], start: string, end: string, prevStart: string): WeekSummary {
  const spend = rows.filter((r) => r.type === "expense" && isCounted(r))
  const inWeek = spend.filter((r) => r.date >= start && r.date <= end)
  const prev = spend.filter((r) => r.date >= prevStart && r.date < start)

  const total = r2(inWeek.reduce((s, r) => s + Number(r.amount), 0))
  const prevTotal = r2(prev.reduce((s, r) => s + Number(r.amount), 0))

  const byCat = new Map<string, number>()
  for (const r of inWeek) byCat.set(catName(r.categories), (byCat.get(catName(r.categories)) ?? 0) + Number(r.amount))
  const top = [...byCat.entries()].sort((a, b) => b[1] - a[1])[0]

  const big = [...inWeek].sort((a, b) => Number(b.amount) - Number(a.amount))[0]

  return {
    start,
    end,
    total,
    count: inWeek.length,
    prevTotal,
    change: prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null,
    topCategory: top ? { name: top[0], amount: r2(top[1]) } : null,
    biggest: big
      ? { what: big.description?.trim() || big.counterparty?.trim() || catName(big.categories), amount: r2(Number(big.amount)), date: big.date }
      : null,
  }
}
