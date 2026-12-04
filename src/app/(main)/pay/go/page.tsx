"use client"

// Pay — hand-off to a UPI app.
//  - Big shop (verified merchant QR scanned in Fintra): the QR goes to the UPI
//    app exactly as scanned; these payments aren't refused.
//  - Everything else: the UPI app opens on its home screen and you scan or pick
//    the person there. UPI refuses payments to personal IDs and small shops
//    that another app starts ("exceeded the bank limit"), so Fintra never
//    pre-fills those.
// The payment is saved as pending first; PendingPaymentPrompt (or a matching
// bank SMS) confirms it when you come back.

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, Check, Copy, ExternalLink } from "lucide-react"
import { loadPayDraft, looksLikeMerchant, type PayDraft } from "@/lib/upiQr"
import {
  PAY_FALLBACK_KEY,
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

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`

type Mode = "shop" | "app"

export default function PayGoPage() {
  const router = useRouter()
  const [draft, setDraft] = useState<PayDraft | null>(null)
  const [mode, setMode] = useState<Mode>("app")
  const [shopFailed, setShopFailed] = useState(false)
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
    // Back after the shop's QR didn't go through: pay in the UPI app instead.
    let failed = false
    try {
      failed = sessionStorage.getItem(PAY_FALLBACK_KEY) === "shop"
      sessionStorage.removeItem(PAY_FALLBACK_KEY)
    } catch {}
    setShopFailed(failed)
    setMode(!failed && !d.appFirst && looksLikeMerchant(d.target) && d.target.raw ? "shop" : "app")
  }, [router])

  if (!draft) return <div className="mx-auto max-w-md px-5 pt-6" />

  const t = draft.target
  const amount = draft.amount as number
  const name = draft.payeeName || t.name || t.upiId || ""
  const canShop = !draft.appFirst && looksLikeMerchant(t) && Boolean(t.raw)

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
      await handOff({ method: "shop" })
      openShopQr(t.raw as string)
    })

  const openApp = (app: UpiApp) =>
    run(async () => {
      // A scanned UPI ID is copied too, ready to paste in the app.
      if (t.upiId) setCopied(await copyText(t.upiId))
      await handOff({ method: "app", appId: app.id, appLabel: app.label })
      if (!(await openUpiApp(app))) setManualApp(app.label)
    })

  return (
    <div className="mx-auto flex max-w-md flex-col gap-5 px-5 pb-28 pt-6">
      <header>
        <button
          onClick={() => router.back()}
          className="flex min-h-10 items-center gap-1 rounded-full pr-3 text-sm text-[var(--ink-3)] hover:bg-[var(--surface-2)]"
        >
          <ArrowLeft className="ml-2 h-5 w-5" aria-hidden />
          Edit details
        </button>
      </header>

      <section className="rounded-2xl border border-[var(--hairline)] p-5 text-center">
        <p className="text-sm text-[var(--ink-3)]">Paying</p>
        {name && <p className="mt-1 truncate text-lg font-medium text-[var(--ink)]">{name}</p>}
        <p className="tnum mt-2 text-4xl font-semibold text-[var(--ink)]">{inr(amount)}</p>
        <p className="mt-2 text-xs text-[var(--ink-3)]">
          {[draft.categoryName, draft.purpose !== draft.categoryName && draft.purpose, draft.split && `your share ${inr(draft.split.share)}`]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </section>

      {error && (
        <p role="alert" className="rounded-xl bg-[var(--neg-bg)] px-4 py-3 text-sm text-[var(--neg)]">
          {error}
        </p>
      )}

      {mode === "shop" && (
        <section className="space-y-3">
          <button
            onClick={payShop}
            disabled={busy}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 text-sm font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
          >
            Pay in your UPI app
            <ExternalLink className="h-4 w-4" aria-hidden />
          </button>
          {t.amount == null && (
            <p className="text-sm text-[var(--ink-2)]">
              This QR has no amount: enter <strong className="tnum">{inr(amount)}</strong> in the UPI app.
            </p>
          )}
          <button onClick={() => setMode("app")} className="text-sm text-[var(--ink-3)] underline">
            Didn&apos;t work? Open your UPI app instead
          </button>
        </section>
      )}

      {mode === "app" && (
        <section className="space-y-3">
          {shopFailed && (
            <p role="status" className="rounded-xl bg-[var(--surface-2)] px-4 py-3 text-sm text-[var(--ink-2)]">
              The shop&apos;s QR didn&apos;t go through. Pay from inside your UPI app instead:
            </p>
          )}
          <div className="rounded-2xl border border-[var(--hairline)] p-4">
            <p className="text-sm font-medium text-[var(--ink)]">Pay {inr(amount)} in your UPI app</p>
            <p className="mt-1 text-xs text-[var(--ink-3)]">
              {t.upiId
                ? `It opens on its home screen with the UPI ID copied. Scan the QR there or paste ${t.upiId}, pay, then come back.`
                : "It opens on its home screen. Scan the QR or pick the person there, pay, then come back."}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {UPI_APPS.map((app) => (
                <button
                  key={app.id}
                  onClick={() => openApp(app)}
                  disabled={busy}
                  className="min-h-11 rounded-xl bg-[var(--brand)] px-3 text-sm font-semibold text-[var(--primary-foreground)] disabled:opacity-50"
                >
                  {app.label}
                </button>
              ))}
            </div>
            {t.upiId && (
              <button
                onClick={async () => setCopied(await copyText(t.upiId))}
                className="mt-3 flex min-h-11 w-full items-center justify-between gap-3 rounded-xl bg-[var(--surface-2)] px-4 text-left"
              >
                <span className="truncate font-mono text-sm text-[var(--ink)]">{t.upiId}</span>
                <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--ink-2)]">
                  {copied ? <Check className="h-4 w-4 text-[var(--pos)]" /> : <Copy className="h-4 w-4" />}
                  {copied ? "Copied" : "Copy"}
                </span>
              </button>
            )}
            {manualApp && (
              <p role="status" className="mt-3 text-sm text-[var(--ink-2)]">
                Open {manualApp} yourself, pay {inr(amount)}, then come back here.
              </p>
            )}
          </div>
          {canShop && !shopFailed && (
            <button onClick={() => setMode("shop")} className="text-sm text-[var(--ink-3)] underline">
              Use the shop&apos;s QR instead
            </button>
          )}
        </section>
      )}

      <p className="text-center text-xs text-[var(--ink-3)]">
        When you come back, Fintra asks if the payment went through before logging it.
      </p>
    </div>
  )
}
