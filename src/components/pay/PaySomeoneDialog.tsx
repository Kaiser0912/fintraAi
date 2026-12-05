"use client"

// FIN-37: Pay someone on desktop. A computer can't open a UPI app, so Fintra
// shows a QR of the payment for the phone to scan:
//   1. who (UPI ID, recent payees), amount, purpose, category, optional split
//   2. QR of the upi://pay link → "Paid. Log it" / "Didn't go through"
//   3. Logged, with Undo
// The entry is saved as pending when the QR is shown, so closing mid-way
// leaves it under "Waiting to confirm" on Home.

import { useEffect, useMemo, useState } from "react"
import QRCode from "qrcode"
import { Minus, Plus } from "lucide-react"
import { FIELD, LABEL, Segmented, Sheet, inr, round2 } from "@/components/shared/Sheet"
import { guessCategory } from "@/lib/categoryGuess"
import { isUpiId, targetFromUpiId, type PayDraft } from "@/lib/upiQr"
import { addRecentLogged, createPendingPayment, deletePayment, markPaid, type PendingPayment } from "@/lib/payFlow"
import { splitShare } from "@/lib/ledger"

export const OPEN_PAY_SOMEONE = "open-pay-someone"

interface Category {
  id: string
  name: string
  icon: string
}
interface Payee {
  name: string
  upiId: string
  defaultCategoryId: string | null
}
type Step = "form" | "qr" | "done"
type Mode = "equal" | "mine"

export function PaySomeoneDialog() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const onOpen = () => setOpen(true)
    window.addEventListener(OPEN_PAY_SOMEONE, onOpen)
    return () => window.removeEventListener(OPEN_PAY_SOMEONE, onOpen)
  }, [])
  return open ? <PaySomeone onClose={() => setOpen(false)} /> : null
}

function PaySomeone({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState<Step>("form")
  const [upi, setUpi] = useState("")
  const [name, setName] = useState("")
  const [amount, setAmount] = useState("")
  const [purpose, setPurpose] = useState("")
  const [categories, setCategories] = useState<Category[]>([])
  const [payees, setPayees] = useState<Payee[]>([])
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [picked, setPicked] = useState(false)
  const [splitOn, setSplitOn] = useState(false)
  const [mode, setMode] = useState<Mode>("equal")
  const [people, setPeople] = useState(2)
  const [mine, setMine] = useState("")
  const [pending, setPending] = useState<PendingPayment | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/categories?type=expense")
      .then((r) => (r.ok ? r.json() : []))
      .then(setCategories)
      .catch(() => {})
    fetch("/api/payees?limit=8")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setPayees(d?.data ?? []))
      .catch(() => {})
  }, [])

  const amt = Number(amount)
  const amtOk = Number.isFinite(amt) && amt > 0 && amt <= 1_00_000
  const share = !splitOn ? amt : mode === "equal" ? splitShare(amt, people) : round2(Number(mine))
  const shareOk = !splitOn || (Number.isFinite(share) && share >= 0 && share <= amt && (mode === "equal" || mine !== ""))
  const upiOk = isUpiId(upi)
  const ok = upiOk && amtOk && shareOk && Boolean(categoryId)
  const category = categories.find((c) => c.id === categoryId) ?? null
  const payeeName = name.trim() || upi.trim().split("@")[0]

  const link = useMemo(() => {
    if (!upiOk || !amtOk) return ""
    // Like real UPI QRs: the UPI ID stays raw (its characters are URL-safe;
    // some apps don't decode %40), other fields use %20 rather than "+".
    const enc = (s: string) => encodeURIComponent(s)
    const parts = [`pa=${upi.trim().toLowerCase()}`, `pn=${enc(payeeName.slice(0, 50))}`, `am=${round2(amt).toFixed(2)}`, "cu=INR"]
    if (purpose.trim()) parts.push(`tn=${enc(purpose.trim().slice(0, 50))}`)
    return `upi://pay?${parts.join("&")}`
  }, [upi, upiOk, amtOk, amt, payeeName, purpose])

  function onPurpose(v: string) {
    setPurpose(v)
    if (!picked) setCategoryId(guessCategory(v, categories))
  }

  function pickPayee(p: Payee) {
    setUpi(p.upiId)
    setName(p.name)
    if (!picked && p.defaultCategoryId) setCategoryId(p.defaultCategoryId)
  }

  async function makeQr() {
    if (!ok || !categoryId) return
    setBusy(true)
    setNote(null)
    try {
      const target = targetFromUpiId(upi, payeeName)
      if (!target) throw new Error("Check the UPI ID.")
      const draft: PayDraft = {
        target,
        amount: round2(amt),
        purpose: purpose.trim() || null,
        payeeName,
        categoryId,
        categoryName: category?.name ?? null,
        split: splitOn ? { people, share: round2(share) } : null,
        createdAt: Date.now(),
      }
      const p = await createPendingPayment(draft)
      setPending(p)
      setQr(await QRCode.toDataURL(link, { margin: 1, width: 240, errorCorrectionLevel: "M" }))
      setStep("qr")
      window.dispatchEvent(new Event("transaction-added"))
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Couldn't make the QR.")
    } finally {
      setBusy(false)
    }
  }

  async function paid() {
    if (!pending) return
    setBusy(true)
    try {
      await markPaid(pending.txId)
      addRecentLogged(pending.amount)
      window.dispatchEvent(new Event("transaction-added"))
      setStep("done")
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Couldn't save.")
    } finally {
      setBusy(false)
    }
  }

  async function notPaid() {
    if (!pending) return
    setBusy(true)
    try {
      await deletePayment(pending.txId)
      setPending(null)
      setQr(null)
      setStep("form")
      setNote("Nothing was logged. Try again, or check the amount and UPI ID.")
      window.dispatchEvent(new Event("transaction-added"))
    } finally {
      setBusy(false)
    }
  }

  async function undo() {
    if (!pending) return
    setBusy(true)
    try {
      await deletePayment(pending.txId)
      window.dispatchEvent(new Event("transaction-added"))
      onClose()
    } finally {
      setBusy(false)
    }
  }

  const title = step === "form" ? "Pay someone" : step === "qr" ? "Scan to pay" : splitOn ? "Paid, split and logged" : "Paid and logged"

  return (
    <Sheet title={title} onClose={onClose}>
      {step === "form" && (
        <>
          <p className="rounded-2xl bg-[var(--brand-bg)] px-4 py-3 text-sm text-[var(--ink)]">
            A computer can&apos;t open a UPI app, so Fintra makes a QR for your phone to scan.
          </p>
          <label htmlFor="p-upi" className={LABEL}>
            Pay to (UPI ID)
          </label>
          <input id="p-upi" value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="name@bank" autoCapitalize="none" autoCorrect="off" className={FIELD} />
          {upi && !upiOk && <p className="-mt-1 text-xs text-[var(--neg)]">A UPI ID looks like name@bank.</p>}
          {payees.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {payees.map((p) => (
                <button
                  key={p.upiId}
                  type="button"
                  aria-pressed={p.upiId === upi.trim().toLowerCase()}
                  onClick={() => pickPayee(p)}
                  className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${
                    p.upiId === upi.trim().toLowerCase()
                      ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--primary-foreground)]"
                      : "border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--ink-2)]"
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL}>Amount in ₹</span>
              <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0" className={`${FIELD} tnum`} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL}>What is it for?</span>
              <input value={purpose} onChange={(e) => onPurpose(e.target.value)} placeholder="e.g. dinner with friends" maxLength={80} className={FIELD} />
            </label>
          </div>

          <span className={LABEL}>
            Category{category && !picked ? <span className="font-semibold text-[var(--ink-3)]"> · guessed</span> : null}
          </span>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={c.id === categoryId}
                onClick={() => {
                  setCategoryId(c.id)
                  setPicked(true)
                }}
                className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${
                  c.id === categoryId
                    ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--primary-foreground)]"
                    : "border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--ink-2)]"
                }`}
              >
                <span aria-hidden>{c.icon}</span> {c.name}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-3 rounded-2xl bg-[var(--surface)] p-4">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-sm font-bold text-[var(--ink)]">
                Split with friends
                {splitOn && amtOk && shareOk && (
                  <span className="block text-xs font-normal text-[var(--ink-3)]">
                    You pay {inr(round2(amt))}; {inr(round2(share))} counts as yours
                  </span>
                )}
              </span>
              <input type="checkbox" checked={splitOn} onChange={(e) => setSplitOn(e.target.checked)} className="h-5 w-5 accent-[var(--brand)]" />
            </label>
            {splitOn && (
              <>
                <Segmented<Mode>
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: "equal", label: "Split equally" },
                    { value: "mine", label: "I know my share" },
                  ]}
                />
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[var(--ink-2)]">Split between</span>
                  <span className="flex items-center gap-3">
                    <button type="button" aria-label="Fewer people" disabled={people <= 2} onClick={() => setPeople((p) => Math.max(2, p - 1))} className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--hairline-strong)] disabled:opacity-40">
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="tnum min-w-[72px] text-center text-sm font-bold">{people} people</span>
                    <button type="button" aria-label="More people" disabled={people >= 20} onClick={() => setPeople((p) => Math.min(20, p + 1))} className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--hairline-strong)] disabled:opacity-40">
                      <Plus className="h-4 w-4" />
                    </button>
                  </span>
                </div>
                {mode === "mine" && (
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL}>My share in ₹</span>
                    <input inputMode="decimal" value={mine} onChange={(e) => setMine(e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 350" className={`${FIELD} tnum`} />
                  </label>
                )}
                {!shareOk && mine !== "" && <p className="text-xs text-[var(--neg)]">Your share can&apos;t be more than the bill.</p>}
              </>
            )}
          </div>

          {note && <p className="text-sm text-[var(--ink-2)]">{note}</p>}
          <button
            onClick={makeQr}
            disabled={!ok || busy}
            className="min-h-[52px] rounded-2xl bg-[var(--brand)] px-4 text-base font-extrabold text-[var(--primary-foreground)] disabled:opacity-40"
          >
            {busy ? "Making QR…" : amtOk ? `Make QR for ${inr(round2(amt))}` : "Make QR"}
          </button>
        </>
      )}

      {step === "qr" && pending && (
        <>
          <div className="text-center">
            <p className="tnum text-[32px] font-extrabold text-[var(--ink)]">{inr(pending.amount)}</p>
            <p className="text-sm text-[var(--ink-2)]">
              {purpose.trim() || "Payment"} · to {upi.trim().toLowerCase()}
            </p>
            {splitOn && <p className="text-sm text-[var(--ink-2)]">Your share {inr(pending.share)}</p>}
          </div>
          <div className="mx-auto rounded-2xl bg-white p-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
            {qr && <img src={qr} alt={`QR code to pay ${inr(pending.amount)} to ${upi.trim()}`} width={240} height={240} />}
          </div>
          <p className="break-all rounded-xl bg-[var(--surface-2)] px-3 py-2 font-mono text-[11px] text-[var(--ink-2)]">{link}</p>
          <p className="text-center text-sm text-[var(--ink-2)]">Scan with any UPI app on your phone, enter your PIN, then come back here.</p>
          {note && <p className="text-sm text-[var(--neg)]">{note}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={paid} disabled={busy} className="min-h-[52px] rounded-2xl bg-[var(--brand)] px-4 text-sm font-extrabold text-[var(--primary-foreground)] disabled:opacity-50">
              Paid. Log it
            </button>
            <button onClick={notPaid} disabled={busy} className="min-h-[52px] rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-bold text-[var(--ink)] disabled:opacity-50">
              Didn&apos;t go through
            </button>
          </div>
        </>
      )}

      {step === "done" && pending && (
        <>
          <div className="flex flex-col gap-1 rounded-2xl bg-[var(--surface)] p-4">
            <span className="text-xs font-bold text-[var(--ink-3)]">{splitOn ? "You paid" : "Logged"}</span>
            <span className="tnum text-[32px] font-extrabold text-[var(--ink)]">{inr(pending.amount)}</span>
            <span className="text-sm text-[var(--ink-2)]">
              {purpose.trim() || "Payment"} · {payeeName}
            </span>
            <span className="text-sm text-[var(--ink-3)]">{category ? `${category.icon} ${category.name} · ` : ""}today</span>
          </div>
          {splitOn && (
            <p className="rounded-2xl bg-[var(--pos-bg)] px-4 py-3 text-sm text-[var(--ink)]">
              Your share {inr(pending.share)} counts as spending; friends owe you {inr(round2(pending.amount - pending.share))}.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={onClose} className="min-h-[52px] rounded-2xl bg-[var(--brand)] px-4 text-sm font-extrabold text-[var(--primary-foreground)]">
              Done
            </button>
            <button onClick={undo} disabled={busy} className="min-h-[52px] rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-sm font-bold text-[var(--ink)] disabled:opacity-50">
              Undo
            </button>
          </div>
        </>
      )}
    </Sheet>
  )
}
