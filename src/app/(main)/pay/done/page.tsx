"use client"

// Pay — logged (FIN-32, prototype layout in FIN-41): what was saved, the split
// line, how the category budget stands, and Done / See in Activity / Undo.

import { useEffect, useState } from "react"
import Link from "next/link"
import { Check, Undo2, Users } from "lucide-react"
import { deletePayment, type PendingPayment } from "@/lib/payFlow"
import { PAY_DONE_KEY } from "@/components/pay/PendingPaymentPrompt"
import { BigButton, CenterScreen, SummaryCard } from "@/components/pay/ui"
import { alertLevel, type AlertLevel } from "@/lib/budgetAlerts"

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`

interface Budgets {
  overall: { amount: number; spent: number } | null
  items: { categoryId: string; categoryName: string; amount: number; spent: number }[]
}

export default function PayDonePage() {
  const [done, setDone] = useState<PendingPayment | null | undefined>(undefined)
  const [budgetLine, setBudgetLine] = useState<{ text: string; level: AlertLevel | null } | null>(null)
  const [undone, setUndone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let d: PendingPayment | null = null
    try {
      d = JSON.parse(sessionStorage.getItem(PAY_DONE_KEY) ?? "null")
    } catch {}
    setDone(d)
    if (!d) return
    fetch("/api/budgets", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: Budgets | null) => {
        if (!b) return
        const item = d!.categoryId ? b.items.find((i) => i.categoryId === d!.categoryId) : undefined
        // FIN-44: from 80% used, say how much of the budget is gone.
        const pct = (spent: number, amount: number) => Math.round((spent / amount) * 100)
        if (item) {
          const left = item.amount - item.spent
          const level = alertLevel(item.spent, item.amount)
          setBudgetLine({
            level,
            text:
              left < 0
                ? `${item.categoryName} is over budget by ${inr(-left)}`
                : level
                  ? `${pct(item.spent, item.amount)}% of your ${item.categoryName} budget used. ${inr(left)} left this month`
                  : `${inr(left)} left in ${item.categoryName} this month`,
          })
        } else if (b.overall) {
          const left = b.overall.amount - b.overall.spent
          const level = alertLevel(b.overall.spent, b.overall.amount)
          setBudgetLine({
            level,
            text:
              left < 0
                ? `Over your monthly budget by ${inr(-left)}`
                : level
                  ? `${pct(b.overall.spent, b.overall.amount)}% of your monthly budget used. ${inr(left)} left`
                  : `${inr(left)} left of your monthly budget`,
          })
        }
      })
      .catch(() => {})
  }, [])

  async function undo() {
    if (!done) return
    setBusy(true)
    setError(null)
    try {
      await deletePayment(done.txId)
      setUndone(true)
      try {
        sessionStorage.removeItem(PAY_DONE_KEY)
      } catch {}
      window.dispatchEvent(new Event("transaction-added"))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't undo. Try again.")
    } finally {
      setBusy(false)
    }
  }

  if (done === undefined) return <div className="min-h-full" />

  if (!done) {
    return (
      <CenterScreen>
        <p className="text-[var(--ink-2)]">Nothing to show here.</p>
        <Link href="/dashboard" className="flex min-h-14 items-center justify-center rounded-2xl bg-[var(--brand)] text-[17px] font-extrabold text-[var(--primary-foreground)]">
          Done
        </Link>
      </CenterScreen>
    )
  }

  const who = done.payeeName && done.payeeName !== "UPI payment" ? done.payeeName : null
  const what = [done.purpose, who].filter(Boolean).join(" · ") || "UPI payment"
  const isSplit = done.amount - done.share > 0.004

  if (undone) {
    return (
      <CenterScreen>
        <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--surface-2)] text-[var(--ink-2)]">
          <Undo2 className="h-8 w-8" />
        </span>
        <h1 className="text-[32px] font-extrabold leading-[1.12] tracking-tight">Removed</h1>
        <p className="text-[15px] text-[var(--ink-2)]">The {inr(done.amount)} payment{who ? ` to ${who}` : ""} is no longer logged.</p>
        <Link href="/dashboard" className="flex min-h-14 items-center justify-center rounded-2xl bg-[var(--brand)] text-[17px] font-extrabold text-[var(--primary-foreground)]">
          Done
        </Link>
      </CenterScreen>
    )
  }

  return (
    <CenterScreen>
      <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--pos-bg)] text-[var(--pos)]">
        <Check className="h-8 w-8" strokeWidth={3} />
      </span>
      <h1 className="text-[32px] font-extrabold leading-[1.12] tracking-tight">{isSplit ? "Paid, split and logged" : "Paid and logged"}</h1>
      <SummaryCard
        label={isSplit ? "You paid" : "Logged"}
        amount={inr(done.amount)}
        line1={what}
        line2={`${done.categoryName ? `${done.categoryName} · ` : ""}today`}
      />
      {isSplit && (
        <div className="flex items-center gap-2.5 rounded-2xl bg-[var(--brand-bg)] px-4 py-3 text-sm">
          <Users className="h-4 w-4 shrink-0 text-[var(--brand)]" aria-hidden />
          <span>
            Your share {inr(done.share)} counts as spending; friends owe you {inr(Math.round((done.amount - done.share) * 100) / 100)}.
          </span>
        </div>
      )}
      {budgetLine &&
        (budgetLine.level ? (
          <p
            className={`flex items-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-semibold ${
              budgetLine.level === "over" ? "bg-[var(--neg-bg)] text-[var(--neg)]" : "bg-[var(--warn-bg)] text-[var(--warn-ink)]"
            }`}
          >
            <span
              aria-hidden
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${budgetLine.level === "over" ? "bg-[var(--neg)]" : "bg-[var(--warn)]"}`}
            />
            {budgetLine.text}
          </p>
        ) : (
          <p className="text-sm text-[var(--ink-2)]">{budgetLine.text}</p>
        ))}
      {error && <p className="text-sm text-[var(--neg)]">{error}</p>}
      <Link href="/dashboard" className="flex min-h-14 items-center justify-center rounded-2xl bg-[var(--brand)] text-[17px] font-extrabold text-[var(--primary-foreground)]">
        Done
      </Link>
      <div className="grid grid-cols-2 gap-2">
        <Link href="/transactions" className="flex min-h-[52px] items-center justify-center rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface)] text-base font-bold">
          See in Activity
        </Link>
        <BigButton variant="secondary" onClick={undo} disabled={busy}>
          Undo
        </BigButton>
      </div>
    </CenterScreen>
  )
}
