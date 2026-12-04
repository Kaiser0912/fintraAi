// Activity filters (FIN-29): date, type (any of), category (any of), search.
// Turned into /api/transactions query params.

export type DateOpt = "any" | "month" | "7d" | "last" | "custom"
export type Kind = "spent" | "income" | "split" | "transfer" | "needs"

export interface Filters {
  date: DateOpt
  from: string // YYYY-MM-DD, custom only
  to: string
  kinds: Kind[]
  cats: string[]
}

export const EMPTY_FILTERS: Filters = { date: "any", from: "", to: "", kinds: [], cats: [] }

export const DATE_OPTS: [DateOpt, string][] = [
  ["any", "Any time"],
  ["month", "This month"],
  ["7d", "Last 7 days"],
  ["last", "Last month"],
  ["custom", "Custom"],
]

export const KIND_OPTS: [Kind, string][] = [
  ["spent", "Spent"],
  ["income", "Income"],
  ["split", "Splits"],
  ["transfer", "Transfers"],
  ["needs", "Needs purpose"],
]

const ymd = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function dateRange(f: Filters): { start: string; end: string } | null {
  const now = new Date()
  switch (f.date) {
    case "month":
      return { start: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), end: ymd(new Date(now.getFullYear(), now.getMonth() + 1, 0)) }
    case "7d":
      return { start: ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)), end: ymd(now) }
    case "last":
      return { start: ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), end: ymd(new Date(now.getFullYear(), now.getMonth(), 0)) }
    case "custom":
      return f.from && f.to ? (f.from <= f.to ? { start: f.from, end: f.to } : { start: f.to, end: f.from }) : null
    default:
      return null
  }
}

export function toParams(f: Filters, search: string): URLSearchParams {
  const p = new URLSearchParams()
  const r = dateRange(f)
  if (r) {
    p.set("startDate", r.start)
    p.set("endDate", r.end)
  }
  if (f.kinds.length) p.set("kinds", f.kinds.join(","))
  if (f.cats.length) p.set("categoryIds", f.cats.join(","))
  if (search.trim()) p.set("search", search.trim())
  return p
}

const fmt = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })

/** Removable chips for the active filters. */
export function chips(
  f: Filters,
  categoryName: (id: string) => string
): { key: string; label: string; remove: (f: Filters) => Filters }[] {
  const out: { key: string; label: string; remove: (f: Filters) => Filters }[] = []
  if (f.date !== "any" && (f.date !== "custom" || (f.from && f.to))) {
    out.push({
      key: "date",
      label: f.date === "custom" ? `${fmt(f.from)} – ${fmt(f.to)}` : DATE_OPTS.find((o) => o[0] === f.date)![1],
      remove: (x) => ({ ...x, date: "any", from: "", to: "" }),
    })
  }
  for (const k of f.kinds)
    out.push({ key: `k:${k}`, label: KIND_OPTS.find((o) => o[0] === k)![1], remove: (x) => ({ ...x, kinds: x.kinds.filter((y) => y !== k) }) })
  for (const c of f.cats)
    out.push({ key: `c:${c}`, label: categoryName(c), remove: (x) => ({ ...x, cats: x.cats.filter((y) => y !== c) }) })
  return out
}
