"use client"

// Auto-log from bank SMS (optional, FIN-22). Bank debit SMS for payments made
// outside Fintra are added automatically as needs-purpose entries (paid,
// source "sms", payee in `counterparty`) and labelled from the Home inbox.
//  - A payment started in Fintra is confirmed by PendingPaymentPrompt instead.
//  - One just confirmed in Fintra (last 30 min) is dropped quietly.
//  - If the same amount is already logged that day or the day before, it asks
//    "Already logged?" rather than adding a possible duplicate.

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import {
  autoLogSupport,
  capturedPayments,
  findAlreadyLogged,
  forgetCaptured,
  matchesPending,
  onCaptured,
  scanBankSms,
  type CapturedPayment,
  type LoggedMatch,
} from "@/lib/autoLog"
import { addRecentLogged, loadPending, wasJustLogged } from "@/lib/payFlow"
import { BigButton } from "@/components/pay/ui"

interface Category {
  id: string
  name: string
}
interface Payee {
  name: string
  upiId: string
  defaultCategoryId: string | null
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`

function dateOf(ms: number) {
  const d = new Date(ms || Date.now())
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

// One run at a time across the app (visibility, SMS events and mounts can overlap).
let running: Promise<void> | null = null

export function AutoLogPrompt() {
  const [asks, setAsks] = useState<{ notice: CapturedPayment; match: LoggedMatch }[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const lookups = useRef<{ others: string | null; payees: Payee[] } | null>(null)

  /** "Others" category and saved payees (for the payee's usual category). */
  const getLookups = useCallback(async () => {
    if (lookups.current) return lookups.current
    const [cats, payees] = await Promise.all([
      fetch("/api/categories?type=expense").then((r) => (r.ok ? (r.json() as Promise<Category[]>) : [])),
      fetch("/api/payees?limit=100").then((r) => (r.ok ? r.json() : null)),
    ])
    lookups.current = {
      others: cats.find((c) => c.name.toLowerCase() === "others")?.id ?? cats[0]?.id ?? null,
      payees: payees?.data ?? [],
    }
    return lookups.current
  }, [])

  /** Adds one outside payment to the inbox. Returns true when saved. */
  const addToInbox = useCallback(
    async (n: CapturedPayment) => {
      const { others, payees } = await getLookups()
      const payee =
        payees.find((p) => n.upiId && p.upiId === n.upiId) ??
        payees.find((p) => n.payee && p.name.toLowerCase() === n.payee.toLowerCase())
      const categoryId = payee?.defaultCategoryId ?? others
      if (!categoryId) return false
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "expense",
          amount: n.amount,
          categoryId,
          date: dateOf(n.postedAt),
          description: null,
          counterparty: (payee?.name ?? n.payee ?? n.upiId ?? "").slice(0, 80) || null,
          needsPurpose: true,
          status: "paid",
          source: "sms",
        }),
      })
      if (!res.ok) return false
      await forgetCaptured(n.ids)
      addRecentLogged(n.amount)
      return true
    },
    [getLookups]
  )

  const refresh = useCallback(async () => {
    if (running) return running
    running = (async () => {
      try {
        await scanBankSms()
        const pending = loadPending()
        const all = await capturedPayments()
        // Confirmed in Fintra a moment ago: drop quietly.
        const done = all.filter((n) => wasJustLogged(n.amount, n.postedAt))
        if (done.length) await forgetCaptured(done.flatMap((n) => n.ids))
        // The payment Fintra handed off is confirmed by PendingPaymentPrompt.
        const rest = all.filter((n) => !done.includes(n) && !(pending && matchesPending(n, pending)))

        const added: CapturedPayment[] = []
        const toAsk: { notice: CapturedPayment; match: LoggedMatch }[] = []
        for (const n of rest) {
          const match = await findAlreadyLogged(n)
          if (match) toAsk.push({ notice: n, match })
          else if (await addToInbox(n)) added.push(n)
        }
        if (added.length) {
          window.dispatchEvent(new Event("transaction-added"))
          const first = added[0]
          const who = first.payee ?? first.upiId
          setToast(
            added.length === 1
              ? `Added ${inr(first.amount)}${who ? ` to ${who}` : ""} to your inbox`
              : `Added ${added.length} payments to your inbox`
          )
        }
        setAsks((prev) => {
          const seen = new Set(prev.map((a) => a.notice.id))
          return [...prev, ...toAsk.filter((a) => !seen.has(a.notice.id))]
        })
      } catch {
        // Try again on the next refresh.
      } finally {
        running = null
      }
    })()
    return running
  }, [addToInbox])

  useEffect(() => {
    if (autoLogSupport() !== "ready") return
    refresh()
    let off = () => {}
    onCaptured(() => setTimeout(refresh, 1500)).then((fn) => (off = fn))
    const onVisible = () => document.visibilityState === "visible" && setTimeout(refresh, 1200)
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      off()
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [refresh])

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(id)
  }, [toast])

  const current = asks[0] ?? null
  // A payment just handed off from Fintra gets its own question first.
  const pending = loadPending()
  const waitForPending = pending && Date.now() - pending.handedOffAt < 10 * 60_000

  async function same() {
    if (!current) return
    await forgetCaptured(current.notice.ids)
    setAsks((q) => q.slice(1))
  }

  async function different() {
    if (!current) return
    if (await addToInbox(current.notice)) {
      window.dispatchEvent(new Event("transaction-added"))
      setToast(`Added ${inr(current.notice.amount)} to your inbox`)
    }
    setAsks((q) => q.slice(1))
  }

  return (
    <>
      {current && !waitForPending && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="autolog-dupe">
          <div className="flex w-full max-w-md flex-col gap-3 rounded-t-[26px] bg-[var(--app-bg)] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-xl sm:rounded-[26px]">
            <p className="text-xs text-[var(--ink-3)]">From your bank SMS</p>
            <h2 id="autolog-dupe" className="text-[22px] font-extrabold text-[var(--ink)]">
              Already logged?
            </h2>
            <p className="text-sm text-[var(--ink-2)]">
              Your bank says <span className="tnum font-bold">{inr(current.notice.amount)}</span> went to{" "}
              {current.notice.payee ?? current.notice.upiId ?? "someone"}. You already have{" "}
              <span className="tnum font-bold">{inr(current.match.amount)}</span>
              {current.match.description ? ` · ${current.match.description}` : ""}
              {current.match.category ? ` · ${current.match.category}` : ""} on{" "}
              {new Date(current.match.date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })}.
            </p>
            <BigButton onClick={same}>Same payment, don&apos;t add it</BigButton>
            <BigButton variant="secondary" onClick={different}>
              Different payment, add to inbox
            </BigButton>
          </div>
        </div>
      )}
      {toast && (
        <div role="status" className="fixed inset-x-0 bottom-28 z-50 mx-auto flex w-fit max-w-[92vw] items-center gap-3 rounded-full bg-[var(--ink)] py-2 pl-4 pr-2 text-sm text-[var(--app-bg)] shadow-lg lg:bottom-8">
          <span className="truncate">{toast}</span>
          <Link href="/dashboard" onClick={() => setToast(null)} className="shrink-0 rounded-full bg-[var(--app-bg)] px-3 py-1 text-xs font-extrabold text-[var(--ink)]">
            Label
          </Link>
        </div>
      )}
    </>
  )
}
