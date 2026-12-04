"use client"

// Labs: bank SMS auto-log diagnostics. Shows whether SMS reading is on, which
// SMS it looked at (sender + time + result, never the text), and the bank
// debit SMS it kept with how Fintra read each one. Stays on the phone.

import { useCallback, useEffect, useState } from "react"
import {
  autoLogDiagnostics,
  autoLogSupport,
  capturedRaw,
  forgetCaptured,
  scanBankSms,
  type AutoLogDiagnostics,
} from "@/lib/autoLog"
import { parseUpiNotification, type RawUpiNotification } from "@/lib/upiNotifications"

const RESULT_LABEL: Record<string, string> = {
  kept: "Kept (bank debit)",
  "otp-skipped": "OTP (never stored)",
  "sms-personal-number": "From a personal number (ignored)",
  "sms-no-amount": "No amount (ignored)",
  "sms-not-debit": "Not a debit (ignored)",
  empty: "Empty",
}

const sourceName = (pkg: string) => (pkg.startsWith("sms:") ? pkg.slice(4) : pkg === "sms-inbox" ? "Bank SMS" : pkg)
const when = (ms: number) => (ms ? new Date(ms).toLocaleString("en-IN") : "never")

export default function SmsDiagnosticsPage() {
  const [items, setItems] = useState<RawUpiNotification[]>([])
  const [diag, setDiag] = useState<AutoLogDiagnostics | null>(null)
  const [status, setStatus] = useState("")
  const [note, setNote] = useState<string | null>(null)

  const load = useCallback(async () => {
    const s = autoLogSupport()
    if (s === "web") return setStatus("Open this page in the Fintra Android app.")
    if (s === "update-app") return setStatus("Install the latest Fintra app to use this.")
    const d = await autoLogDiagnostics()
    setDiag(d)
    setStatus(
      !d ? "" : d.on ? "Auto-log from bank SMS: on" : d.granted ? "Auto-log from bank SMS: off" : "Auto-log from bank SMS: off (no SMS permission)"
    )
    setItems((await capturedRaw()).slice().reverse())
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function scanNow() {
    const r = await scanBankSms()
    setNote(r == null ? "This app version can't read SMS." : r.on ? `Read the inbox: ${r.kept} bank debit SMS kept.` : "Switch it on in Settings → Auto-log from bank SMS first.")
    load()
  }

  const seen = diag?.seen?.slice().reverse() ?? []

  return (
    <div className="mx-auto max-w-2xl px-5 pb-28 pt-6">
      <h1 className="text-xl font-semibold text-[var(--ink)]">Bank SMS diagnostics</h1>
      <p className="mt-1 text-sm text-[var(--ink-3)]">{status}</p>
      {diag && <p className="mt-1 text-sm text-[var(--ink-3)]">Last read: {when(diag.lastScan)}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={load} className="min-h-10 rounded-lg border border-[var(--hairline-strong)] px-4 text-sm">
          Refresh
        </button>
        <button onClick={scanNow} className="min-h-10 rounded-lg border border-[var(--hairline-strong)] px-4 text-sm">
          Read SMS now
        </button>
      </div>
      {note && <p className="mt-3 text-sm text-[var(--ink-2)]">{note}</p>}

      <h2 className="mt-8 text-sm font-semibold text-[var(--ink)]">SMS looked at ({seen.length})</h2>
      <p className="text-xs text-[var(--ink-3)]">Sender and time only, newest first. Message text is never shown or kept here.</p>
      <ul className="mt-3 divide-y divide-[var(--hairline)] rounded-xl border border-[var(--hairline)] text-sm">
        {seen.map((s, i) => (
          <li key={`${s.pkg}-${s.at}-${i}`} className="flex items-start justify-between gap-3 px-3 py-2">
            <span className="min-w-0">
              <span className="block truncate text-[var(--ink)]">{sourceName(s.pkg)}</span>
              <span className="block text-xs text-[var(--ink-3)]">{when(s.at)}</span>
            </span>
            <span className={`shrink-0 text-xs ${s.result === "kept" ? "text-[var(--pos)]" : "text-[var(--ink-3)]"}`}>
              {RESULT_LABEL[s.result] ?? s.result}
            </span>
          </li>
        ))}
        {seen.length === 0 && <li className="px-3 py-2 text-[var(--ink-3)]">Nothing looked at yet.</li>}
      </ul>

      <div className="mt-8 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[var(--ink)]">Waiting to log ({items.length})</h2>
        {items.length > 0 && (
          <button
            onClick={async () => {
              await forgetCaptured(items.map((i) => i.id))
              load()
            }}
            className="text-sm text-[var(--neg)]"
          >
            Clear all
          </button>
        )}
      </div>
      <ul className="mt-3 space-y-3">
        {items.map((n) => {
          const p = parseUpiNotification(n)
          return (
            <li key={n.id} className="rounded-xl border border-[var(--hairline)] p-3 text-sm">
              <p className="text-xs text-[var(--ink-3)]">
                {n.title} · {when(n.postedAt)}
              </p>
              <p className="mt-1 whitespace-pre-line text-[var(--ink-2)]">{n.text || "(no text)"}</p>
              <p className={`mt-2 text-xs ${p ? "text-[var(--pos)]" : "text-[var(--ink-3)]"}`}>
                {p ? `Read as: ₹${p.amount} to ${p.payee ?? p.upiId ?? "unknown"}` : "Not read as a payment"}
              </p>
            </li>
          )
        })}
        {items.length === 0 && <li className="text-sm text-[var(--ink-3)]">Nothing waiting.</li>}
      </ul>
    </div>
  )
}
