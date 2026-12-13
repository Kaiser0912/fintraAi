"use client"

// Home (FIN-44): budgets at 80% or over. Each shows once per level per month;
// "Got it" hides them until a budget crosses the next line.

import { useEffect, useMemo, useState } from "react"
import { alertText, budgetAlerts, markSeen, unseen, type SeenAlerts } from "@/lib/budgetAlerts"

const SEEN_KEY = "fintra-budget-alerts-seen"

type Budgets = Parameters<typeof budgetAlerts>[0]

function thisMonth() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

function readSeen(): SeenAlerts | null {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? "null")
  } catch {
    return null
  }
}

export function BudgetAlertsCard({ budgets }: { budgets: Budgets }) {
  const [seen, setSeen] = useState<SeenAlerts | null | undefined>(undefined)
  useEffect(() => setSeen(readSeen()), [])

  const month = thisMonth()
  const shown = useMemo(
    () => (seen === undefined ? [] : unseen(budgetAlerts(budgets), seen, month)),
    [budgets, seen, month]
  )
  if (shown.length === 0) return null

  const anyOver = shown.some((a) => a.level === "over")

  function dismiss() {
    const next = markSeen(shown, seen ?? null, month)
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(next))
    } catch {}
    setSeen(next)
  }

  return (
    <section
      aria-labelledby="budget-alerts"
      className={`flex flex-col gap-2 rounded-[20px] p-4 ${anyOver ? "bg-[var(--neg-bg)]" : "bg-[var(--warn-bg)]"}`}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="budget-alerts" className={`text-base font-extrabold ${anyOver ? "text-[var(--neg)]" : "text-[var(--warn-ink)]"}`}>
          {anyOver ? "Over budget" : "Budget running low"}
        </h2>
        <button
          type="button"
          onClick={dismiss}
          className="min-h-10 rounded-xl px-3 text-sm font-extrabold text-[var(--brand)] hover:bg-[var(--surface)]"
        >
          Got it
        </button>
      </div>
      <ul className="flex flex-col gap-1.5">
        {shown.map((a) => (
          <li key={a.id} className="flex items-center gap-3 rounded-2xl bg-[var(--surface)] px-3.5 py-3">
            <span
              aria-hidden
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${a.level === "over" ? "bg-[var(--neg)]" : "bg-[var(--warn)]"}`}
            />
            <span className="tnum flex-1 text-sm text-[var(--ink)]">{alertText(a)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
