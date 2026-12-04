"use client"

// Activity filter sheet (FIN-29): date, type (pick any), category (pick any),
// with a live "Show N entries" count for the draft filters.

import { useEffect, useState } from "react"
import { FIELD, Sheet } from "@/components/shared/Sheet"
import { DATE_OPTS, EMPTY_FILTERS, KIND_OPTS, toParams, type Filters, type Kind } from "./filters"

interface Category {
  id: string
  name: string
  icon: string
}

const chip = (on: boolean) =>
  `rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors ${
    on
      ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--primary-foreground)]"
      : "border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--ink-2)]"
  }`

export function FilterSheet({
  value,
  search,
  categories,
  onApply,
  onClose,
}: {
  value: Filters
  search: string
  categories: Category[]
  onApply: (f: Filters) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Filters>(value)
  const [count, setCount] = useState<number | null>(null)

  // Live count (debounced) for the draft.
  useEffect(() => {
    let cancelled = false
    setCount(null)
    const id = setTimeout(async () => {
      try {
        const p = toParams(draft, search)
        p.set("limit", "1")
        const res = await fetch(`/api/transactions?${p}`, { cache: "no-store" })
        const j = res.ok ? await res.json() : null
        if (!cancelled) setCount(j?.pagination?.total ?? null)
      } catch {}
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(id)
    }
  }, [draft, search])

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

  return (
    <Sheet title="Filter" onClose={onClose}>
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-extrabold text-[var(--ink)]">Date</h3>
        <div className="flex flex-wrap gap-2">
          {DATE_OPTS.map(([v, label]) => (
            <button key={v} type="button" aria-pressed={draft.date === v} onClick={() => setDraft({ ...draft, date: v })} className={chip(draft.date === v)}>
              {label}
            </button>
          ))}
        </div>
        {draft.date === "custom" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs font-bold text-[var(--ink-2)]">
              From
              <input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} className={FIELD} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold text-[var(--ink-2)]">
              To
              <input type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} className={FIELD} />
            </label>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-extrabold text-[var(--ink)]">
          Type <span className="font-semibold text-[var(--ink-3)]">· pick any</span>
        </h3>
        <div className="flex flex-wrap gap-2">
          {KIND_OPTS.map(([v, label]) => (
            <button
              key={v}
              type="button"
              aria-pressed={draft.kinds.includes(v)}
              onClick={() => setDraft({ ...draft, kinds: toggle<Kind>(draft.kinds, v) })}
              className={chip(draft.kinds.includes(v))}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-extrabold text-[var(--ink)]">
          Category <span className="font-semibold text-[var(--ink-3)]">· pick any</span>
        </h3>
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={draft.cats.includes(c.id)}
              onClick={() => setDraft({ ...draft, cats: toggle(draft.cats, c.id) })}
              className={chip(draft.cats.includes(c.id))}
            >
              <span aria-hidden>{c.icon}</span> {c.name}
            </button>
          ))}
        </div>
      </section>

      <div className="sticky bottom-0 -mx-5 mt-1 grid grid-cols-[auto_1fr] gap-2 bg-[var(--app-bg)] px-5 pt-2">
        <button
          type="button"
          onClick={() => setDraft(EMPTY_FILTERS)}
          className="min-h-[52px] rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-5 text-sm font-bold text-[var(--ink)]"
        >
          Clear all
        </button>
        <button
          type="button"
          onClick={() => onApply(draft)}
          className="min-h-[52px] rounded-2xl bg-[var(--brand)] px-4 text-base font-extrabold text-[var(--primary-foreground)]"
        >
          {count == null ? "Show entries" : count === 1 ? "Show 1 entry" : `Show ${count} entries`}
        </button>
      </div>
    </Sheet>
  )
}
