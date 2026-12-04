"use client"

// Needs-purpose inbox (FIN-33, FIN-37): payments logged without a purpose
// (e.g. from outside Fintra). Label each one with what it was for; the
// category is guessed from the words until you pick one. Saving clears the
// needs-purpose flag. Phone: a sheet. Desktop: inline rows on Home.

import { useCallback, useEffect, useState } from "react"
import { FIELD, Sheet, inr } from "@/components/shared/Sheet"
import { guessCategory } from "@/lib/categoryGuess"

export interface InboxTx {
  id: string
  date: string
  type: "income" | "expense" | "transfer"
  amount: number
  description: string | null
  /** Who was paid, from the bank SMS (FIN-22). */
  counterparty: string | null
  category: { id: string; name: string; icon: string } | null
}
export interface InboxCategory {
  id: string
  name: string
  icon: string
}

/** Needs-purpose entries and both category lists, reloaded on transaction changes. */
export function useInbox(enabled = true) {
  const [items, setItems] = useState<InboxTx[] | null>(null)
  const [cats, setCats] = useState<{ expense: InboxCategory[]; income: InboxCategory[] }>({ expense: [], income: [] })

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/transactions?needsPurpose=true&limit=30", { cache: "no-store" })
      const j = res.ok ? await res.json() : { data: [] }
      setItems(j.data as InboxTx[])
    } catch {
      setItems([])
    }
  }, [])

  useEffect(() => {
    if (!enabled) return
    load()
    Promise.all([
      fetch("/api/categories?type=expense").then((r) => (r.ok ? r.json() : [])),
      fetch("/api/categories?type=income").then((r) => (r.ok ? r.json() : [])),
    ])
      .then(([expense, income]) => setCats({ expense, income }))
      .catch(() => {})
    window.addEventListener("transaction-added", load)
    return () => window.removeEventListener("transaction-added", load)
  }, [enabled, load])

  const remove = (id: string) => setItems((list) => (list ?? []).filter((x) => x.id !== id))
  return { items, cats, remove }
}

export function LabelSheet({ onClose }: { onClose: () => void }) {
  const { items, cats, remove } = useInbox()
  return (
    <Sheet title="What were these?" onClose={onClose}>
      <p className="text-sm text-[var(--ink-2)]">Add what each payment was for. Fintra uses it for your categories and budgets.</p>
      {items === null && <p className="text-sm text-[var(--ink-3)]">Loading…</p>}
      {items && items.length === 0 && <p className="text-sm text-[var(--ink-2)]">All labelled. Nothing needs you.</p>}
      {items?.map((t) => (
        <LabelRow key={t.id} tx={t} categories={t.type === "income" ? cats.income : cats.expense} onDone={() => remove(t.id)} />
      ))}
    </Sheet>
  )
}

/** Shared state + save for one needs-purpose entry. */
function useLabel(tx: InboxTx, categories: InboxCategory[], onDone: () => void) {
  const [purpose, setPurpose] = useState(tx.description ?? "")
  const [categoryId, setCategoryId] = useState<string | null>(tx.category?.id ?? null)
  // "Others" is only a placeholder for SMS entries: still guess a better one.
  const [picked, setPicked] = useState(Boolean(tx.category) && tx.category?.name.toLowerCase() !== "others")

  // Guess from who was paid ("Swiggy" → Food) until the user types or picks.
  useEffect(() => {
    if (picked || !tx.counterparty || !categories.length) return
    const g = guessCategory(tx.counterparty, categories)
    if (g) setCategoryId(g)
  }, [picked, tx.counterparty, categories])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onPurpose = (v: string) => {
    setPurpose(v)
    if (!picked) {
      const g = guessCategory(v, categories) ?? (tx.counterparty ? guessCategory(tx.counterparty, categories) : null)
      if (g) setCategoryId(g)
    }
  }
  const pick = (id: string | null) => {
    setCategoryId(id)
    setPicked(true)
  }

  async function save() {
    if (!purpose.trim() || !categoryId || busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/transactions/${tx.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: purpose.trim(), categoryId, needsPurpose: false }),
      })
      if (!res.ok) {
        const j = await res.json().catch(() => null)
        throw new Error(j?.issues?.[0]?.message ?? j?.message ?? `Error ${res.status}`)
      }
      onDone()
      window.dispatchEvent(new Event("transaction-added"))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.")
    } finally {
      setBusy(false)
    }
  }

  const day = new Date(tx.date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })
  const who = tx.counterparty ? `to ${tx.counterparty}` : null
  return { purpose, onPurpose, categoryId, pick, busy, error, save, day, who, ok: Boolean(purpose.trim() && categoryId) }
}

function LabelRow({ tx, categories, onDone }: { tx: InboxTx; categories: InboxCategory[]; onDone: () => void }) {
  const l = useLabel(tx, categories, onDone)
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl bg-[var(--surface)] p-4">
      <div className="flex items-baseline justify-between">
        <span className="tnum text-lg font-extrabold text-[var(--ink)]">{inr(tx.amount)}</span>
        <span className="text-xs text-[var(--ink-3)]">{[l.who, l.day].filter(Boolean).join(" · ")}</span>
      </div>
      <input
        value={l.purpose}
        onChange={(e) => l.onPurpose(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && l.save()}
        placeholder="What was it for?"
        maxLength={120}
        aria-label={`Purpose of the ${inr(tx.amount)} payment on ${l.day}`}
        className={FIELD}
      />
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c.id === l.categoryId}
            onClick={() => l.pick(c.id)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold ${
              c.id === l.categoryId
                ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--primary-foreground)]"
                : "border-[var(--hairline-strong)] text-[var(--ink-2)]"
            }`}
          >
            <span aria-hidden>{c.icon}</span> {c.name}
          </button>
        ))}
      </div>
      {l.error && <p className="text-sm text-[var(--neg)]">{l.error}</p>}
      <button
        onClick={l.save}
        disabled={l.busy || !l.ok}
        className="min-h-11 rounded-xl bg-[var(--brand)] px-4 text-sm font-extrabold text-[var(--primary-foreground)] disabled:opacity-40"
      >
        Save
      </button>
    </div>
  )
}

/** Desktop inbox row (FIN-37): amount + date, purpose (Enter saves), guessed category, Save. */
export function InlineLabelRow({ tx, categories, onDone }: { tx: InboxTx; categories: InboxCategory[]; onDone: () => void }) {
  const l = useLabel(tx, categories, onDone)
  return (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-[minmax(110px,auto)_1fr_auto_auto] items-center gap-3">
        <span className="flex flex-col">
          <span className="tnum text-sm font-extrabold text-[var(--ink)]">{inr(tx.amount)}</span>
          <span className="max-w-[160px] truncate text-xs text-[var(--ink-3)]">{[l.who, l.day].filter(Boolean).join(" · ")}</span>
        </span>
        <input
          value={l.purpose}
          onChange={(e) => l.onPurpose(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && l.save()}
          placeholder="What was it for? Enter saves"
          maxLength={120}
          aria-label={`Purpose of the ${inr(tx.amount)} payment on ${l.day}`}
          className="min-h-11 rounded-xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-sm outline-none focus:border-[var(--brand)]"
        />
        <select
          aria-label="Category"
          value={l.categoryId ?? ""}
          onChange={(e) => l.pick(e.target.value || null)}
          className={`min-h-11 max-w-[180px] rounded-xl border px-2 text-sm font-semibold ${
            l.categoryId ? "border-[var(--brand-border)] bg-[var(--brand-bg)] text-[var(--brand)]" : "border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--ink-3)]"
          }`}
        >
          <option value="">Category…</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.icon} {c.name}
            </option>
          ))}
        </select>
        <button
          onClick={l.save}
          disabled={l.busy || !l.ok}
          className="min-h-11 rounded-xl bg-[var(--brand)] px-4 text-sm font-extrabold text-[var(--primary-foreground)] disabled:opacity-40"
        >
          Save
        </button>
      </div>
      {l.error && <p className="text-xs text-[var(--neg)]">{l.error}</p>}
    </div>
  )
}
