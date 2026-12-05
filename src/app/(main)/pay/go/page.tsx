"use client"

// Pay — choose the UPI app (prototype layout in FIN-41).
//  - Big shop (verified merchant QR scanned in Fintra): the QR goes to the UPI
//    app exactly as scanned; these payments aren't refused.
//  - Everything else: the UPI app opens on its home screen and you scan or pick
//    the person there. UPI refuses payments to personal IDs and small shops
//    that another app starts ("exceeded the bank limit"), so Fintra never
//    pre-fills those.
// The payment is saved as pending first; the "Did it go through?" screen (or a
// matching bank SMS) confirms it when you come back.

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Check, Copy } from "lucide-react"
import { loadPayDraft, looksLikeMerchant, type PayDraft } from "@/lib/upiQr"
import {
  PAY_FALLBACK_KEY,
  PREFERRED_APP_KEY,
  UPI_APPS,
  copyText,
  createPendingPayment,
  loadPending,
  openShopQr,
  openUpiApp,
  savePending,
  type PendingPayment,
  type UpiApp,
} from "@/lib/payFlow"
import { BigButton, PayScreen } from "@/components/pay/ui"

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
const LAST_APP_KEY = PREFERRED_APP_KEY

export default function PayGoPage() {
  const router = useRouter()
  const [draft, setDraft] = useState<PayDraft | null>(null)
  const [shopFailed, setShopFailed] = useState(false)
  const [useShop, setUseShop] = useState(false)
  const [lastApp, setLastApp] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [manualApp, setManualApp] = useState<string | null>(null)

  useEffect(() => {
    const d = loadPayDraft()
    if (!d || !d.amount || !d.categoryId) {
      router.replace(d ? "/pay/payee" : "/pay")
      return
    }
    setDraft(d)
    let failed = false
    try {
      failed = sessionStorage.getItem(PAY_FALLBACK_KEY) === "shop"
      sessionStorage.removeItem(PAY_FALLBACK_KEY)
      setLastApp(localStorage.getItem(LAST_APP_KEY))
    } catch {}
    setShopFailed(failed)
    setUseShop(!failed && !d.appFirst && looksLikeMerchant(d.target) && Boolean(d.target.raw))
  }, [router])

  if (!draft) return <div className="min-h-full bg-[var(--brand)]" />

  const t = draft.target
  const amount = draft.amount as number
  const name = draft.payeeName || t.name || t.upiId || ""
  const canShop = !draft.appFirst && looksLikeMerchant(t) && Boolean(t.raw)
  const forLine = [draft.purpose, draft.categoryName].filter(Boolean).join(" · ")
  const apps = [...UPI_APPS].sort((a, b) => (a.id === lastApp ? -1 : b.id === lastApp ? 1 : 0))

  /** Saves the pending payment once; later taps reuse it. */
  async function handOff(how: Pick<PendingPayment, "method" | "appId" | "appLabel">) {
    const existing = loadPending()
    const p =
      existing && existing.upiId === t.upiId && existing.amount === amount
        ? existing
        : await createPendingPayment(draft as PayDraft)
    savePending({ ...p, ...how, handedOffAt: Date.now() })
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError(null)
    setManualApp(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start the payment.")
    } finally {
      setBusy(false)
    }
  }

  const payShop = () =>
    run(async () => {
      await handOff({ method: "shop", appLabel: "your UPI app" })
      openShopQr(t.raw as string)
    })

  const openApp = (app: UpiApp) =>
    run(async () => {
      try {
        localStorage.setItem(LAST_APP_KEY, app.id)
      } catch {}
      // A scanned UPI ID is copied too, ready to paste in the app.
      if (t.upiId) setCopied(await copyText(t.upiId))
      await handOff({ method: "app", appId: app.id, appLabel: app.label })
      if (!(await openUpiApp(app))) setManualApp(app.label)
    })

  return (
    <PayScreen
      hero={
        <div className="flex flex-col gap-1 px-5 pb-6 pt-[calc(24px+env(safe-area-inset-top))]">
          <span className="text-sm opacity-85">{name ? `Paying ${name}` : "Paying"}</span>
          <span className="tnum text-[46px] font-extrabold tracking-tight">{inr(amount)}</span>
          {forLine && <span className="text-[15px] opacity-90">For {forLine}</span>}
          {draft.split && (
            <span className="text-sm opacity-90">Your share {inr(draft.split.share)}, the rest is fronted for friends</span>
          )}
        </div>
      }
      footer={
        <BigButton variant="secondary" onClick={() => router.back()}>
          Back
        </BigButton>
      }
    >
      {error && (
        <p role="alert" className="rounded-xl bg-[var(--neg-bg)] px-4 py-3 text-sm text-[var(--neg)]">
          {error}
        </p>
      )}
      {shopFailed && (
        <p role="status" className="rounded-xl bg-[var(--surface-2)] px-4 py-3 text-sm text-[var(--ink-2)]">
          The shop&apos;s QR didn&apos;t go through. Pay from inside your UPI app instead.
        </p>
      )}

      <h2 className="text-xl font-extrabold">Pay with</h2>
      {useShop ? (
        <>
          <p className="-mt-2 text-[13px] text-[var(--ink-2)]">
            The shop&apos;s QR goes to your UPI app as scanned{t.amount == null ? `; enter ${inr(amount)} there` : ", amount filled in"}. You only enter your UPI PIN.
          </p>
          <BigButton onClick={payShop} disabled={busy}>
            Open my UPI app
          </BigButton>
          <button onClick={() => setUseShop(false)} className="text-sm font-bold text-[var(--brand)]">
            Didn&apos;t work? Pick an app and scan there
          </button>
        </>
      ) : (
        <>
          <p className="-mt-2 text-[13px] text-[var(--ink-2)]">
            {t.upiId
              ? "It opens on its home screen with the UPI ID copied. Scan the QR there or paste the ID, pay, then come back."
              : "It opens on its home screen. Scan the QR or pick the person there, pay, then come back."}
          </p>
          <ul className="flex flex-col gap-2">
            {apps.map((a) => (
              <li key={a.id}>
                <button
                  onClick={() => openApp(a)}
                  disabled={busy}
                  className={`flex min-h-14 w-full items-center gap-3 rounded-2xl border bg-[var(--surface)] px-4 text-left disabled:opacity-50 ${
                    a.id === lastApp ? "border-[var(--brand)]" : "border-[var(--hairline)]"
                  }`}
                >
                  <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-bg)] text-sm font-extrabold text-[var(--brand)]">
                    {a.label[0]}
                  </span>
                  <span className="flex-1 text-[15px] font-bold">{a.label}</span>
                  {a.id === lastApp && <span className="text-xs font-bold text-[var(--brand)]">Last used</span>}
                </button>
              </li>
            ))}
          </ul>
          {t.upiId && (
            <button
              onClick={async () => setCopied(await copyText(t.upiId))}
              className="flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-[var(--surface-2)] px-4 text-left"
            >
              <span className="truncate font-mono text-sm">{t.upiId}</span>
              <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-[var(--ink-2)]">
                {copied ? <Check className="h-4 w-4 text-[var(--pos)]" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copied" : "Copy"}
              </span>
            </button>
          )}
          {manualApp && (
            <p role="status" className="text-sm text-[var(--ink-2)]">
              Open {manualApp} yourself, pay {inr(amount)}, then come back here.
            </p>
          )}
          {canShop && !shopFailed && (
            <button onClick={() => setUseShop(true)} className="text-sm font-bold text-[var(--brand)]">
              Use the shop&apos;s QR instead
            </button>
          )}
        </>
      )}
    </PayScreen>
  )
}
