// FIN-38: share of this month's payments logged with a purpose.

import { describe, expect, it } from "vitest"
import { hasPurpose, purposeShare } from "@/lib/purposeMetric"

describe("has a purpose", () => {
  it("counts a description that says what it was for", () => {
    expect(hasPurpose({ type: "expense", description: "Lunch with team" })).toBe(true)
  })
  it("doesn't count an empty description", () => {
    expect(hasPurpose({ type: "expense", description: "" })).toBe(false)
    expect(hasPurpose({ type: "expense", description: "   " })).toBe(false)
    expect(hasPurpose({ type: "expense", description: null })).toBe(false)
  })
  it("doesn't count the payee's name saved in place of a purpose", () => {
    expect(hasPurpose({ type: "expense", description: "Ravi Kumar", payees: { name: "Ravi Kumar" } })).toBe(false)
    expect(hasPurpose({ type: "expense", description: "ravi@okhdfc", payees: [{ name: "Ravi", upi_id: "ravi@okhdfc" }] })).toBe(false)
    expect(hasPurpose({ type: "expense", description: " SWIGGY ", counterparty: "Swiggy" })).toBe(false)
    expect(hasPurpose({ type: "expense", description: "UPI payment" })).toBe(false)
  })
  it("doesn't count an entry still waiting for a label", () => {
    expect(hasPurpose({ type: "expense", description: "Groceries", needs_purpose: true })).toBe(false)
  })
})

describe("share of payments with a purpose", () => {
  const rows = [
    { type: "expense", status: "paid", description: "Groceries" },
    { type: "expense", status: "paid", description: "Auto to office", payees: { name: "Ramesh" } },
    { type: "expense", status: "paid", description: "Ramesh", payees: { name: "Ramesh" } },
    { type: "expense", status: "paid", description: null, counterparty: "Zomato", needs_purpose: true },
    // Not payments:
    { type: "expense", status: "pending", description: "Rent" },
    { type: "expense", status: "failed", description: "Rent" },
    { type: "expense", status: "paid", description: "Cab", split_payer: "Asha" },
    { type: "income", status: "paid", description: "Salary" },
    { type: "transfer", status: "paid", description: "Paid Asha back" },
  ]

  it("counts this month's paid payments and the ones with a purpose", () => {
    expect(purposeShare(rows)).toEqual({ payments: 4, withPurpose: 2, percent: 50 })
  })
  it("rounds to a whole percent", () => {
    expect(purposeShare(rows.slice(0, 3)).percent).toBe(67)
  })
  it("has no percent before the first payment", () => {
    expect(purposeShare([])).toEqual({ payments: 0, withPurpose: 0, percent: null })
  })
})
