"use client"

// Settings → Payments (FIN-43): which UPI app the Pay screen lists first.
// Paying in another app also updates it, so it follows what you actually use.
// Also shows how many of this month's payments say what they were for (FIN-38).

import { useEffect, useState } from "react"
import { PREFERRED_APP_KEY, UPI_APPS } from "@/lib/payFlow"

export function PaymentsSection() {
  const [app, setApp] = useState<string | null>(null)
  const [purpose, setPurpose] = useState<{ payments: number; withPurpose: number; percent: number | null } | null>(null)

  useEffect(() => {
    try {
      setApp(localStorage.getItem(PREFERRED_APP_KEY))
    } catch {}
    const d = new Date()
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
    fetch(`/api/metrics/purpose?month=${month}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setPurpose(j))
      .catch(() => {})
  }, [])

  function pick(id: string) {
    setApp(id)
    try {
      localStorage.setItem(PREFERRED_APP_KEY, id)
    } catch {}
  }

  return (
    <section className="rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-4 sm:p-5">
      <h2 className="mb-4 text-base font-extrabold text-[var(--ink)]">Payments</h2>
      <div className="flex flex-col gap-2">
        <span className="text-sm text-[var(--ink)]">Open this UPI app first</span>
        <div className="flex flex-wrap gap-2">
          {UPI_APPS.map((a) => (
            <button
              key={a.id}
              type="button"
              aria-pressed={a.id === app}
              onClick={() => pick(a.id)}
              className={`min-h-10 rounded-[20px] border px-3.5 text-sm font-bold transition-colors ${
                a.id === app
                  ? "border-[var(--brand)] bg-[var(--brand-bg)] text-[var(--brand)]"
                  : "border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--ink)]"
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-[var(--ink-3)]">The Pay screen lists it first. Paying in another app switches it.</span>
      </div>

      {purpose && (
        <div className="mt-4 border-t border-[var(--hairline)] pt-4">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-[var(--ink)]">Logged with a purpose</span>
            <span className="tnum text-base font-extrabold text-[var(--ink)]">
              {purpose.percent == null ? "–" : `${purpose.percent}%`}
            </span>
          </div>
          {purpose.percent != null && (
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface-2)]"
              role="progressbar"
              aria-label="Payments logged with a purpose"
              aria-valuenow={purpose.percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="h-full rounded-full bg-[var(--brand)]" style={{ width: `${purpose.percent}%` }} />
            </div>
          )}
          <p className="mt-1.5 text-xs text-[var(--ink-3)]">
            {purpose.payments === 0
              ? "No payments yet this month."
              : `${purpose.withPurpose} of ${purpose.payments} payment${purpose.payments === 1 ? "" : "s"} this month say what they were for.`}
          </p>
        </div>
      )}
    </section>
  )
}
