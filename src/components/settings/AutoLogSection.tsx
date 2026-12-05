"use client"

// Settings → Auto-log from bank SMS. Optional and off by default: when on,
// Fintra reads your bank's debit SMS on the phone to confirm payments started
// in Fintra and to catch ones you forgot to log, asking before logging.

import { useEffect, useState } from "react"
import { autoLogSupport, setSmsReading, smsStatus, type AutoLogSupport } from "@/lib/autoLog"

export function AutoLogSection() {
  const [support, setSupport] = useState<AutoLogSupport | null>(null)
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [denied, setDenied] = useState(false)

  useEffect(() => {
    const s = autoLogSupport()
    setSupport(s)
    if (s !== "ready") return
    const check = () => smsStatus().then((st) => st && setOn(st.on))
    check()
    // Coming back from Android settings.
    const onVisible = () => document.visibilityState === "visible" && check()
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [])

  if (!support) return null

  async function toggle(next: boolean) {
    setBusy(true)
    setDenied(false)
    const st = await setSmsReading(next)
    setBusy(false)
    if (!st) return
    setOn(st.on)
    if (next && !st.granted) setDenied(true)
  }

  return (
    <section className="rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-4 sm:p-5">
      <h2 className="mb-4 text-base font-extrabold text-[var(--ink)]">Auto-log from bank SMS</h2>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[var(--ink)]">
            {support === "ready" ? (on ? "On" : "Off") : "Catch payments automatically"}
          </p>
          <p className="mt-0.5 text-xs text-[var(--ink-3)]">
            {support === "web" && "Available in the Fintra Android app."}
            {support === "update-app" && "Install the latest Fintra app to use this."}
            {support === "ready" &&
              "Optional. Reads your bank's debit SMS on your phone: payments you made in Fintra are confirmed, and ones made elsewhere are added to your Home inbox for you to label. Only bank senders that mention a debit are read; OTPs and personal messages are never kept."}
          </p>
        </div>
        {support === "ready" && (
          <label className="flex shrink-0 cursor-pointer items-center gap-2 pt-0.5">
            <span className="sr-only">Auto-log from bank SMS</span>
            <input
              type="checkbox"
              checked={on}
              disabled={busy}
              onChange={(e) => toggle(e.target.checked)}
              className="h-6 w-6 accent-[var(--brand)]"
            />
          </label>
        )}
      </div>
      {denied && (
        <p className="mt-3 text-xs text-[var(--ink-3)]">
          SMS permission wasn&apos;t given. If Android didn&apos;t ask: Settings → Apps → Fintra → ⋮ (top right) → Allow
          restricted settings, then Permissions → SMS → Allow, and switch this on again.
        </p>
      )}
      {support === "ready" && !on && !denied && (
        <p className="mt-3 text-xs text-[var(--ink-3)]">
          Turning it off stops reading right away. To remove the permission too: Settings → Apps → Fintra → Permissions →
          SMS → Don&apos;t allow.
        </p>
      )}
    </section>
  )
}
