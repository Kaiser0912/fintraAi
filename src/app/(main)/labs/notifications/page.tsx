"use client"

// Labs: auto-log diagnostics. Shows whether the notification listener is
// connected, which apps' notifications it has seen (app + time + what happened,
// never the text), and what it captured from UPI apps / bank SMS and how Fintra
// read each one. Stays on the phone; nothing here is sent anywhere.

import { useCallback, useEffect, useState } from "react"
import {
  autoLogDiagnostics,
  autoLogEnabled,
  autoLogSupport,
  capturedRaw,
  forgetCaptured,
  openAutoLogSettings,
  reconnectListener,
  rescanShade,
  scanBankSms,
  type AutoLogDiagnostics,
} from "@/lib/autoLog"
import { parseUpiNotification, type RawUpiNotification } from "@/lib/upiNotifications"

const RESULT_LABEL: Record<string, string> = {
  kept: "Captured",
  "other-app": "Ignored (not a UPI or SMS app)",
  "sms-no-amount": "SMS without an amount (ignored)",
  "otp-skipped": "OTP (never stored)",
  "sms-personal-number": "SMS from a personal number (ignored)",
  "sms-not-debit": "SMS that isn't a debit (ignored)",
  "group-summary": "Summary notification (ignored)",
  empty: "No text",
}

const APP_NAMES: Record<string, string> = {
  "com.google.android.apps.nbu.paisa.user": "Google Pay",
  "com.phonepe.app": "PhonePe",
  "net.one97.paytm": "Paytm",
  "in.org.npci.upiapp": "BHIM",
  "com.google.android.apps.messaging": "Google Messages",
  "com.samsung.android.messaging": "Samsung Messages",
  "com.android.mms": "Messages",
  "com.truecaller": "Truecaller",
  "com.whatsapp": "WhatsApp",
  "sms-inbox": "Bank SMS",
}

const appName = (pkg: string) => (pkg.startsWith("sms:") ? `SMS from ${pkg.slice(4)}` : (APP_NAMES[pkg] ?? pkg))

const when = (ms: number) => (ms ? new Date(ms).toLocaleString("en-IN") : "never")

export default function CapturedNotificationsPage() {
  const [items, setItems] = useState<RawUpiNotification[]>([])
  const [diag, setDiag] = useState<AutoLogDiagnostics | null>(null)
  const [status, setStatus] = useState("")
  const [note, setNote] = useState<string | null>(null)

  const load = useCallback(async () => {
    const s = autoLogSupport()
    if (s === "web") return setStatus("Open this page in the Fintra Android app.")
    if (s === "update-app") return setStatus("Install the latest Fintra app to use this.")
    const enabled = await autoLogEnabled()
    setStatus(enabled ? "Notification access: on" : "Notification access: off")
    setDiag(await autoLogDiagnostics())
    setItems((await capturedRaw()).slice().reverse())
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function reconnect() {
    setNote("Reconnecting…")
    await reconnectListener()
    await new Promise((r) => setTimeout(r, 2500))
    await load()
    setNote(null)
  }

  async function checkNow() {
    const sms = await scanBankSms()
    const r = await rescanShade()
    const smsNote =
      sms == null ? "" : sms.granted ? ` Bank SMS: ${sms.kept} new.` : " Bank SMS: not allowed (Settings → Auto-log)."
    setNote(
      (r == null
        ? "This app version can't check yet."
        : r.connected
          ? `Checked the notification shade: ${r.kept} payment notification(s) captured.`
          : "The notification listener isn't connected. Tap Reconnect, or turn access off and on.") + smsNote
    )
    load()
  }

  const seen = diag?.seen?.slice().reverse() ?? []

  return (
    <div className="mx-auto max-w-2xl px-5 pb-28 pt-6">
      <h1 className="text-xl font-semibold text-[var(--ink)]">Auto-log diagnostics</h1>
      <p className="mt-1 text-sm text-[var(--ink-3)]">{status}</p>

      {diag && (
        <section className="mt-4 space-y-1 rounded-xl border border-[var(--hairline)] p-4 text-sm">
          <p>
            Listener:{" "}
            <strong className={diag.connected ? "text-[var(--pos)]" : "text-[var(--neg)]"}>
              {diag.connected ? "connected" : "not connected"}
            </strong>
          </p>
          <p className="text-[var(--ink-3)]">Last connected: {when(diag.connectedAt)}</p>
          <p className="text-[var(--ink-3)]">Last disconnected: {when(diag.disconnectedAt)}</p>
          <p className="text-[var(--ink-3)]">
            Default SMS app: {APP_NAMES[diag.defaultSms] ?? (diag.defaultSms || "unknown")}
            {diag.defaultSms && APP_NAMES[diag.defaultSms] ? ` (${diag.defaultSms})` : ""}
          </p>
          <p className="text-[var(--ink-3)]">
            Bank SMS: {diag.smsGranted == null ? "needs the latest app" : diag.smsGranted ? "allowed" : "not allowed"}
            {diag.smsGranted ? ` · last read ${when(diag.smsLastScan ?? 0)}` : ""}
          </p>
          {!diag.connected && (
            <p className="pt-1 text-[var(--ink-2)]">
              Not connected: tap Reconnect. If it stays off, turn Fintra&apos;s notification access off and on, and set
              Fintra&apos;s battery use to Unrestricted.
            </p>
          )}
        </section>
      )}
      {!diag && autoLogSupport() === "ready" && (
        <p className="mt-3 text-sm text-[var(--ink-3)]">Diagnostics need the latest Fintra app.</p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={load} className="min-h-10 rounded-lg border border-[var(--hairline-strong)] px-4 text-sm">
          Refresh
        </button>
        <button onClick={reconnect} className="min-h-10 rounded-lg border border-[var(--hairline-strong)] px-4 text-sm">
          Reconnect
        </button>
        <button onClick={checkNow} className="min-h-10 rounded-lg border border-[var(--hairline-strong)] px-4 text-sm">
          Check notifications now
        </button>
        <button
          onClick={() => openAutoLogSettings()}
          className="min-h-10 rounded-lg border border-[var(--hairline-strong)] px-4 text-sm"
        >
          Access settings
        </button>
      </div>
      {note && <p className="mt-3 text-sm text-[var(--ink-2)]">{note}</p>}

      <h2 className="mt-8 text-sm font-semibold text-[var(--ink)]">Notifications seen ({seen.length})</h2>
      <p className="text-xs text-[var(--ink-3)]">App and time only, newest first. Message text is never shown or kept here.</p>
      <ul className="mt-3 divide-y divide-[var(--hairline)] rounded-xl border border-[var(--hairline)] text-sm">
        {seen.map((s, i) => (
          <li key={`${s.pkg}-${s.at}-${i}`} className="flex items-start justify-between gap-3 px-3 py-2">
            <span className="min-w-0">
              <span className="block truncate text-[var(--ink)]">{appName(s.pkg)}</span>
              <span className="block text-xs text-[var(--ink-3)]">{when(s.at)}</span>
            </span>
            <span className={`shrink-0 text-xs ${s.result === "kept" ? "text-[var(--pos)]" : "text-[var(--ink-3)]"}`}>
              {RESULT_LABEL[s.result] ?? s.result}
            </span>
          </li>
        ))}
        {seen.length === 0 && (
          <li className="px-3 py-2 text-[var(--ink-3)]">
            Nothing seen yet. If notifications arrive but nothing shows here, the listener isn&apos;t connected.
          </li>
        )}
      </ul>

      <div className="mt-8 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[var(--ink)]">Captured ({items.length})</h2>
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
                {appName(n.pkg)} · {when(n.postedAt)}
              </p>
              <p className="mt-1 font-medium text-[var(--ink)]">{n.title || "(no title)"}</p>
              <p className="whitespace-pre-line text-[var(--ink-2)]">{n.text || "(no text)"}</p>
              <p className={`mt-2 text-xs ${p ? "text-[var(--pos)]" : "text-[var(--ink-3)]"}`}>
                {p ? `Read as: ₹${p.amount} to ${p.payee ?? p.upiId ?? "unknown"}` : "Ignored (not a payment you made)"}
              </p>
            </li>
          )
        })}
        {items.length === 0 && <li className="text-sm text-[var(--ink-3)]">Nothing captured yet.</li>}
      </ul>
    </div>
  )
}
