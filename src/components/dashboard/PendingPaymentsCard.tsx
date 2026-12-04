"use client"

// Payments started in Fintra that were never confirmed ("Did it go through?"
// was skipped, or Fintra was closed). They don't count in totals until marked
// paid. Shown on the dashboard so nothing stays pending forever; nothing is
// removed automatically.

import { useCallback, useEffect, useState } from "react"
import { clearPending, deletePayment, loadPending, markPaid } from "@/lib/payFlow"

interface PendingTx {
  id: string
  date: string
  amount: number
  paidAmount: number | null
  description: string | null
  category: { name: string; icon: string } | null
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`

export function PendingPaymentsCard() {
  const [items, setItems] = useState<PendingTx[]>([])
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/transactions?status=pending&limit=20", { cache: "no-store" })
      if (!res.ok) return
      const { data } = (await res.json()) as { data: PendingTx[] }
      // The payment being handed off right now gets its own question.
      const current = loadPending()
      const fresh = current && Date.now() - current.handedOffAt < 10 * 60_000 ? current.txId : null
      setItems(data.filter((t) => t.id !== fresh))
    } catch {}
  }, [])

  useEffect(() => {
    load()
    const onChange = () => load()
    window.addEventListener("transaction-added", onChange)
    window.addEventListener("fintra-pay-pending", onChange)
    return () => {
      window.removeEventListener("transaction-added", onChange)
      window.removeEventListener("fintra-pay-pending", onChange)
    }
  }, [load])

  if (items.length === 0) return null

  async function resolve(t: PendingTx, paid: boolean) {
    setBusyId(t.id)
    try {
      if (paid) await markPaid(t.id)
      else await deletePayment(t.id)
      if (loadPending()?.txId === t.id) clearPending()
      setItems((list) => list.filter((x) => x.id !== t.id))
      window.dispatchEvent(new Event("transaction-added"))
    } catch {
      // leave it in the list; the user can try again
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="mt-8 rounded-2xl bg-[var(--warn-bg)] p-4 sm:p-5">
      <h2 className="text-sm font-bold text-[var(--warn-ink)]">Waiting to confirm ({items.length})</h2>
      <p className="mt-0.5 text-xs text-[var(--warn-ink)] opacity-80">
        Payments started in Fintra that weren&apos;t confirmed. They don&apos;t count until you mark them paid.
      </p>
      <ul className="mt-3 divide-y divide-[var(--hairline)] rounded-xl bg-[var(--surface)] px-3">
        {items.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-[var(--ink)]">
                <span className="tnum">{inr(t.paidAmount ?? t.amount)}</span>
                {t.description ? ` · ${t.description}` : ""}
              </p>
              <p className="text-xs text-[var(--ink-3)]">
                {t.category ? `${t.category.icon} ${t.category.name} · ` : ""}
                {new Date(t.date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => resolve(t, true)}
                disabled={busyId === t.id}
                className="min-h-10 rounded-lg bg-[var(--brand)] px-3 text-sm font-medium text-[var(--primary-foreground)] disabled:opacity-50"
              >
                Paid
              </button>
              <button
                onClick={() => resolve(t, false)}
                disabled={busyId === t.id}
                className="min-h-10 rounded-lg border border-[var(--hairline-strong)] px-3 text-sm text-[var(--ink-2)] disabled:opacity-50"
              >
                Didn&apos;t go through
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
