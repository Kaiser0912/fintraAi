"use client"

// Home (FIN-46): last week at a glance. Shows on Mondays, and whenever the app
// is opened from the Monday notification (/dashboard?week=1), until "Got it".

import { useEffect, useState } from "react"
import { lastWeekStart, type WeekSummary } from "@/lib/weekSummary"

const SEEN_KEY = "fintra-week-seen"
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`

function range(start: string, end: string) {
  const f = (s: string, opts: Intl.DateTimeFormatOptions) => new Date(s + "T00:00:00").toLocaleDateString("en-IN", opts)
  const sameMonth = start.slice(0, 7) === end.slice(0, 7)
  return sameMonth ? `${f(start, { day: "numeric" })}–${f(end, { day: "numeric", month: "short" })}` : `${f(start, { day: "numeric", month: "short" })} – ${f(end, { day: "numeric", month: "short" })}`
}

export function WeeklySummaryCard() {
  const [week, setWeek] = useState<WeekSummary | null>(null)

  useEffect(() => {
    const now = new Date()
    const { start, end, prevStart } = lastWeekStart(now)
    const asked = new URLSearchParams(window.location.search).get("week") === "1"
    let seen: string | null = null
    try {
      seen = localStorage.getItem(SEEN_KEY)
    } catch {}
    if (!asked && (now.getDay() !== 1 || seen === start)) return
    fetch(`/api/metrics/week?start=${start}&end=${end}&prevStart=${prevStart}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((w: WeekSummary | null) => w && setWeek(w))
      .catch(() => {})
  }, [])

  if (!week) return null

  function dismiss() {
    try {
      localStorage.setItem(SEEN_KEY, week!.start)
    } catch {}
    setWeek(null)
  }

  const up = week.change != null && week.change > 0

  return (
    <section aria-labelledby="week-summary" className="flex flex-col gap-3 rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="week-summary" className="text-base font-extrabold text-[var(--ink)]">
          Last week
        </h2>
        <span className="text-[13px] text-[var(--ink-3)]">{range(week.start, week.end)}</span>
      </div>

      {week.count === 0 ? (
        <p className="text-sm text-[var(--ink-2)]">No spending logged last week.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="tnum text-[28px] font-extrabold leading-none tracking-tight text-[var(--ink)]">{inr(week.total)}</span>
            {week.change != null && (
              <span className={`tnum text-sm font-bold ${up ? "text-[var(--neg)]" : "text-[var(--pos)]"}`}>
                {week.change === 0 ? "Same as the week before" : `${up ? "↑" : "↓"} ${Math.abs(week.change)}% vs the week before`}
              </span>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {week.topCategory && (
              <div className="flex min-w-0 flex-col">
                <dt className="text-[var(--ink-2)]">Most went on</dt>
                <dd className="truncate font-bold text-[var(--ink)]">
                  {week.topCategory.name} <span className="tnum font-semibold text-[var(--ink-2)]">{inr(week.topCategory.amount)}</span>
                </dd>
              </div>
            )}
            {week.biggest && (
              <div className="flex min-w-0 flex-col">
                <dt className="text-[var(--ink-2)]">Biggest payment</dt>
                <dd className="truncate font-bold text-[var(--ink)]">
                  {week.biggest.what} <span className="tnum font-semibold text-[var(--ink-2)]">{inr(week.biggest.amount)}</span>
                </dd>
              </div>
            )}
          </dl>
          <span className="text-[13px] text-[var(--ink-3)]">
            {week.count} {week.count === 1 ? "payment" : "payments"}
          </span>
        </>
      )}

      <button
        type="button"
        onClick={dismiss}
        className="min-h-11 w-fit rounded-xl px-1 text-sm font-extrabold text-[var(--brand)]"
      >
        Got it
      </button>
    </section>
  )
}
