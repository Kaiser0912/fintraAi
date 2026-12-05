"use client"

// FIN-20: Someone else paid — what it was for, the total bill, who paid, and
// your share (split equally, or "I know my share"). Saves your share as the
// spending amount with paid_amount = 0 (no money left your account) and
// split_payer = who paid. ₹1,200 split 3 ways logs ₹400; a typed share of 150 logs 150.

import { useEffect, useState } from "react"
import { Minus, Plus } from "lucide-react"
import { FIELD, LABEL, Segmented, Sheet, inr, round2, today } from "./Sheet"
import { splitShare } from "@/lib/ledger"

interface Category {
  id: string
  name: string
  icon: string
}
type Mode = "equal" | "mine"

export function SomeoneElsePaidSheet({ onClose, onSaved }: { onClose: () => void; onSaved: (msg: string) => void }) {
  const [what, setWhat] = useState("")
  const [total, setTotal] = useState("")
  const [who, setWho] = useState("")
  const [mode, setMode] = useState<Mode>("equal")
  const [people, setPeople] = useState(2)
  const [mine, setMine] = useState("")
  const [categories, setCategories] = useState<Category[]>([])
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/categories?type=expense")
      .then((r) => (r.ok ? r.json() : []))
      .then(setCategories)
      .catch(() => {})
  }, [])

  const totalNum = Number(total)
  const totalOk = Number.isFinite(totalNum) && totalNum > 0
  const share = mode === "equal" ? (totalOk ? splitShare(totalNum, people) : 0) : round2(Number(mine))
  const shareOk = Number.isFinite(share) && share >= 0 && (!totalOk || share <= totalNum) && (mode === "equal" || mine !== "")
  const ok = what.trim().length > 0 && totalOk && who.trim().length > 0 && shareOk && Boolean(categoryId)

  async function save() {
    if (!ok || !categoryId) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "expense",
          amount: share,
          paidAmount: 0,
          splitTotal: round2(totalNum),
          splitPeople: people,
          splitPayer: who.trim(),
          splitUneven: mode === "mine",
          categoryId,
          date: today(),
          description: what.trim(),
          status: "paid",
          source: "manual",
        }),
      })
      if (!res.ok) {
        const j = await res.json().catch(() => null)
        throw new Error(j?.issues?.[0]?.message ?? j?.message ?? `Error ${res.status}`)
      }
      window.dispatchEvent(new Event("transaction-added"))
      onSaved(`Logged your ${inr(share)} share of ${what.trim()}`)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title="Someone else paid" onClose={onClose}>
      <label htmlFor="ot-what" className={LABEL}>
        What was it for?
      </label>
      <input id="ot-what" value={what} onChange={(e) => setWhat(e.target.value)} placeholder="e.g. movie night" maxLength={120} className={FIELD} />

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ot-total" className={LABEL}>
            Total bill in ₹
          </label>
          <input
            id="ot-total"
            inputMode="decimal"
            value={total}
            onChange={(e) => setTotal(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder="0"
            className={`${FIELD} tnum`}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ot-who" className={LABEL}>
            Who paid?
          </label>
          <input id="ot-who" value={who} onChange={(e) => setWho(e.target.value)} placeholder="e.g. Priya" maxLength={80} className={FIELD} />
        </div>
      </div>

      <Segmented<Mode>
        value={mode}
        onChange={setMode}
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
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ot-mine" className={LABEL}>
            My share in ₹
          </label>
          <input
            id="ot-mine"
            inputMode="decimal"
            value={mine}
            onChange={(e) => setMine(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder="e.g. 350"
            className={`${FIELD} tnum`}
          />
        </div>
      )}

      <span className={LABEL}>Category</span>
      <div className="flex flex-wrap gap-2">
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c.id === categoryId}
            onClick={() => setCategoryId(c.id)}
            className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${
              c.id === categoryId
                ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--primary-foreground)]"
                : "border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--ink-2)]"
            }`}
          >
            <span aria-hidden>{c.icon}</span> {c.name}
          </button>
        ))}
        {categories.length === 0 && <span className="text-sm text-[var(--ink-3)]">Loading…</span>}
      </div>

      {totalOk && shareOk && (
        <p className="rounded-2xl bg-[var(--brand-bg)] px-4 py-3 text-sm text-[var(--ink)]">
          Logs <strong className="tnum">{inr(share)}</strong> as your spending. No money left your account
          {who.trim() ? `; ${who.trim()} paid ${inr(round2(totalNum))}` : ""}.
        </p>
      )}
      {totalOk && !shareOk && mode === "mine" && mine !== "" && (
        <p className="text-sm text-[var(--neg)]">Your share can&apos;t be more than the bill.</p>
      )}
      {error && <p className="text-sm text-[var(--neg)]">{error}</p>}

      <button
        onClick={save}
        disabled={!ok || busy}
        className="min-h-[52px] rounded-2xl bg-[var(--brand)] px-4 text-base font-extrabold text-[var(--primary-foreground)] disabled:opacity-40"
      >
        {ok ? `Log my ${inr(share)} share` : categoryId ? "Log my share" : "Pick a category"}
      </button>
    </Sheet>
  )
}
