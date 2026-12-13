"use client"

// FIN-29: Activity. Search, filters (sheet on phones, bar on desktop) shown as
// removable chips, and entries grouped by day. Tap an entry to edit or delete it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { SlidersHorizontal, X } from "lucide-react"
import { TransactionModal } from "@/components/common/TransactionModal"
import { useTapConfirm } from "@/lib/useTapConfirm"
import { Sheet, inr } from "@/components/shared/Sheet"
import { FilterSheet } from "./FilterSheet"
import { DATE_OPTS, EMPTY_FILTERS, KIND_OPTS, chips, toParams, type DateOpt, type Filters, type Kind } from "./filters"
import { readCache, writeCache } from "@/lib/cache"
import { ACTIVITY_PAGE } from "@/lib/tabData"

interface Category {
  id: string
  name: string
  icon: string
}

interface Tx {
  id: string
  date: string
  type: "income" | "expense" | "transfer"
  amount: number
  description: string | null
  paidAmount: number | null
  splitTotal: number | null
  splitPeople: number | null
  splitPayer: string | null
  status: "pending" | "paid" | "failed"
  needsPurpose: boolean
  transferDirection: "in" | "out" | null
  counterparty: string | null
  category: Category | null
}

const PAGE = ACTIVITY_PAGE

function dayLabel(iso: string) {
  const d = new Date(iso + "T00:00:00")
  const today = new Date()
  const y = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return "Today"
  if (d.toDateString() === y.toDateString()) return "Yesterday"
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" })
}

function describe(t: Tx) {
  const title = t.type === "transfer" ? t.counterparty || "Transfer" : t.description || t.counterparty || t.category?.name || "Entry"
  const sub = t.type === "transfer" ? (t.transferDirection === "in" ? "Paid you back" : "You paid back") : (t.category?.name ?? "")
  let badge: string | null = null
  if (t.status === "pending") badge = "Waiting to confirm"
  else if (t.needsPurpose) badge = "Needs purpose"
  else if (t.splitPayer) badge = `${t.splitPayer} paid`
  else if (t.splitTotal) badge = t.splitPeople ? `Split ${t.splitPeople} ways` : "Split"
  else if (t.type === "transfer") badge = "Transfer"
  const isIn = t.type === "income" || (t.type === "transfer" && t.transferDirection === "in")
  return { title, sub, badge, amount: `${isIn ? "+" : t.type === "transfer" ? "−" : ""}${inr(t.amount)}`, pos: isIn }
}

export function ActivityScreen() {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [search, setSearch] = useState("")
  const [query, setQuery] = useState("") // debounced search
  const [rows, setRows] = useState<Tx[] | null>(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loadingMore, setLoadingMore] = useState(false)
  const [categories, setCategories] = useState<Category[]>([])
  const [sheet, setSheet] = useState(false)
  const [open, setOpen] = useState<Tx | null>(null)
  const [editing, setEditing] = useState<Tx | null>(null)
  const reqId = useRef(0)

  useEffect(() => {
    const cached = readCache<Category[]>("categories")
    if (cached) setCategories(cached)
    Promise.all([
      fetch("/api/categories?type=expense").then((r) => (r.ok ? r.json() : [])),
      fetch("/api/categories?type=income").then((r) => (r.ok ? r.json() : [])),
    ])
      .then(([e, i]) => {
        const all = [...e, ...i]
        setCategories(all)
        if (all.length) writeCache("categories", all)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    const id = setTimeout(() => setQuery(search), 300)
    return () => clearTimeout(id)
  }, [search])

  const load = useCallback(
    async (pageNo: number) => {
      const my = ++reqId.current
      const p = toParams(filters, query)
      // The unfiltered first page is kept on the phone: Activity opens on it
      // instantly while the fresh copy loads (instant tabs).
      const cacheKey = pageNo === 1 && p.toString() === "" ? "activity" : null
      p.set("page", String(pageNo))
      p.set("limit", String(PAGE))
      if (cacheKey) {
        const cached = readCache<{ data: Tx[]; total: number }>(cacheKey)
        if (cached) {
          setRows((prev) => prev ?? cached.data)
          setTotal((prev) => prev || cached.total)
        }
      }
      try {
        const res = await fetch(`/api/transactions?${p}`, { cache: "no-store" })
        if (!res.ok) throw new Error()
        const j = await res.json()
        if (my !== reqId.current) return
        setRows((prev) => (pageNo === 1 ? j.data : [...(prev ?? []), ...j.data]))
        setTotal(j.pagination?.total ?? 0)
        if (cacheKey) writeCache(cacheKey, { data: j.data, total: j.pagination?.total ?? 0 })
        setPage(pageNo)
      } catch {
        if (my === reqId.current && pageNo === 1) setRows([])
      }
    },
    [filters, query]
  )

  useEffect(() => {
    load(1)
  }, [load])

  useEffect(() => {
    const refresh = () => load(1)
    window.addEventListener("transaction-added", refresh)
    return () => window.removeEventListener("transaction-added", refresh)
  }, [load])

  const catName = useCallback((id: string) => categories.find((c) => c.id === id)?.name ?? "Category", [categories])
  const active = chips(filters, catName)

  const groups = useMemo(() => {
    const out: { date: string; label: string; spent: number; rows: Tx[] }[] = []
    for (const t of rows ?? []) {
      let g = out[out.length - 1]
      if (!g || g.date !== t.date) {
        g = { date: t.date, label: dayLabel(t.date), spent: 0, rows: [] }
        out.push(g)
      }
      g.rows.push(t)
      if (t.type === "expense" && t.status === "paid") g.spent += t.amount
    }
    return out
  }, [rows])

  async function more() {
    setLoadingMore(true)
    await load(page + 1)
    setLoadingMore(false)
  }

  const setOne = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }))

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 px-5 pb-10 pt-5 sm:px-8 lg:max-w-5xl lg:pt-10">
      <h1 className="hidden text-[28px] font-extrabold tracking-tight text-[var(--ink)] lg:block">Activity</h1>

      {/* Search + filter */}
      <div className="flex gap-2">
        <input
          type="search"
          aria-label="Search activity"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search purpose, payee, friend"
          className="min-h-12 flex-1 rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-[15px] text-[var(--ink)] outline-none focus:border-[var(--brand)]"
        />
        <button
          onClick={() => setSheet(true)}
          className="flex min-h-12 items-center gap-2 rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-bold text-[var(--ink)] lg:hidden"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden />
          {active.length ? `Filter · ${active.length}` : "Filter"}
        </button>
      </div>

      {/* Desktop filter bar */}
      <div className="hidden flex-wrap items-center gap-2 lg:flex">
        <select
          aria-label="Date"
          value={filters.date}
          onChange={(e) => setOne({ date: e.target.value as DateOpt })}
          className="min-h-11 rounded-xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)]"
        >
          {DATE_OPTS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        {filters.date === "custom" && (
          <>
            <input type="date" aria-label="From" value={filters.from} onChange={(e) => setOne({ from: e.target.value })} className="min-h-11 rounded-xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-sm" />
            <input type="date" aria-label="To" value={filters.to} onChange={(e) => setOne({ to: e.target.value })} className="min-h-11 rounded-xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-sm" />
          </>
        )}
        <select
          aria-label="Type"
          value={filters.kinds.length === 1 ? filters.kinds[0] : ""}
          onChange={(e) => setOne({ kinds: e.target.value ? [e.target.value as Kind] : [] })}
          className="min-h-11 rounded-xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)]"
        >
          <option value="">{filters.kinds.length > 1 ? `${filters.kinds.length} types` : "Any type"}</option>
          {KIND_OPTS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select
          aria-label="Category"
          value={filters.cats.length === 1 ? filters.cats[0] : ""}
          onChange={(e) => setOne({ cats: e.target.value ? [e.target.value] : [] })}
          className="min-h-11 rounded-xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)]"
        >
          <option value="">{filters.cats.length > 1 ? `${filters.cats.length} categories` : "Any category"}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.icon} {c.name}
            </option>
          ))}
        </select>
        <button onClick={() => setSheet(true)} className="min-h-11 px-2 text-sm font-bold text-[var(--brand)]">
          More filters
        </button>
      </div>

      {/* Active filter chips */}
      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {active.map((c) => (
            <button
              key={c.key}
              onClick={() => setFilters((f) => c.remove(f))}
              aria-label={`Remove filter ${c.label}`}
              className="flex items-center gap-1.5 rounded-full bg-[var(--brand-bg)] py-1.5 pl-3 pr-2 text-sm font-bold text-[var(--brand)]"
            >
              {c.label}
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          ))}
          <button onClick={() => setFilters(EMPTY_FILTERS)} className="px-1 text-sm font-bold text-[var(--ink-2)]">
            Clear all
          </button>
        </div>
      )}

      {rows !== null && (
        <p className="text-[13px] text-[var(--ink-3)]">
          {total === 1 ? "1 entry" : `${total} entries`}
          {active.length || query ? " match" : ""}
        </p>
      )}

      {rows === null && <p className="text-sm text-[var(--ink-3)]">Loading…</p>}

      {rows && rows.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-[var(--surface)] px-4 py-10 text-center">
          <span className="text-sm text-[var(--ink-2)]">
            {active.length || query ? "Nothing matches. Try fewer filters or a different search." : "Nothing logged yet."}
          </span>
          {(active.length > 0 || query) && (
            <button
              onClick={() => {
                setFilters(EMPTY_FILTERS)
                setSearch("")
              }}
              className="min-h-11 rounded-xl border border-[var(--hairline-strong)] px-4 text-sm font-bold text-[var(--ink)]"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {groups.map((g) => (
        <section key={g.date} className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between px-1 pt-2">
            <span className="text-[13px] font-extrabold text-[var(--ink-2)]">{g.label}</span>
            {g.spent > 0 && <span className="tnum text-[13px] text-[var(--ink-3)]">{inr(g.spent)} spent</span>}
          </div>
          <ul className="divide-y divide-[var(--hairline)] overflow-hidden rounded-2xl bg-[var(--surface)]">
            {g.rows.map((t) => {
              const d = describe(t)
              return (
                <li key={t.id}>
                  <button onClick={() => setOpen(t)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                    <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-bg)] text-base font-extrabold text-[var(--brand)]">
                      {t.category?.icon ?? d.title[0]?.toUpperCase()}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-bold text-[var(--ink)]">{d.title}</span>
                      <span className="flex min-w-0 items-center gap-1.5 text-xs text-[var(--ink-3)]">
                        <span className="truncate">{d.sub}</span>
                        {d.badge && (
                          <span
                            className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                              d.badge === "Needs purpose" || d.badge === "Waiting to confirm"
                                ? "bg-[var(--warn-bg)] text-[var(--warn-ink)]"
                                : "bg-[var(--surface-2)] text-[var(--ink-2)]"
                            }`}
                          >
                            {d.badge}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className={`tnum shrink-0 text-sm font-extrabold ${d.pos ? "text-[var(--pos)]" : "text-[var(--ink)]"}`}>{d.amount}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}

      {rows && rows.length < total && (
        <button
          onClick={more}
          disabled={loadingMore}
          className="mt-2 min-h-12 rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface)] text-sm font-bold text-[var(--ink)] disabled:opacity-50"
        >
          {loadingMore ? "Loading…" : `Show more (${total - rows.length} left)`}
        </button>
      )}

      {sheet && (
        <FilterSheet
          value={filters}
          search={query}
          categories={categories}
          onClose={() => setSheet(false)}
          onApply={(f) => {
            setFilters(f)
            setSheet(false)
          }}
        />
      )}

      {open && (
        <EntrySheet
          tx={open}
          onClose={() => setOpen(null)}
          onEdit={() => {
            setEditing(open)
            setOpen(null)
          }}
          onDeleted={() => {
            setOpen(null)
            window.dispatchEvent(new Event("transaction-added"))
          }}
        />
      )}

      <TransactionModal
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        type={editing?.type === "income" ? "income" : "expense"}
        transaction={
          editing && editing.type !== "transfer" && editing.category
            ? { ...editing, type: editing.type, category: editing.category }
            : null
        }
        onSuccess={() => {
          setEditing(null)
          window.dispatchEvent(new Event("transaction-added"))
        }}
      />
    </div>
  )
}

function EntrySheet({ tx, onClose, onEdit, onDeleted }: { tx: Tx; onClose: () => void; onEdit: () => void; onDeleted: () => void }) {
  const d = describe(tx)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const { armed, trigger } = useTapConfirm(async () => {
    setDeleting(true)
    try {
      const res = await fetch(`/api/transactions/${tx.id}`, { method: "DELETE" })
      if (!res.ok && res.status !== 204) throw new Error()
      onDeleted()
    } catch {
      setError("Couldn't delete. Try again.")
      setDeleting(false)
    }
  })
  const canEdit = tx.type !== "transfer" && Boolean(tx.category)
  const date = new Date(tx.date + "T00:00:00").toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })

  const lines: [string, string][] = [["Date", date]]
  if (tx.category) lines.push(["Category", `${tx.category.icon} ${tx.category.name}`])
  if (tx.splitPayer) lines.push(["Paid by", `${tx.splitPayer}${tx.splitTotal ? ` · ${inr(tx.splitTotal)} bill` : ""}`])
  else if (tx.splitTotal) lines.push(["You paid", `${inr(tx.paidAmount ?? tx.splitTotal)}${tx.splitPeople ? ` · split ${tx.splitPeople} ways` : ""}`])
  if (tx.splitTotal || tx.splitPayer) lines.push(["Your share", inr(tx.amount)])
  if (tx.status === "pending") lines.push(["Status", "Waiting to confirm (not counted yet)"])

  return (
    <Sheet title={d.title} onClose={onClose}>
      <p className={`tnum text-[32px] font-extrabold ${d.pos ? "text-[var(--pos)]" : "text-[var(--ink)]"}`}>{d.amount}</p>
      <dl className="flex flex-col divide-y divide-[var(--hairline)] rounded-2xl bg-[var(--surface)] px-4">
        {lines.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-3 text-sm">
            <dt className="text-[var(--ink-2)]">{k}</dt>
            <dd className="text-right font-semibold text-[var(--ink)]">{v}</dd>
          </div>
        ))}
      </dl>
      {tx.type === "transfer" && (
        <p className="text-xs text-[var(--ink-3)]">Settle-ups are transfers. To change one, delete it and add it again from Shared.</p>
      )}
      {error && <p className="text-sm text-[var(--neg)]">{error}</p>}
      <div className={`grid gap-2 ${canEdit ? "grid-cols-2" : "grid-cols-1"}`}>
        {canEdit && (
          <button onClick={onEdit} className="min-h-12 rounded-2xl bg-[var(--brand)] px-4 text-sm font-extrabold text-[var(--primary-foreground)]">
            Edit
          </button>
        )}
        <button
          onClick={trigger}
          disabled={deleting}
          className={`min-h-12 rounded-2xl border px-4 text-sm font-bold disabled:opacity-50 ${
            armed ? "border-[var(--neg)] bg-[var(--neg-bg)] text-[var(--neg)]" : "border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--ink)]"
          }`}
        >
          {deleting ? "Deleting…" : armed ? "Tap again to delete" : "Delete"}
        </button>
      </div>
    </Sheet>
  )
}
