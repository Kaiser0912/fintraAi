"use client"

// FIN-25: Settle up — "I got money back" or "I paid someone back", saved as a
// transfer (/api/transfers), so it never counts as income or spending.

import { useState } from "react"
import { FIELD, LABEL, Segmented, Sheet, inr, round2, today } from "./Sheet"

type Direction = "in" | "out"

export function SettleUpSheet({ onClose, onSaved }: { onClose: () => void; onSaved: (msg: string) => void }) {
  const [direction, setDirection] = useState<Direction>("in")
  const [who, setWho] = useState("")
  const [amount, setAmount] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const amt = Number(amount)
  const ok = who.trim().length > 0 && Number.isFinite(amt) && amt > 0

  async function save() {
    if (!ok) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch("/api/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ direction, counterparty: who.trim(), amount: round2(amt), date: today() }),
      })
      if (!res.ok) {
        const j = await res.json().catch(() => null)
        throw new Error(j?.issues?.[0]?.message ?? j?.message ?? `Error ${res.status}`)
      }
      window.dispatchEvent(new Event("transaction-added"))
      onSaved(direction === "in" ? `Got ${inr(round2(amt))} back from ${who.trim()}` : `Paid ${who.trim()} back ${inr(round2(amt))}`)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title="Settle up" onClose={onClose}>
      <Segmented<Direction>
        value={direction}
        onChange={setDirection}
        options={[
          { value: "in", label: "I got money back" },
          { value: "out", label: "I paid someone back" },
        ]}
      />
      <label htmlFor="st-who" className={LABEL}>
        {direction === "in" ? "Who paid you back?" : "Who did you pay back?"}
      </label>
      <input id="st-who" value={who} onChange={(e) => setWho(e.target.value)} placeholder="e.g. Aman" maxLength={80} className={FIELD} />
      <label htmlFor="st-amt" className={LABEL}>
        Amount in ₹
      </label>
      <input
        id="st-amt"
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
        placeholder="0"
        className={`${FIELD} tnum`}
      />
      {error && <p className="text-sm text-[var(--neg)]">{error}</p>}
      <button
        onClick={save}
        disabled={!ok || busy}
        className="mt-1 min-h-[52px] rounded-2xl bg-[var(--brand)] px-4 text-base font-extrabold text-[var(--primary-foreground)] disabled:opacity-40"
      >
        {ok ? (direction === "in" ? `Record ${inr(round2(amt))} received` : `Record ${inr(round2(amt))} paid back`) : "Record"}
      </button>
      <p className="text-xs text-[var(--ink-3)]">Saved as a transfer, so it doesn&apos;t count as income or spending.</p>
    </Sheet>
  )
}
