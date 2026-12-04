"use client"

// FIN-28: "Did it go through?" — asked when you come back from the UPI app
// (or reopen Fintra) while a payment is pending. Yes logs it, No removes it.

import { useCallback, useEffect, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import {
  PAY_FALLBACK_KEY,
  clearPending,
  deletePayment,
  loadPending,
  markPaid,
  addRecentLogged,
  type PendingPayment,
} from "@/lib/payFlow"
import { clearPayDraft } from "@/lib/upiQr"
import { confirmationFor, forgetCaptured } from "@/lib/autoLog"
import { BigButton, CenterScreen, SummaryCard } from "@/components/pay/ui"

export const PAY_DONE_KEY = "fintra-pay-done"

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`

export function PendingPaymentPrompt() {
  const router = useRouter()
  const pathname = usePathname()
  const [pending, setPending] = useState<PendingPayment | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** After "No": the payment that didn't go through (shows "Nothing was logged"). */
  const [failed, setFailed] = useState<PendingPayment | null>(null)

  const refresh = useCallback(() => {
    const p = loadPending()
    setPending(p)
    if (!p) setOpen(false)
    return p
  }, [])

  /** Marks the payment paid and shows the Logged screen. */
  const confirm = useCallback(
    async (p: PendingPayment) => {
      await markPaid(p.txId)
      addRecentLogged(p.amount)
      window.dispatchEvent(new Event("transaction-added"))
      try {
        sessionStorage.setItem(PAY_DONE_KEY, JSON.stringify(p))
      } catch {}
      clearPending()
      clearPayDraft()
      router.push("/pay/done")
    },
    [router]
  )

  useEffect(() => {
    let cancelled = false
    // Before asking: if the UPI app's notification already says it was paid
    // (auto-log), confirm it without a question.
    async function askOrConfirm(p: PendingPayment) {
      const notice = await confirmationFor(p)
      if (cancelled) return
      if (notice) {
        try {
          // App-first with no name: the bank SMS / UPI notification says who was paid.
          const bankName = notice.payee ?? notice.upiId
          if (p.nameFromBank && bankName) {
            await fetch(`/api/transactions/${p.txId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ description: bankName }),
            }).catch(() => {})
            p = { ...p, payeeName: bankName }
          }
          await confirm(p)
          await forgetCaptured(notice.ids)
          return
        } catch {
          // fall through to asking
        }
      }
      setOpen(true)
    }

    // Reopened Fintra with a payment still pending (e.g. Android restarted it).
    const p = refresh()
    if (p && Date.now() - p.handedOffAt > 3000) askOrConfirm(p)

    const onVisible = () => {
      if (document.visibilityState !== "visible") return
      const cur = refresh()
      // Give the UPI app's notification a moment to arrive.
      if (cur && Date.now() - cur.handedOffAt > 1500) setTimeout(() => askOrConfirm(cur), 800)
    }
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("fintra-pay-pending", refresh)
    return () => {
      cancelled = true
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("fintra-pay-pending", refresh)
    }
  }, [refresh, confirm])

  if (failed) {
    return (
      <div className="fixed inset-0 z-50 overflow-y-auto bg-[var(--app-bg)]" role="dialog" aria-modal="true" aria-labelledby="pay-failed">
        <CenterScreen>
          <h1 id="pay-failed" className="text-[32px] font-extrabold leading-[1.12] tracking-tight text-[var(--ink)]">
            Nothing was logged.
          </h1>
          <p className="text-[15px] text-[var(--ink-2)]">
            The payment of {inr(failed.amount)}
            {failed.payeeName && failed.payeeName !== "UPI payment" ? ` to ${failed.payeeName}` : ""} didn&apos;t go through, so your
            ledger is unchanged.
          </p>
          <BigButton
            onClick={() => {
              setFailed(null)
              router.push("/pay/go")
            }}
          >
            Try again
          </BigButton>
          <BigButton
            variant="secondary"
            onClick={() => {
              setFailed(null)
              router.push("/dashboard")
            }}
          >
            Back to Home
          </BigButton>
        </CenterScreen>
      </div>
    )
  }

  if (!pending || !open || pathname?.startsWith("/pay/done")) return null

  async function yes() {
    if (!pending) return
    setBusy(true)
    setError(null)
    try {
      await confirm(pending)
      // The UPI app's notification for this payment is now handled too.
      const notice = await confirmationFor(pending)
      if (notice) await forgetCaptured(notice.ids)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save. Try again.")
    } finally {
      setBusy(false)
    }
  }

  async function no() {
    if (!pending) return
    setBusy(true)
    setError(null)
    try {
      await deletePayment(pending.txId)
      clearPending()
      // The shop's QR didn't go through: reopen the pay screen on "pay in your UPI app".
      if (pending.method === "shop") {
        try {
          sessionStorage.setItem(PAY_FALLBACK_KEY, "shop")
        } catch {}
        if (pathname === "/pay/go") window.location.reload()
        else router.push("/pay/go")
      } else {
        setFailed(pending)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't remove it. Try again.")
    } finally {
      setBusy(false)
    }
  }

  const who = pending.payeeName && pending.payeeName !== "UPI payment" ? pending.payeeName : null
  const what = [pending.purpose, who].filter(Boolean).join(" · ") || "UPI payment"

  // Full screen on phones, like the prototype's "Paid?" step; a dialog on desktop.
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[var(--app-bg)] sm:flex sm:items-center sm:justify-center sm:bg-[color-mix(in_oklab,var(--ink)_50%,transparent)]" role="dialog" aria-modal="true" aria-labelledby="pay-q">
      <div className="min-h-full sm:min-h-0 sm:w-full sm:max-w-md sm:rounded-[26px] sm:bg-[var(--app-bg)]">
        <CenterScreen>
          <span className="text-sm text-[var(--ink-2)]">Welcome back{pending.appLabel ? ` from ${pending.appLabel}` : ""}</span>
          <h1 id="pay-q" className="text-[32px] font-extrabold leading-[1.12] tracking-tight text-[var(--ink)]">
            Did the payment go through?
          </h1>
          <SummaryCard amount={inr(pending.amount)} line1={what} line2={`${pending.categoryName ? `${pending.categoryName} · ` : ""}today`} />
          {error && <p className="text-sm text-[var(--neg)]">{error}</p>}
          <BigButton onClick={yes} disabled={busy}>
            Yes, paid. Log it
          </BigButton>
          <BigButton variant="secondary" onClick={no} disabled={busy}>
            No, it didn&apos;t go through
          </BigButton>
          <button onClick={() => setOpen(false)} disabled={busy} className="min-h-11 text-sm font-semibold text-[var(--ink-3)]">
            Not yet, ask me later
          </button>
        </CenterScreen>
      </div>
    </div>
  )
}
