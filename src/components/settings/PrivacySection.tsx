"use client"

// Settings → Privacy (FIN-21): what Fintra keeps, where, and how to delete it.
// The full note is at /privacy.

import { useState } from "react"
import Link from "next/link"
import { Loader2 } from "lucide-react"
import { useAuth } from "@/components/auth/AuthProvider"
import { setSmsReading } from "@/lib/autoLog"

export function PrivacySection() {
  const { signOut } = useAuth()
  const [confirming, setConfirming] = useState(false)
  const [typed, setTyped] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function deleteAccount() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch("/api/account", { method: "DELETE" })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.message ?? `Error ${res.status}`)
      }
      // Stop reading SMS and drop anything waiting on this phone.
      await setSmsReading(false)
      try {
        localStorage.clear()
      } catch {}
      await signOut()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete your account.")
      setBusy(false)
    }
  }

  return (
    <section className="rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-4 sm:p-5">
      <h2 className="mb-4 text-base font-extrabold text-[var(--ink)]">Privacy</h2>
      <ul className="flex flex-col gap-2 text-sm text-[var(--ink-2)]">
        <li>Your entries are stored in your Fintra account. Only you can see them.</li>
        <li>
          Bank SMS (if you switch auto-log on) are read on your phone. Only the amount, date and who was paid are saved;
          the message itself never leaves the phone.
        </li>
        <li>Chats with Fintra aren&apos;t saved. Messages go to the AI model you picked to get an answer.</li>
        <li>Export gives you every entry as a spreadsheet, any time.</li>
      </ul>
      <Link href="/privacy" className="mt-3 inline-flex min-h-11 items-center text-sm font-bold text-[var(--brand)]">
        Read the full privacy note
      </Link>

      <div className="mt-2 h-px bg-[var(--hairline)]" />

      {!confirming ? (
        <div className="flex items-center justify-between gap-4 pt-4">
          <div className="min-w-0">
            <p className="text-sm font-bold text-[var(--ink)]">Delete my account</p>
            <p className="mt-0.5 text-xs text-[var(--ink-3)]">Removes your account and every entry, budget and payee for good.</p>
          </div>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-[var(--neg)] px-4 text-sm font-bold text-[var(--neg)] hover:bg-[var(--neg-bg)]"
          >
            Delete
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 pt-4">
          <p className="text-sm text-[var(--ink)]">
            This deletes your account and all your data. It can&apos;t be undone. Export first if you want a copy.
          </p>
          <label className="flex flex-col gap-1.5 text-xs font-bold text-[var(--ink-2)]">
            Type DELETE to confirm
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoCapitalize="characters"
              autoComplete="off"
              className="min-h-11 rounded-xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-base text-[var(--ink)]"
            />
          </label>
          {error && <p className="text-sm text-[var(--neg)]">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={deleteAccount}
              disabled={typed.trim() !== "DELETE" || busy}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--neg)] px-4 text-sm font-bold text-white disabled:opacity-40"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              Delete my account
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirming(false)
                setTyped("")
                setError(null)
              }}
              disabled={busy}
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--hairline-strong)] px-4 text-sm font-bold text-[var(--ink)]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
