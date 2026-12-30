// FIN-46: last week's summary (Monday to Sunday).

import { describe, expect, it } from "vitest"
import { lastWeekStart, weekSummary } from "@/lib/weekSummary"

describe("which week is last week", () => {
  it("on a Monday, is the seven days just ended", () => {
    expect(lastWeekStart(new Date(2026, 11, 28))).toEqual({ start: "2026-12-21", end: "2026-12-27", prevStart: "2026-12-14" })
  })
  it("mid-week, is still the previous Monday to Sunday", () => {
    expect(lastWeekStart(new Date(2026, 11, 30, 23, 0))).toEqual({ start: "2026-12-21", end: "2026-12-27", prevStart: "2026-12-14" })
  })
  it("on a Sunday, ends the Sunday before", () => {
    expect(lastWeekStart(new Date(2027, 0, 3))).toEqual({ start: "2026-12-21", end: "2026-12-27", prevStart: "2026-12-14" })
  })
  it("crosses month and year ends", () => {
    expect(lastWeekStart(new Date(2027, 0, 5))).toEqual({ start: "2026-12-28", end: "2027-01-03", prevStart: "2026-12-21" })
  })
})

describe("week summary", () => {
  const food = { name: "Food" }
  const rows = [
    // last week
    { type: "expense", status: "paid", amount: 50, date: "2026-12-21", description: "lunch", categories: food },
    { type: "expense", status: "paid", amount: 1200, date: "2026-12-23", description: "Blinkit groceries", categories: { name: "Groceries" } },
    { type: "expense", status: "paid", amount: 300, date: "2026-12-27", description: null, counterparty: "Royal Chicken", categories: [food] },
    { type: "expense", status: "paid", amount: 900, date: "2026-12-24", description: "dinner", categories: food },
    { type: "expense", status: "pending", amount: 5000, date: "2026-12-22", description: "not yet", categories: food },
    { type: "transfer", status: "paid", amount: 2000, date: "2026-12-22", description: "settle up" },
    { type: "income", status: "paid", amount: 70000, date: "2026-12-25", description: "salary" },
    // the week before
    { type: "expense", status: "paid", amount: 1000, date: "2026-12-14", description: "x", categories: food },
    { type: "expense", status: "paid", amount: 1000, date: "2026-12-20", description: "y", categories: food },
  ]
  const s = weekSummary(rows, "2026-12-21", "2026-12-27", "2026-12-14")

  it("adds up paid spending only", () => {
    expect(s.total).toBe(2450)
    expect(s.count).toBe(4)
  })
  it("compares with the week before", () => {
    expect(s.prevTotal).toBe(2000)
    expect(s.change).toBe(23)
  })
  it("finds the top category and the biggest payment", () => {
    expect(s.topCategory).toEqual({ name: "Food", amount: 1250 })
    expect(s.biggest).toEqual({ what: "Blinkit groceries", amount: 1200, date: "2026-12-23" })
  })
  it("names a payment by who was paid when it has no description", () => {
    const one = weekSummary([rows[2]], "2026-12-21", "2026-12-27", "2026-12-14")
    expect(one.biggest?.what).toBe("Royal Chicken")
  })
  it("has no change figure or highlights for an empty week", () => {
    const empty = weekSummary([], "2026-12-21", "2026-12-27", "2026-12-14")
    expect(empty).toMatchObject({ total: 0, count: 0, change: null, topCategory: null, biggest: null })
  })
})
