"use client"

// Needs-purpose inbox (FIN-33): payments logged without a purpose (e.g. from
// outside Fintra). Label each one with what it was for and a category; saving
// clears the needs-purpose flag.

import { useCallback, useEffect, useState } from "react"
import { FIELD, Sheet, inr } from "@/components/shared/Sheet"

interface Tx {
  id: string
  date: string
  type: "income" | "expense" | "transfer"
  amount: number
  description: string | null
  category: { id: string; name: string; icon: string } | null
}
interface Category {
  id: string
  name: string
  icon: string
}

export function LabelSheet({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<Tx[] | null>(null)
  const [cats, setCats] = useState<{ expense: Category[]; income: Category[] }>({ expense: [], income: [] })

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/transactions?needsPurpose=true&limit=30", { cache: "no-store" })
      const j = res.ok ? await res.json() : { data: [] }
      setItems(j.data as Tx[])
    } catch {
      setItems([])
    }
  }, [])

  useEffect(() => {
    load()
    Promise.all([
      fetch("/api/categories?type=expense").then((r) => (r.ok ? r.json() : [])),
      fetch("/api/categories?type=income").then((r) => (r.ok ? r.json() : [])),
    ])
      .then(([expense, income]) => setCats({ expense, income }))
      .catch(() => {})
  }, [load])

  return (
    <Sheet title="What were these?" onClose={onClose}>
      <p className="text-sm text-[var(--ink-2)]">Add what each payment was for. Fintra uses it for your categories and budgets.</p>
      {items === null && <p className="text-sm text-[var(--ink-3)]">Loading…</p>}
      {items && items.length === 0 && <p className="text-sm text-[var(--ink-2)]">All labelled. Nothing needs you.</p>}
      {items?.map((t) => (
        <LabelRow
          key={t.id}
          tx={t}
          categories={t.type === "income" ? cats.income : cats.expense}
          onDone={() => {
            setItems((list) => (list ?? []).filter((x) => x.id !== t.id))
            window.dispatchEvent(new Event("transaction-added"))
          }}
        />
      ))}
    </Sheet>
  )
}

function LabelRow({ tx, categories, onDone }: { tx: Tx; categories: Category[]; onDone: () => void }) {
  const [purpose, setPurpose] = useState(tx.description ?? "")
  const [categoryId, setCategoryId] = useState<string | null>(tx.category?.id ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!purpose.trim() || !categoryId) return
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
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.")
    } finally {
      setBusy(false)
    }
  }

  const day = new Date(tx.date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })

  return (
    <div className="flex flex-col gap-2.5 rounded-2xl bg-[var(--surface)] p-4">
      <div className="flex items-baseline justify-between">
        <span className="tnum text-lg font-extrabold text-[var(--ink)]">{inr(tx.amount)}</span>
        <span className="text-xs text-[var(--ink-3)]">{day}</span>
      </div>
      <input
        value={purpose}
        onChange={(e) => setPurpose(e.target.value)}
        placeholder="What was it for?"
        maxLength={120}
        aria-label={`Purpose of the ${inr(tx.amount)} payment on ${day}`}
        className={FIELD}
      />
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c.id === categoryId}
            onClick={() => setCategoryId(c.id)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold ${
              c.id === categoryId
                ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--primary-foreground)]"
                : "border-[var(--hairline-strong)] text-[var(--ink-2)]"
            }`}
          >
            <span aria-hidden>{c.icon}</span> {c.name}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-[var(--neg)]">{error}</p>}
      <button
        onClick={save}
        disabled={busy || !purpose.trim() || !categoryId}
        className="min-h-11 rounded-xl bg-[var(--brand)] px-4 text-sm font-extrabold text-[var(--primary-foreground)] disabled:opacity-40"
      >
        Save
      </button>
    </div>
  )
}
