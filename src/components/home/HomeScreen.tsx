"use client"

// FIN-33: Home, from the redesign prototype. Greeting, this month's spending
// against the budget, four shortcuts, "things that need you", the shared
// card, "On pace?" (day-to-day spending, rent excluded), "Where it went"
// (categories merged with their budgets) and Recent. Reads the dashboard
// store (one /api/dashboard request).

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { IndianRupee, MessageCircle, PencilLine, Users } from "lucide-react"
import { useAuth } from "@/components/auth/AuthProvider"
import { getUserDisplay } from "@/utils/userDisplay"
import { useQuickAdd } from "@/components/common/QuickAddProvider"
import { useDashboardStore } from "@/store/dashboardStore"
import { BudgetModal, type EditingBudget } from "@/components/dashboard/BudgetModal"
import { BudgetAlertsCard } from "@/components/home/BudgetAlertsCard"
import { WeeklySummaryCard } from "@/components/home/WeeklySummaryCard"
import { PendingPaymentsCard } from "@/components/dashboard/PendingPaymentsCard"
import { useNeedsPurposeCount } from "@/components/sidebar/nav"
import { Skeleton } from "@/components/ui/skeleton"
import { InlineLabelRow, LabelSheet, useInbox } from "./LabelSheet"

/** Desktop Home inbox: payments made outside Fintra, labelled in place. */
function DesktopInbox() {
  const [isDesktop, setIsDesktop] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)")
    const set = () => setIsDesktop(mq.matches)
    set()
    mq.addEventListener("change", set)
    return () => mq.removeEventListener("change", set)
  }, [])
  const { items, cats, remove } = useInbox(isDesktop)
  if (!isDesktop || items === null) return null
  return (
    <section className={`hidden flex-col gap-3 rounded-[20px] p-5 lg:flex ${items.length ? "bg-[var(--warn-bg)]" : "border border-[var(--hairline)] bg-[var(--surface)]"}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={`text-base font-extrabold ${items.length ? "text-[var(--warn-ink)]" : "text-[var(--ink)]"}`}>
          {items.length === 0 ? "Inbox" : items.length === 1 ? "1 payment needs a purpose" : `${items.length} payments need a purpose`}
        </h2>
        {items.length > 0 && <span className="text-[13px] text-[var(--warn-ink)] opacity-80">Type what it was for; Fintra guesses the category</span>}
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-[var(--ink-2)]">Every payment has a purpose. Nothing to sort out.</p>
      ) : (
        <div className="flex flex-col gap-3 rounded-2xl bg-[var(--surface)] p-4">
          {items.map((t) => (
            <InlineLabelRow key={t.id} tx={t} categories={t.type === "income" ? cats.income : cats.expense} onDone={() => remove(t.id)} />
          ))}
        </div>
      )}
    </section>
  )
}

const inr = (n: number) => `₹${Math.round(Math.abs(n)).toLocaleString("en-IN")}`

function askAssistant(prompt?: string) {
  window.dispatchEvent(new CustomEvent("open-assistant", { detail: { prompt } }))
}

export function HomeScreen() {
  const router = useRouter()
  const { user } = useAuth()
  const { openAdd } = useQuickAdd()
  const { hydrated, totalExpense, expenseByCategory, budgets, recentTransactions, shared, pace, fetchDashboard } =
    useDashboardStore()
  const needsPurpose = useNeedsPurposeCount()
  const [budgetOpen, setBudgetOpen] = useState(false)
  const [editingBudget, setEditingBudget] = useState<EditingBudget | null>(null)
  const [labelOpen, setLabelOpen] = useState(false)

  const { firstName } = getUserDisplay(user)
  const now = new Date()
  const greeting = now.getHours() < 12 ? "Good morning" : now.getHours() < 17 ? "Good afternoon" : "Good evening"
  const dateLine = now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const today = now.getDate()
  const daysLeft = daysInMonth - today

  const overall = budgets?.overall ?? null
  const overallPct = overall && overall.amount > 0 ? Math.min(100, Math.round((totalExpense / overall.amount) * 100)) : 0

  // ── On pace? ── cumulative day-to-day spending vs a straight-line pace of
  // the day-to-day budget (overall budget minus rent).
  const paceView = useMemo(() => {
    if (!pace || !overall || overall.amount <= 0) return null
    const flexBudget = Math.max(0, overall.amount - pace.rent)
    if (flexBudget <= 0) return null
    const perDay = new Array(pace.daysInMonth + 1).fill(0)
    for (const d of pace.daily) {
      const day = Number(d.date.slice(8, 10))
      if (day >= 1 && day <= pace.daysInMonth) perDay[day] += d.amount
    }
    const cum: number[] = []
    let run = 0
    for (let day = 1; day <= pace.daysInMonth; day++) {
      run += perDay[day]
      cum.push(run)
    }
    const dayNow = Math.min(today, pace.daysInMonth)
    const spentNow = cum[dayNow - 1] ?? 0
    const idealNow = Math.round((flexBudget * dayNow) / pace.daysInMonth)
    const diff = idealNow - spentNow
    return {
      flexBudget,
      days: cum.map((c, i) => ({
        bar: i < dayNow ? Math.min(100, (c / flexBudget) * 100) : 0,
        pace: ((i + 1) / pace.daysInMonth) * 100,
      })),
      head: diff >= 0 ? `${inr(diff)} under pace` : `${inr(-diff)} over pace`,
      over: diff < 0,
      sub: `${inr(spentNow)} spent by day ${dayNow}. Pace allows ${inr(idealNow)} of your ${inr(flexBudget)} day-to-day budget.`,
    }
  }, [pace, overall, today])

  // ── Where it went ── categories with spending or a budget, biggest first.
  const cats = useMemo(() => {
    const byId = new Map<string, { id: string; name: string; icon: string; spent: number; budget?: { id: string; amount: number } }>()
    for (const c of expenseByCategory) byId.set(c.categoryId, { id: c.categoryId, name: c.name, icon: c.icon, spent: c.totalAmount })
    for (const b of budgets?.items ?? []) {
      const cur = byId.get(b.categoryId) ?? { id: b.categoryId, name: b.categoryName, icon: b.categoryIcon, spent: b.spent }
      cur.budget = { id: b.id, amount: b.amount }
      byId.set(b.categoryId, cur)
    }
    return [...byId.values()].sort((a, b) => b.spent - a.spent)
  }, [expenseByCategory, budgets])

  const openBudget = (b: EditingBudget | null) => {
    setEditingBudget(b)
    setBudgetOpen(true)
  }

  const shortcuts = [
    { label: "Pay", icon: IndianRupee, onClick: () => router.push("/pay/start") },
    { label: "Split bill", icon: Users, onClick: () => router.push("/pay/start?split=1") },
    { label: "Add by hand", icon: PencilLine, onClick: () => openAdd("expense") },
    { label: "Ask Fintra", icon: MessageCircle, onClick: () => router.push("/chat") },
  ]

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3.5 px-5 pb-10 pt-5 sm:px-8 lg:pt-10">
      <div>
        <span className="text-[13px] text-[var(--ink-3)]">{dateLine}</span>
        <h1 className="text-2xl font-extrabold tracking-tight text-[var(--ink)]">
          {greeting}
          {firstName ? `, ${firstName}` : ""}
        </h1>
      </div>

      {/* This month's spending */}
      <section className="flex flex-col gap-2.5 rounded-3xl bg-[var(--brand)] p-5 text-[var(--primary-foreground)]">
        <span className="text-sm opacity-90">Your spending this month</span>
        {hydrated ? (
          <span className="tnum text-[42px] font-extrabold leading-none tracking-tight">{inr(totalExpense)}</span>
        ) : (
          <Skeleton className="h-10 w-40 bg-white/25" />
        )}
        {overall ? (
          <button onClick={() => openBudget({ id: overall.id, categoryId: null, amount: overall.amount })} className="flex flex-col gap-2 text-left">
            <span className="h-2.5 overflow-hidden rounded-full bg-white/25">
              <span className="block h-full rounded-full bg-[var(--warn)]" style={{ width: `${overallPct}%` }} />
            </span>
            <span className="text-sm opacity-90">
              {overallPct}% of your {inr(overall.amount)} budget · {daysLeft} {daysLeft === 1 ? "day" : "days"} left
            </span>
          </button>
        ) : (
          <button onClick={() => openBudget(null)} className="w-fit text-sm font-bold underline underline-offset-2 opacity-95">
            Set a monthly budget
          </button>
        )}
        {shared && shared.fronted > 0 && (
          <span className="rounded-xl bg-white/15 px-3 py-2 text-[13px]">
            {inr(shared.fronted)} you paid for friends is not counted. It shows under Shared.
          </span>
        )}
      </section>

      {/* Shortcuts */}
      <div className="grid grid-cols-4 gap-2">
        {shortcuts.map((s) => (
          <button
            key={s.label}
            onClick={s.onClick}
            className="flex min-h-[84px] flex-col items-center justify-center gap-1.5 rounded-[18px] border border-[var(--hairline)] bg-[var(--surface)] px-1 py-2.5 text-xs font-bold text-[var(--ink)]"
          >
            <span aria-hidden className="flex h-[38px] w-[38px] items-center justify-center rounded-xl bg-[var(--brand-bg)] text-[var(--brand)]">
              <s.icon className="h-5 w-5" />
            </span>
            {s.label}
          </button>
        ))}
      </div>

      {/* Budgets at 80% or over (FIN-44) */}
      {hydrated && <BudgetAlertsCard budgets={budgets} />}

      {/* Mondays, or from the weekly notification (FIN-46) */}
      <WeeklySummaryCard />

      {/* Desktop (FIN-37): the inbox, labelled inline */}
      <DesktopInbox />

      {/* Phone: things that need you → Label sheet */}
      {needsPurpose > 0 && (
        <section className="flex flex-col gap-2 rounded-[20px] bg-[var(--warn-bg)] p-4 lg:hidden">
          <h2 className="text-base font-extrabold text-[var(--warn-ink)]">
            {needsPurpose === 1 ? "1 thing needs you" : `${needsPurpose} things need you`}
          </h2>
          <button onClick={() => setLabelOpen(true)} className="flex items-center gap-3 rounded-2xl bg-[var(--surface)] px-3.5 py-3 text-left">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--warn)]" />
            <span className="flex-1 text-sm text-[var(--ink)]">
              {needsPurpose === 1 ? "1 payment needs a purpose" : `${needsPurpose} payments need a purpose`}
            </span>
            <span className="text-sm font-extrabold text-[var(--brand)]">Label</span>
          </button>
        </section>
      )}
      <PendingPaymentsCard />

      {/* Shared */}
      <Link href="/shared" className="flex flex-col gap-2 rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-4">
        <span className="flex items-baseline justify-between">
          <span className="text-base font-extrabold text-[var(--ink)]">Shared with friends</span>
          <span className="text-[13px] text-[var(--ink-3)]">this month</span>
        </span>
        <span className="grid grid-cols-2 gap-3 text-sm">
          <span className="flex flex-col">
            <span className="text-[var(--ink-2)]">You fronted</span>
            <span className="tnum text-lg font-extrabold text-[var(--ink)]">{inr(shared?.fronted ?? 0)}</span>
          </span>
          <span className="flex flex-col">
            <span className="text-[var(--ink-2)]">Got back</span>
            <span className="tnum text-lg font-extrabold text-[var(--pos)]">{inr(shared?.gotBack ?? 0)}</span>
          </span>
        </span>
      </Link>

      {/* On pace? */}
      <section className="flex flex-col gap-2 rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-extrabold text-[var(--ink)]">On pace?</h2>
          <span className="text-[13px] text-[var(--ink-3)]">rent excluded</span>
        </div>
        {paceView ? (
          <>
            <p className={`text-lg font-extrabold ${paceView.over ? "text-[var(--neg)]" : "text-[var(--pos)]"}`}>{paceView.head}</p>
            <div role="img" aria-label={`Day-to-day spending so far against budget pace. ${paceView.head}. ${paceView.sub}`} className="flex h-[96px] items-end gap-[2px]">
              {paceView.days.map((d, i) => (
                <div key={i} className="relative flex h-full flex-1 items-end">
                  <div className="w-full rounded-t-sm bg-[var(--brand)]" style={{ height: `${d.bar}%` }} />
                  <div aria-hidden className="absolute inset-x-0 h-[3px] rounded-full bg-[var(--warn)]" style={{ bottom: `${d.pace}%` }} />
                </div>
              ))}
            </div>
            <div className="flex justify-between text-[11px] text-[var(--ink-3)]">
              <span>1st</span>
              <span>bars: spent so far · amber: pace</span>
              <span>{daysInMonth}th</span>
            </div>
            <p className="text-[13px] text-[var(--ink-2)]">{paceView.sub}</p>
          </>
        ) : (
          <p className="text-sm text-[var(--ink-2)]">
            {hydrated ? (
              <>
                Set a monthly budget to see if you&apos;re on pace.{" "}
                <button onClick={() => openBudget(null)} className="font-bold text-[var(--brand)]">
                  Set budget
                </button>
              </>
            ) : (
              "Loading…"
            )}
          </p>
        )}
      </section>

      {/* Where it went */}
      <section className="flex flex-col gap-3 rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-extrabold text-[var(--ink)]">Where it went</h2>
          <button onClick={() => openBudget(null)} className="text-[13px] font-bold text-[var(--brand)]">
            Add budget
          </button>
        </div>
        {cats.length === 0 && <p className="text-sm text-[var(--ink-2)]">{hydrated ? "No spending yet this month." : "Loading…"}</p>}
        {cats.map((c) => {
          const over = c.budget && c.spent > c.budget.amount
          const width = c.budget
            ? Math.min(100, (c.spent / c.budget.amount) * 100)
            : Math.max(c.spent > 0 ? 2 : 0, (c.spent / (totalExpense || 1)) * 100)
          return (
            <button
              key={c.id}
              onClick={() => openBudget(c.budget ? { id: c.budget.id, categoryId: c.id, amount: c.budget.amount } : { categoryId: c.id, amount: 0 })}
              className="flex flex-col gap-1.5 text-left"
            >
              <span className="flex justify-between text-sm">
                <span className="font-bold text-[var(--ink)]">
                  <span aria-hidden>{c.icon}</span> {c.name}
                </span>
                <span className="tnum font-extrabold text-[var(--ink)]">{inr(c.spent)}</span>
              </span>
              <span className="h-2 overflow-hidden rounded-full bg-[var(--surface-2)]">
                <span className={`block h-full rounded-full ${over ? "bg-[var(--neg)]" : "bg-[var(--brand)]"}`} style={{ width: `${width}%` }} />
              </span>
              {c.budget && (
                <span className={`text-xs ${over ? "text-[var(--neg)]" : "text-[var(--ink-2)]"}`}>
                  {over ? `Over budget by ${inr(c.spent - c.budget.amount)}` : `${inr(c.budget.amount - c.spent)} left of ${inr(c.budget.amount)}`}
                </span>
              )}
            </button>
          )
        })}
      </section>

      {/* Recent */}
      <section className="flex flex-col gap-1 rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-extrabold text-[var(--ink)]">Recent</h2>
          <Link href="/transactions" className="flex min-h-11 items-center text-sm font-bold text-[var(--brand)]">
            See all
          </Link>
        </div>
        {recentTransactions.length === 0 && (
          <p className="text-sm text-[var(--ink-2)]">
            {hydrated ? (
              <>
                Nothing logged yet.{" "}
                <button onClick={() => askAssistant("What can you help me with?")} className="font-bold text-[var(--brand)]">
                  Ask Fintra
                </button>
              </>
            ) : (
              "Loading…"
            )}
          </p>
        )}
        <ul className="divide-y divide-[var(--hairline)]">
          {recentTransactions.slice(0, 5).map((t) => {
            const title = t.type === "transfer" ? t.counterparty || "Transfer" : t.description || t.counterparty || t.category?.name || "Entry"
            const sub = [
              new Date(t.date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
              t.type === "transfer" ? (t.transferDirection === "in" ? "Paid you back" : "You paid back") : t.category?.name,
              t.status === "pending" ? "waiting to confirm" : null,
            ]
              .filter(Boolean)
              .join(" · ")
            const sign = t.type === "income" || (t.type === "transfer" && t.transferDirection === "in") ? "+" : ""
            return (
              <li key={t.id} className="flex items-center gap-3 py-2.5">
                <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-bg)] text-base">
                  {t.category?.icon ?? title[0]?.toUpperCase()}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-bold text-[var(--ink)]">{title}</span>
                  <span className="truncate text-xs text-[var(--ink-3)]">{sub}</span>
                </span>
                <span className={`tnum shrink-0 text-sm font-extrabold ${sign ? "text-[var(--pos)]" : "text-[var(--ink)]"}`}>
                  {sign}
                  {inr(t.amount)}
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      <BudgetModal open={budgetOpen} onOpenChange={setBudgetOpen} editing={editingBudget} onSaved={fetchDashboard} />
      {labelOpen && <LabelSheet onClose={() => setLabelOpen(false)} />}
    </div>
  )
}
