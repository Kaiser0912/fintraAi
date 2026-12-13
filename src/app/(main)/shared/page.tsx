"use client"

// FIN-15: Shared tab. Bills split with friends and money that moved between
// you, this month: four tiles (/api/shared), Someone else paid and Settle up
// (FIN-20/25), and the month's split entries and transfers.

import { useCallback, useEffect, useState } from "react"
import { SettleUpSheet } from "@/components/shared/SettleUpSheet"
import { SomeoneElsePaidSheet } from "@/components/shared/SomeoneElsePaidSheet"
import { inr } from "@/components/shared/Sheet"
import { readCache, writeCache } from "@/lib/cache"
import { monthBounds, sharedKey } from "@/lib/tabData"

interface Summary {
  month: string
  fronted: number
  gotBack: number
  friendsCovered: number
  paidBack: number
  owedToYou: number
  youOwe: number
}

interface Tx {
  id: string
  date: string
  type: "income" | "expense" | "transfer"
  amount: number
  description: string | null
  paidAmount: number | null
  splitTotal: number | null
  splitPeople: number | null
  splitPayer: string | null
  status: string
  transferDirection: "in" | "out" | null
  counterparty: string | null
  category: { name: string; icon: string } | null
}

interface Row {
  id: string
  initial: string
  title: string
  sub: string
  amount: string
  tone: "pos" | "neg" | "ink"
  day: string
}

const whole = (n: number) => `₹${Math.round(Math.abs(n)).toLocaleString("en-IN")}`

function toRow(t: Tx): Row {
  const day = new Date(t.date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })
  if (t.type === "transfer") {
    const who = t.counterparty || "Someone"
    return t.transferDirection === "in"
      ? { id: t.id, initial: who[0].toUpperCase(), title: who, sub: "Paid you back", amount: `+${inr(t.amount)}`, tone: "pos", day }
      : { id: t.id, initial: who[0].toUpperCase(), title: who, sub: "You paid back", amount: `−${inr(t.amount)}`, tone: "ink", day }
  }
  const title = t.description || t.category?.name || "Shared bill"
  if (t.splitPayer) {
    return {
      id: t.id,
      initial: t.splitPayer[0].toUpperCase(),
      title,
      sub: `${t.splitPayer} paid${t.splitTotal ? ` ${whole(t.splitTotal)}` : ""} · your share`,
      amount: inr(t.amount),
      tone: "ink",
      day,
    }
  }
  const paid = t.paidAmount ?? t.splitTotal ?? t.amount
  return {
    id: t.id,
    initial: (t.category?.icon || title[0] || "•").toString(),
    title,
    sub: `You paid ${whole(paid)}${t.splitPeople ? ` · split ${t.splitPeople} ways` : ""} · your share`,
    amount: inr(t.amount),
    tone: "ink",
    day,
  }
}

export default function SharedPage() {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [sheet, setSheet] = useState<"other" | "settle" | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const load = useCallback(async () => {
    // Instant tabs: paint this month's last copy, then refresh.
    const { start, end } = monthBounds()
    const cached = readCache<{ s: Summary; t: Tx[] }>(sharedKey())
    if (cached) {
      setSummary((prev) => prev ?? cached.s)
      setRows((prev) => prev ?? cached.t.filter((x) => x.status === "paid" || x.type === "transfer").map(toRow))
    }
    try {
      const [s, t] = await Promise.all([
        fetch("/api/shared", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject())),
        fetch(`/api/transactions?shared=true&startDate=${start}&endDate=${end}&limit=100`, { cache: "no-store" }).then((r) =>
          r.ok ? r.json() : Promise.reject()
        ),
      ])
      setSummary(s)
      setRows((t.data as Tx[]).filter((x) => x.status === "paid" || x.type === "transfer").map(toRow))
      writeCache(sharedKey(), { s, t: t.data })
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    load()
    window.addEventListener("transaction-added", load)
    return () => window.removeEventListener("transaction-added", load)
  }, [load])

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), 2500)
    return () => clearTimeout(id)
  }, [toast])

  const monthName = summary ? new Date(summary.month + "-01T00:00:00").toLocaleDateString("en-IN", { month: "long" }) : ""

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 px-5 pb-10 pt-6 sm:px-8 lg:pt-12">
      <div>
        <h1 className="hidden text-[28px] font-extrabold tracking-tight text-[var(--ink)] lg:block">Shared</h1>
        <p className="text-sm text-[var(--ink-2)] lg:mt-1">Bills you split with friends, and money that moved between you.</p>
      </div>

      {failed && <p className="text-sm text-[var(--neg)]">Couldn&apos;t load shared money. Try again in a moment.</p>}

      <div className="grid grid-cols-2 gap-2.5">
        <Tile label="You fronted" value={summary?.fronted} />
        <Tile label="Got back" value={summary?.gotBack} tone="pos" />
        <Tile label="Friends covered your share" value={summary?.friendsCovered} />
        <Tile label="You paid back" value={summary?.paidBack} />
      </div>

      {summary && (summary.owedToYou > 0 || summary.youOwe > 0) && (
        <div className="flex flex-col gap-1.5 text-sm">
          {summary.owedToYou > 0 && (
            <p className="flex justify-between">
              <span className="text-[var(--ink-2)]">Friends still owe you</span>
              <span className="tnum font-extrabold text-[var(--pos)]">{whole(summary.owedToYou)}</span>
            </p>
          )}
          {summary.youOwe > 0 && (
            <p className="flex justify-between">
              <span className="text-[var(--ink-2)]">You still owe friends</span>
              <span className="tnum font-extrabold text-[var(--neg)]">{whole(summary.youOwe)}</span>
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <button
          onClick={() => setSheet("other")}
          className="min-h-[52px] rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[15px] font-bold text-[var(--ink)]"
        >
          Someone else paid
        </button>
        <button
          onClick={() => setSheet("settle")}
          className="min-h-[52px] rounded-2xl bg-[var(--brand)] px-3 text-[15px] font-extrabold text-[var(--primary-foreground)]"
        >
          Settle up
        </button>
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-extrabold text-[var(--ink)]">{monthName ? `This month · ${monthName}` : "This month"}</h2>
        {rows === null && !failed && <p className="text-sm text-[var(--ink-3)]">Loading…</p>}
        {rows && rows.length === 0 && (
          <p className="rounded-2xl bg-[var(--surface)] p-4 text-sm text-[var(--ink-2)]">
            Nothing shared yet this month. Split a bill when you pay, log one a friend paid, or settle up.
          </p>
        )}
        {rows && rows.length > 0 && (
          <ul className="divide-y divide-[var(--hairline)] overflow-hidden rounded-2xl bg-[var(--surface)]">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                <span
                  aria-hidden
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-bg)] text-sm font-extrabold text-[var(--brand)]"
                >
                  {r.initial}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-bold text-[var(--ink)]">{r.title}</span>
                  <span className="truncate text-xs text-[var(--ink-3)]">
                    {r.day} · {r.sub}
                  </span>
                </span>
                <span
                  className={`tnum shrink-0 text-sm font-extrabold ${
                    r.tone === "pos" ? "text-[var(--pos)]" : r.tone === "neg" ? "text-[var(--neg)]" : "text-[var(--ink)]"
                  }`}
                >
                  {r.amount}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="rounded-2xl bg-[var(--surface-2)] p-4 text-xs leading-relaxed text-[var(--ink-2)]">
        Fintra counts only your share as spending. Money you front for friends, and money paid back either way, are
        transfers, so your budget stays true.
      </p>

      {sheet === "other" && <SomeoneElsePaidSheet onClose={() => setSheet(null)} onSaved={setToast} />}
      {sheet === "settle" && <SettleUpSheet onClose={() => setSheet(null)} onSaved={setToast} />}
      {toast && (
        <div
          role="status"
          className="fixed inset-x-0 bottom-28 z-50 mx-auto w-fit max-w-[90vw] rounded-full bg-[var(--ink)] px-4 py-2 text-sm text-[var(--app-bg)] shadow-lg lg:bottom-8"
        >
          {toast}
        </div>
      )}
    </div>
  )
}

function Tile({ label, value, tone }: { label: string; value?: number; tone?: "pos" }) {
  const pos = tone === "pos"
  return (
    <div
      className={`flex flex-col gap-0.5 rounded-2xl px-3.5 py-3 ${
        pos ? "bg-[var(--pos-bg)]" : "border border-[var(--hairline)] bg-[var(--surface)]"
      }`}
    >
      <span className={`text-xs font-bold ${pos ? "text-[var(--pos)]" : "text-[var(--ink-2)]"}`}>{label}</span>
      <span className={`tnum text-[22px] font-extrabold ${pos ? "text-[var(--pos)]" : "text-[var(--ink)]"}`}>
        {value == null ? "—" : whole(value)}
      </span>
    </div>
  )
}
