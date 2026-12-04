"use client"

// Shared tab. This month's money shared with friends, from /api/shared:
// what you fronted, got back, what friends covered for you, what you paid back.
// FIN-15 adds the entries list; FIN-20/25 add "Someone else paid" and "Settle up".

import { useEffect, useState } from "react"

interface Shared {
  month: string
  fronted: number
  gotBack: number
  friendsCovered: number
  paidBack: number
  owedToYou: number
  youOwe: number
}

const inr = (n: number) => `₹${Math.round(Math.abs(n)).toLocaleString("en-IN")}`

export default function SharedPage() {
  const [data, setData] = useState<Shared | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const load = () =>
      fetch("/api/shared", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then(setData)
        .catch(() => setFailed(true))
    load()
    window.addEventListener("transaction-added", load)
    return () => window.removeEventListener("transaction-added", load)
  }, [])

  const monthName = data
    ? new Date(data.month + "-01T00:00:00").toLocaleDateString("en-IN", { month: "long" })
    : ""

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 px-5 pb-10 pt-6 sm:px-8 lg:pt-12">
      <div className="hidden lg:block">
        <h1 className="text-[28px] font-extrabold tracking-tight text-[var(--ink)]">Shared</h1>
      </div>
      <p className="text-sm text-[var(--ink-2)]">
        Money shared with friends{monthName ? ` in ${monthName}` : ""}. None of this counts as your spending or
        income.
      </p>

      {failed && <p className="text-sm text-[var(--neg)]">Couldn&apos;t load shared money. Pull to refresh or try again.</p>}

      <div className="grid grid-cols-2 gap-3">
        <Tile label="You fronted" value={data?.fronted} hint="Paid for friends" />
        <Tile label="Got back" value={data?.gotBack} hint="Friends paid you" tone="pos" />
        <Tile label="Friends covered" value={data?.friendsCovered} hint="Your share they paid" />
        <Tile label="You paid back" value={data?.paidBack} hint="You paid friends" />
      </div>

      {data && (data.owedToYou !== 0 || data.youOwe !== 0) && (
        <div className="flex flex-col gap-2 rounded-2xl bg-[var(--surface)] p-4 text-sm">
          {data.owedToYou > 0 && (
            <p className="flex justify-between">
              <span className="text-[var(--ink-2)]">Friends still owe you</span>
              <span className="tnum font-extrabold text-[var(--pos)]">{inr(data.owedToYou)}</span>
            </p>
          )}
          {data.youOwe > 0 && (
            <p className="flex justify-between">
              <span className="text-[var(--ink-2)]">You still owe friends</span>
              <span className="tnum font-extrabold text-[var(--neg)]">{inr(data.youOwe)}</span>
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function Tile({ label, value, hint, tone }: { label: string; value?: number; hint: string; tone?: "pos" }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl bg-[var(--surface)] p-4">
      <span className="text-[13px] text-[var(--ink-2)]">{label}</span>
      <span className={`tnum text-[22px] font-extrabold ${tone === "pos" ? "text-[var(--pos)]" : "text-[var(--ink)]"}`}>
        {value == null ? "—" : inr(value)}
      </span>
      <span className="text-xs text-[var(--ink-3)]">{hint}</span>
    </div>
  )
}
