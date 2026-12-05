"use client"

// Pay — amount, purpose, category and split (FIN-9/14/19, prototype layout in
// FIN-41). Blue hero with who you're paying and the big amount; below, what
// it's for (recent purposes as chips), Category and Split rows that open
// sheets, the amount keypad on phones, and the Pay button.

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Minus, Plus } from "lucide-react"
import { loadPayDraft, looksLikeMerchant, savePayDraft, type PayDraft } from "@/lib/upiQr"
import { guessCategory } from "@/lib/categoryGuess"
import { BigButton, Keypad, PayScreen, PickerRow } from "@/components/pay/ui"
import { FIELD, Segmented, Sheet } from "@/components/shared/Sheet"
import { splitShare } from "@/lib/ledger"

interface Suggest {
  payee: { id: string; name: string; kind?: string } | null
  purposes: string[]
  category: { id: string; name: string; icon: string } | null
}
interface Category {
  id: string
  name: string
  icon: string
}
type Mode = "equal" | "mine"

const MAX_AMOUNT = 1_00_000
const round2 = (n: number) => Math.round(n * 100) / 100
const fmt = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 })

export default function PayDetailsPage() {
  const router = useRouter()
  const [draft, setDraft] = useState<PayDraft | null | undefined>(undefined)
  const [suggest, setSuggest] = useState<Suggest | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [amount, setAmount] = useState("")
  const [purpose, setPurpose] = useState("")
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [picked, setPicked] = useState(false)
  const [splitOn, setSplitOn] = useState(false)
  const [mode, setMode] = useState<Mode>("equal")
  const [people, setPeople] = useState(2)
  const [mine, setMine] = useState("")
  const [payTo, setPayTo] = useState("") // app-first: optional "paying to"
  const [sheet, setSheet] = useState<"category" | "split" | null>(null)

  useEffect(() => {
    const d = loadPayDraft()
    setDraft(d)
    if (!d) return
    const a = d.amount ?? d.target.amount
    if (a) setAmount(String(a))
    if (d.purpose ?? d.target.note) setPurpose((d.purpose ?? d.target.note) as string)
    if (d.categoryId) {
      setCategoryId(d.categoryId)
      setPicked(true)
    }
    if (d.split) {
      setSplitOn(true)
      setPeople(d.split.people)
      if (a && Math.abs(d.split.share * d.split.people - a) > 0.01) {
        setMode("mine")
        setMine(String(d.split.share))
      }
    }
    if (d.appFirst && d.payeeName) setPayTo(d.payeeName)
    let cancelled = false
    if (d.target.upiId)
      fetch(`/api/payees/suggest?upi=${encodeURIComponent(d.target.upiId)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((s: Suggest | null) => {
          if (cancelled || !s) return
          setSuggest(s)
          if (s.category) setCategoryId((c) => c ?? s.category!.id)
        })
        .catch(() => {})
    fetch("/api/categories?type=expense")
      .then((r) => (r.ok ? r.json() : []))
      .then((cs: Category[]) => !cancelled && setCategories(cs))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  // Suggested category first.
  const orderedCategories = useMemo(() => {
    const first = suggest?.category?.id
    return [...categories].sort((a, b) => (a.id === first ? -1 : b.id === first ? 1 : 0))
  }, [categories, suggest])

  if (draft === undefined) return <div className="min-h-full bg-[var(--brand)]" />

  if (!draft) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-start gap-4 px-5 pt-10">
        <p className="text-[var(--ink-2)]">Nothing to pay yet.</p>
        <Link href="/pay/start" className="inline-flex min-h-11 items-center rounded-xl bg-[var(--brand)] px-5 text-sm font-bold text-[var(--primary-foreground)]">
          Start a payment
        </Link>
      </div>
    )
  }

  const t = draft.target
  const merchant = looksLikeMerchant(t)
  const appFirst = Boolean(draft.appFirst)
  const displayName = appFirst ? payTo.trim() : (suggest?.payee?.name ?? draft.payeeName ?? t.name ?? t.upiId)
  const qrAmount = merchant ? t.amount : null
  const amountNum = Number(amount || 0)
  const amountOk = Number.isFinite(amountNum) && amountNum > 0 && amountNum <= MAX_AMOUNT
  const share = !splitOn ? amountNum : mode === "equal" ? (amountOk ? splitShare(amountNum, people) : 0) : round2(Number(mine))
  const shareOk = !splitOn || (Number.isFinite(share) && share >= 0 && share <= amountNum && (mode === "equal" || mine !== ""))
  const category = categories.find((c) => c.id === categoryId) ?? (suggest?.category?.id === categoryId ? suggest?.category : null)
  const canContinue = amountOk && shareOk && Boolean(categoryId)

  function onPurpose(v: string) {
    setPurpose(v)
    if (!picked) {
      const g = guessCategory(v, categories)
      if (g) setCategoryId(g)
    }
  }

  function onPay() {
    if (!draft) return
    if (!categoryId) return setSheet("category")
    if (!canContinue) return
    savePayDraft(draft.target, {
      amount: round2(amountNum),
      purpose: purpose.trim() || null,
      payeeName: displayName || null,
      appFirst: draft.appFirst,
      categoryId,
      categoryName: category?.name ?? null,
      split: splitOn ? { people, share: round2(share) } : null,
    })
    router.push("/pay/go")
  }

  const kind = merchant ? "Shop" : appFirst ? "" : "Person"
  const payLabel = !amountOk
    ? amountNum > MAX_AMOUNT
      ? "UPI allows up to ₹1,00,000"
      : "Enter an amount"
    : !categoryId
      ? "Pick a category"
      : `Pay ₹${fmt(round2(amountNum))}`

  return (
    <PayScreen
      hero={
        <div className="flex flex-col gap-2.5 px-5 pb-5 pt-[calc(14px+env(safe-area-inset-top))]">
          <div className="flex items-center gap-3">
            <button
              onClick={() => (appFirst ? router.back() : router.replace("/pay"))}
              aria-label={appFirst ? "Back" : "Back to scan"}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-white/15"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-base font-bold">{displayName || "Pay in your UPI app"}</span>
              <span className="truncate text-[13px] opacity-85">
                {appFirst ? "You'll scan or pick who to pay in the app" : [t.upiId, kind].filter(Boolean).join(" · ")}
              </span>
            </div>
          </div>
          <div className="flex flex-col items-center gap-0.5 py-1">
            <label className="sr-only" htmlFor="pay-amount">
              Amount in rupees
            </label>
            <div aria-live="polite" className={`tnum text-[52px] font-extrabold leading-[1.05] tracking-tight ${amount ? "" : "opacity-60"} lg:hidden`}>
              ₹{amount || "0"}
            </div>
            <div className="hidden items-baseline gap-1 lg:flex">
              <span className="text-[40px] font-extrabold opacity-80">₹</span>
              <input
                id="pay-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                placeholder="0"
                autoFocus
                className="tnum w-[220px] bg-transparent text-center text-[52px] font-extrabold tracking-tight outline-none placeholder:text-white/50"
              />
            </div>
            {splitOn && amountOk && shareOk && (
              <span className="rounded-xl bg-white/20 px-3 py-1 text-sm font-semibold">
                Your share ₹{fmt(share)} · {people} people
              </span>
            )}
            {qrAmount != null && amountNum !== qrAmount && (
              <span className="text-xs opacity-85">The shop&apos;s QR asks for ₹{fmt(qrAmount)}</span>
            )}
          </div>
        </div>
      }
      footer={<BigButton onClick={onPay} disabled={!amountOk || (!!categoryId && !shareOk)}>{payLabel}</BigButton>}
    >
      {appFirst && (
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-bold text-[var(--ink-2)]">Paying to (optional)</span>
          <input value={payTo} onChange={(e) => setPayTo(e.target.value)} placeholder="Riya, Sharma Kirana…" maxLength={80} className={FIELD} />
        </label>
      )}
      <div className="flex flex-col gap-2">
        <label htmlFor="pay-purpose" className="text-[13px] font-bold text-[var(--ink-2)]">
          What is it for?
        </label>
        <input id="pay-purpose" value={purpose} onChange={(e) => onPurpose(e.target.value)} placeholder="e.g. dinner with friends" maxLength={80} className={FIELD} />
        {suggest && suggest.purposes.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {suggest.purposes.map((p) => (
              <button key={p} type="button" onClick={() => onPurpose(p)} className="rounded-full border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 py-1.5 text-[13px] font-semibold text-[var(--ink-2)]">
                {p}
              </button>
            ))}
          </div>
        )}
      </div>

      <PickerRow label="Category" value={category ? `${category.icon} ${category.name}` : "Choose"} muted={!category} onClick={() => setSheet("category")} />
      <PickerRow
        label="Split"
        value={splitOn ? (mode === "equal" ? `${people} people, equally` : `My share ₹${mine || "?"}`) : "Not split"}
        onClick={() => setSheet("split")}
      />

      <div className="mt-auto pt-1">
        <Keypad value={amount} onChange={setAmount} />
      </div>

      {sheet === "category" && (
        <Sheet title="Category" onClose={() => setSheet(null)}>
          <div className="flex flex-wrap gap-2">
            {orderedCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={c.id === categoryId}
                onClick={() => {
                  setCategoryId(c.id)
                  setPicked(true)
                  setSheet(null)
                }}
                className={`rounded-full border px-3.5 py-2 text-sm font-semibold ${
                  c.id === categoryId
                    ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--primary-foreground)]"
                    : "border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--ink-2)]"
                }`}
              >
                <span aria-hidden>{c.icon}</span> {c.name}
              </button>
            ))}
            {orderedCategories.length === 0 && <span className="text-sm text-[var(--ink-3)]">Loading…</span>}
          </div>
          <BigButton variant="secondary" onClick={() => setSheet(null)}>
            Close
          </BigButton>
        </Sheet>
      )}

      {sheet === "split" && (
        <Sheet title="Split the bill" onClose={() => setSheet(null)}>
          <p className="text-sm text-[var(--ink-2)]">Only your share counts as spending.</p>
          <Segmented<Mode>
            value={mode}
            onChange={(m) => {
              setMode(m)
              setSplitOn(true)
            }}
            options={[
              { value: "equal", label: "Split equally" },
              { value: "mine", label: "I know my share" },
            ]}
          />
          <div className="flex items-center justify-between rounded-2xl bg-[var(--surface)] px-4 py-2.5">
            <span className="text-sm text-[var(--ink-2)]">Split between</span>
            <span className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Fewer people"
                disabled={people <= 2}
                onClick={() => setPeople((p) => Math.max(2, p - 1))}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--hairline-strong)] disabled:opacity-40"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="tnum min-w-[72px] text-center text-sm font-bold">{people} people</span>
              <button
                type="button"
                aria-label="More people"
                disabled={people >= 20}
                onClick={() => setPeople((p) => Math.min(20, p + 1))}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--hairline-strong)] disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
              </button>
            </span>
          </div>
          {mode === "mine" && (
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-bold">My share in ₹</span>
              <input inputMode="decimal" value={mine} onChange={(e) => setMine(e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 350" className={`${FIELD} tnum`} />
            </label>
          )}
          {amountOk && (
            <p className="rounded-2xl bg-[var(--brand-bg)] px-4 py-3 text-sm">
              {(() => {
                const s = mode === "equal" ? splitShare(amountNum, people) : round2(Number(mine))
                if (!Number.isFinite(s) || (mode === "mine" && mine === "")) return "Enter your share to see the split."
                if (s > amountNum) return "Your share can't be more than the bill."
                return `You pay ₹${fmt(round2(amountNum))}; ₹${fmt(s)} counts as your spending and friends owe you ₹${fmt(round2(amountNum - s))}.`
              })()}
            </p>
          )}
          <BigButton
            onClick={() => {
              setSplitOn(true)
              setSheet(null)
            }}
          >
            Done
          </BigButton>
          <BigButton
            variant="secondary"
            onClick={() => {
              setSplitOn(false)
              setSheet(null)
            }}
          >
            Don&apos;t split this one
          </BigButton>
        </Sheet>
      )}
    </PayScreen>
  )
}
