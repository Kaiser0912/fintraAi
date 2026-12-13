// FIN-44: budget alerts at 80% and 100%, shown once per level per month.

import { describe, expect, it } from "vitest"
import { alertLevel, alertText, budgetAlerts, markSeen, unseen } from "@/lib/budgetAlerts"

describe("alert level", () => {
  it("is near from 80% and over from 100%", () => {
    expect(alertLevel(3999, 5000)).toBeNull()
    expect(alertLevel(4000, 5000)).toBe("near")
    expect(alertLevel(4999, 5000)).toBe("near")
    expect(alertLevel(5000, 5000)).toBe("over")
    expect(alertLevel(6000, 5000)).toBe("over")
  })
  it("ignores a zero budget", () => {
    expect(alertLevel(100, 0)).toBeNull()
  })
})

describe("budget alerts", () => {
  const b = {
    overall: { id: "all", amount: 20000, spent: 16500 },
    items: [
      { id: "food", categoryName: "Food", amount: 5000, spent: 4100 },
      { id: "fun", categoryName: "Entertainment", amount: 2000, spent: 2300 },
      { id: "travel", categoryName: "Travel", amount: 3000, spent: 900 },
    ],
  }

  it("lists the budgets that need attention, over first", () => {
    expect(budgetAlerts(b).map((a) => [a.id, a.level, a.percent])).toEqual([
      ["fun", "over", 115],
      ["all", "near", 83],
      ["food", "near", 82],
    ])
  })
  it("has nothing to say without budgets", () => {
    expect(budgetAlerts(null)).toEqual([])
    expect(budgetAlerts({ overall: null, items: [] })).toEqual([])
  })
  it("words them plainly", () => {
    const [fun, all, food] = budgetAlerts(b)
    expect(alertText(food)).toBe("Food: ₹4,100 of ₹5,000 used (82%)")
    expect(alertText(fun)).toBe("Entertainment: ₹2,300 of ₹2,000, ₹300 over")
    expect(alertText(all)).toBe("Monthly budget: ₹16,500 of ₹20,000 used (83%)")
  })
})

describe("shown once per level per month", () => {
  const near = { id: "food", name: "Food", spent: 4100, amount: 5000, percent: 82, level: "near" as const }
  const over = { ...near, spent: 5200, percent: 104, level: "over" as const }

  it("hides an alert once dismissed", () => {
    const seen = markSeen([near], null, "2026-12")
    expect(unseen([near], seen, "2026-12")).toEqual([])
  })
  it("shows it again when the budget goes over", () => {
    const seen = markSeen([near], null, "2026-12")
    expect(unseen([over], seen, "2026-12")).toEqual([over])
  })
  it("doesn't show 'near' after 'over' was dismissed", () => {
    const seen = markSeen([over], null, "2026-12")
    expect(unseen([near], seen, "2026-12")).toEqual([])
  })
  it("starts clean each month", () => {
    const seen = markSeen([over], null, "2026-11")
    expect(unseen([near], seen, "2026-12")).toEqual([near])
  })
})
