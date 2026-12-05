"use client"

// Settings → Payments (FIN-43): which UPI app the Pay screen lists first.
// Paying in another app also updates it, so it follows what you actually use.

import { useEffect, useState } from "react"
import { PREFERRED_APP_KEY, UPI_APPS } from "@/lib/payFlow"

export function PaymentsSection() {
  const [app, setApp] = useState<string | null>(null)

  useEffect(() => {
    try {
      setApp(localStorage.getItem(PREFERRED_APP_KEY))
    } catch {}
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
    </section>
  )
}
