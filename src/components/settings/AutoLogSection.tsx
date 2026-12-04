"use client"

// Settings → Auto-log UPI payments. Two sources, both read on the phone and
// asking before anything is logged:
//  - Read bank SMS (SMS permission): the bank's debit SMS, from any UPI app or card
//  - Payment notifications (Notification access): Google Pay / PhonePe / Paytm / BHIM

import { useEffect, useState } from "react"
import {
  autoLogEnabled,
  autoLogSupport,
  openAutoLogSettings,
  requestSmsReading,
  smsReadingStatus,
  type AutoLogSupport,
} from "@/lib/autoLog"

const BUTTON =
  "inline-flex min-h-11 shrink-0 items-center rounded-lg border border-[var(--hairline-strong)] px-4 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-2)]"

export function AutoLogSection() {
  const [support, setSupport] = useState<AutoLogSupport | null>(null)
  const [enabled, setEnabled] = useState(false)
  // null = this app version can't read SMS yet
  const [sms, setSms] = useState<boolean | null>(null)
  const [smsAsked, setSmsAsked] = useState(false)

  useEffect(() => {
    const s = autoLogSupport()
    setSupport(s)
    if (s !== "ready") return
    const check = () => {
      autoLogEnabled().then(setEnabled)
      smsReadingStatus().then((st) => setSms(st ? st.granted : null))
    }
    check()
    // Coming back from Android settings.
    const onVisible = () => document.visibilityState === "visible" && check()
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [])

  if (!support) return null

  async function allowSms() {
    setSmsAsked(true)
    setSms(await requestSmsReading())
  }

  return (
    <section className="border-t border-[var(--hairline)] pt-6">
      <h2 className="mb-5 text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--ink-3)]">Auto-log UPI payments</h2>

      {support !== "ready" && (
        <div>
          <p className="text-sm font-medium text-[var(--ink)]">Pay anywhere, log in Fintra</p>
          <p className="mt-0.5 text-xs text-[var(--ink-3)]">
            {support === "web" ? "Available in the Fintra Android app." : "Install the latest Fintra app to use this."}
          </p>
        </div>
      )}

      {support === "ready" && (
        <div className="space-y-6">
          {sms !== null && (
            <div>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--ink)]">Read bank SMS · {sms ? "On" : "Off"}</p>
                  <p className="mt-0.5 text-xs text-[var(--ink-3)]">
                    Spots your bank&apos;s debit SMS for every UPI or card payment and asks before logging. Only messages
                    from bank senders that mention a debit are read; OTPs and personal messages are never kept.
                  </p>
                </div>
                {!sms && (
                  <button onClick={allowSms} className={BUTTON}>
                    Allow
                  </button>
                )}
              </div>
              {!sms && smsAsked && (
                <p className="mt-3 text-xs text-[var(--ink-3)]">
                  Not allowed. If Android didn&apos;t ask, open Settings → Apps → Fintra → ⋮ (top right) → Allow restricted
                  settings, then Permissions → SMS → Allow.
                </p>
              )}
            </div>
          )}

          <div>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--ink)]">Payment notifications · {enabled ? "On" : "Off"}</p>
                <p className="mt-0.5 text-xs text-[var(--ink-3)]">
                  Spots payments in Google Pay, PhonePe, Paytm and BHIM notifications. Other apps are ignored.
                </p>
              </div>
              <button onClick={() => openAutoLogSettings()} className={BUTTON}>
                {enabled ? "Manage" : "Turn on"}
              </button>
            </div>
            {!enabled && (
              <p className="mt-3 text-xs text-[var(--ink-3)]">
                In the list, turn on Fintra. If Android says it&apos;s a restricted setting: open Settings → Apps → Fintra →
                ⋮ (top right) → Allow restricted settings, then try again.
              </p>
            )}
          </div>

          <p className="text-xs text-[var(--ink-3)]">Everything is read on your phone; nothing is sent until you tap Log.</p>
        </div>
      )}
    </section>
  )
}
