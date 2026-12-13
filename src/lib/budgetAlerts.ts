/**
 * FIN-44: budget alerts. A budget is "near" from 80% used and "over" from
 * 100%. Each alert shows once per budget per level per month: dismissing
 * "near" hides it until the same budget goes over; a new month starts clean.
 */

export type AlertLevel = "near" | "over"

export interface BudgetAlert {
  id: string
  /** Category name, or null for the overall monthly budget. */
  name: string | null
  spent: number
  amount: number
  percent: number
  level: AlertLevel
}

export const NEAR_PERCENT = 80

export function alertLevel(spent: number, amount: number): AlertLevel | null {
  if (!(amount > 0)) return null
  const pct = (spent / amount) * 100
  if (pct >= 100) return "over"
  if (pct >= NEAR_PERCENT) return "near"
  return null
}

interface BudgetsInput {
  overall: { id: string; amount: number; spent: number } | null
  items: { id: string; categoryName: string; amount: number; spent: number }[]
}

/** Budgets that need attention: over first, then by how much is used. */
export function budgetAlerts(b: BudgetsInput | null | undefined): BudgetAlert[] {
  if (!b) return []
  const all = [
    ...(b.overall ? [{ id: b.overall.id, name: null, spent: b.overall.spent, amount: b.overall.amount }] : []),
    ...b.items.map((i) => ({ id: i.id, name: i.categoryName, spent: i.spent, amount: i.amount })),
  ]
  const alerts: BudgetAlert[] = []
  for (const x of all) {
    const level = alertLevel(x.spent, x.amount)
    if (level) alerts.push({ ...x, level, percent: Math.round((x.spent / x.amount) * 100) })
  }
  return alerts.sort((a, b) => (a.level === b.level ? b.percent - a.percent : a.level === "over" ? -1 : 1))
}

// ─── Seen this month ────────────────────────────────────────────────────────

export type SeenAlerts = { month: string; levels: Record<string, AlertLevel> }

const rank = (l: AlertLevel | undefined) => (l === "over" ? 2 : l === "near" ? 1 : 0)

/** Alerts not dismissed yet this month (a budget that went from near to over shows again). */
export function unseen(alerts: BudgetAlert[], seen: SeenAlerts | null, month: string): BudgetAlert[] {
  const levels = seen?.month === month ? seen.levels : {}
  return alerts.filter((a) => rank(a.level) > rank(levels[a.id]))
}

export function markSeen(alerts: BudgetAlert[], seen: SeenAlerts | null, month: string): SeenAlerts {
  const levels = seen?.month === month ? { ...seen.levels } : {}
  for (const a of alerts) if (rank(a.level) > rank(levels[a.id])) levels[a.id] = a.level
  return { month, levels }
}

// ─── Wording ────────────────────────────────────────────────────────────────

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`

export function alertText(a: BudgetAlert): string {
  const what = a.name ?? "Monthly budget"
  return a.level === "over"
    ? `${what}: ${inr(a.spent)} of ${inr(a.amount)}, ${inr(a.spent - a.amount)} over`
    : `${what}: ${inr(a.spent)} of ${inr(a.amount)} used (${a.percent}%)`
}
