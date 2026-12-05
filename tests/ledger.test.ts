// Ledger maths (FIN-7): splits, transfers, shared money, budgets, totals and
// the pace line. These are the rules every screen and the chat agent rely on.

import { describe, expect, it } from "vitest";
import {
  computeBudgets,
  computePace,
  computeShared,
  isCounted,
  isUnevenSplit,
  splitShare,
  summarizeTotals,
} from "@/lib/ledger";
import { createTransactionSchema, patchTransactionSchema } from "@/lib/transactionApi";

const food = { id: "c-food", name: "Food", icon: "🍔" };
const travel = { id: "c-travel", name: "Travel", icon: "🚕" };
const salary = { id: "c-salary", name: "Salary", icon: "💼" };

describe("what counts in totals", () => {
  it("counts paid income and expenses", () => {
    expect(isCounted({ type: "expense", status: "paid" })).toBe(true);
    expect(isCounted({ type: "income", status: "paid" })).toBe(true);
  });
  it("treats a missing status as paid (the column default)", () => {
    expect(isCounted({ type: "expense" })).toBe(true);
  });
  it("never counts transfers, pending or failed payments", () => {
    expect(isCounted({ type: "transfer", status: "paid" })).toBe(false);
    expect(isCounted({ type: "expense", status: "pending" })).toBe(false);
    expect(isCounted({ type: "expense", status: "failed" })).toBe(false);
  });
});

describe("splits", () => {
  it("splits a bill equally to the paisa", () => {
    expect(splitShare(1200, 4)).toBe(300);
    expect(splitShare(100, 3)).toBe(33.33);
    expect(splitShare(1000, 3)).toBe(333.33);
    expect(splitShare(0.05, 2)).toBe(0.03); // rounds half up
  });
  it("gives 0 for a bad bill or head count", () => {
    expect(splitShare(0, 3)).toBe(0);
    expect(splitShare(-50, 2)).toBe(0);
    expect(splitShare(100, 0)).toBe(0);
    expect(splitShare(Number.NaN, 2)).toBe(0);
  });
  it("doesn't call an equal split uneven because of rounding", () => {
    expect(isUnevenSplit(100, 3, splitShare(100, 3))).toBe(false); // 99.99 vs 100
    expect(isUnevenSplit(1000, 3, splitShare(1000, 3))).toBe(false);
  });
  it("flags a share you typed that doesn't add up", () => {
    expect(isUnevenSplit(1000, 4, 400)).toBe(true);
    expect(isUnevenSplit(1000, 4, 250)).toBe(false);
  });
});

describe("transaction rules (API validation)", () => {
  const base = { type: "expense", categoryId: "11111111-1111-4111-8111-111111111111", date: "2026-12-05" };

  it("accepts a split where your share is under the bill", () => {
    const r = createTransactionSchema.safeParse({ ...base, amount: 300, paidAmount: 1200, splitTotal: 1200, splitPeople: 4 });
    expect(r.success).toBe(true);
  });
  it("rejects a share bigger than the bill", () => {
    const r = createTransactionSchema.safeParse({ ...base, amount: 1500, splitTotal: 1200, splitPeople: 4 });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["amount"]);
  });
  it("allows a zero share only on a split", () => {
    expect(createTransactionSchema.safeParse({ ...base, amount: 0 }).success).toBe(false);
    expect(createTransactionSchema.safeParse({ ...base, amount: 0, splitTotal: 500, splitPeople: 2 }).success).toBe(true);
  });
  it("rejects negative amounts and odd head counts", () => {
    expect(createTransactionSchema.safeParse({ ...base, amount: -1 }).success).toBe(false);
    expect(createTransactionSchema.safeParse({ ...base, amount: 100, paidAmount: -1 }).success).toBe(false);
    expect(createTransactionSchema.safeParse({ ...base, amount: 50, splitTotal: 100, splitPeople: 1 }).success).toBe(false);
    expect(createTransactionSchema.safeParse({ ...base, amount: 5, splitTotal: 100, splitPeople: 21 }).success).toBe(false);
  });
  it("only accepts known statuses", () => {
    expect(patchTransactionSchema.safeParse({ status: "paid" }).success).toBe(true);
    expect(patchTransactionSchema.safeParse({ status: "done" }).success).toBe(false);
  });
});

describe("totals and categories", () => {
  const rows = [
    { type: "income", amount: 50000, status: "paid", categories: salary },
    { type: "expense", amount: "300", status: "paid", categories: food }, // your share of a 1200 bill
    { type: "expense", amount: 700, status: "paid", categories: [travel] },
    { type: "expense", amount: 999, status: "pending", categories: food }, // waiting for "Did it go through?"
    { type: "expense", amount: 450, status: "failed", categories: food },
    { type: "transfer", amount: 900, status: "paid", categories: null }, // a friend paying you back
  ];
  const s = summarizeTotals(rows);

  it("adds paid income and spending, using your share", () => {
    expect(s.total).toEqual({ totalIncome: 50000, totalExpense: 1000, netBalance: 49000 });
  });
  it("leaves out transfers, pending and failed payments", () => {
    expect(s.expenseByCategory.find((c) => c.categoryId === "c-food")?.totalAmount).toBe(300);
  });
  it("breaks spending down by category, biggest first, with percentages", () => {
    expect(s.expenseByCategory.map((c) => [c.name, c.totalAmount, c.percentage])).toEqual([
      ["Travel", 700, 70],
      ["Food", 300, 30],
    ]);
    expect(s.incomeByCategory).toEqual([{ categoryId: "c-salary", name: "Salary", icon: "💼", totalAmount: 50000, percentage: 100 }]);
  });
  it("handles a month with nothing in it", () => {
    expect(summarizeTotals([])).toEqual({
      total: { totalIncome: 0, totalExpense: 0, netBalance: 0 },
      incomeByCategory: [],
      expenseByCategory: [],
    });
  });
});

describe("budgets", () => {
  const budgets = [
    { id: "b-all", category_id: null, amount: 20000 },
    { id: "b-food", category_id: "c-food", amount: 5000, categories: { name: "Food", icon: "🍔" } },
    { id: "b-travel", category_id: "c-travel", amount: "2000", categories: [{ name: "Travel", icon: "🚕" }] },
    { id: "b-fun", category_id: "c-fun", amount: 0, categories: null },
  ];
  const rows = [
    { type: "expense", amount: 300, category_id: "c-food", status: "paid" },
    { type: "expense", amount: 33.33, category_id: "c-food", status: "paid" },
    { type: "expense", amount: 1500, category_id: "c-travel", status: "paid" },
    { type: "expense", amount: 4000, category_id: "c-food", status: "pending" },
    { type: "expense", amount: 4000, category_id: "c-food", status: "failed" },
    { type: "income", amount: 9000, category_id: "c-food", status: "paid" },
    { type: "transfer", amount: 800, category_id: null, status: "paid" },
    { type: "expense", amount: 100, category_id: null, status: "paid" }, // no category: overall only
  ];
  const b = computeBudgets(budgets, rows);

  it("counts only paid expenses against budgets", () => {
    expect(b.totalExpense).toBe(1933.33);
    expect(b.items.find((i) => i.id === "b-food")?.spent).toBe(333.33);
  });
  it("puts every paid expense in the overall budget", () => {
    expect(b.overall).toEqual({ id: "b-all", amount: 20000, spent: 1933.33, percentage: 10 });
  });
  it("sorts category budgets by how much is used", () => {
    expect(b.items.map((i) => [i.id, i.percentage])).toEqual([
      ["b-travel", 75],
      ["b-food", 7],
      ["b-fun", 0], // a 0 budget never divides by zero
    ]);
  });
  it("names a budget whose category is gone", () => {
    expect(b.items.find((i) => i.id === "b-fun")?.categoryName).toBe("Unknown");
  });
  it("shows no overall budget when none is set", () => {
    expect(computeBudgets([], rows).overall).toBeNull();
  });
});

describe("on pace", () => {
  const p = computePace([
    { amount: 120, date: "2026-12-01", status: "paid", categories: food },
    { amount: 80.5, date: "2026-12-01T09:30:00", status: "paid", categories: travel },
    { amount: 15000, date: "2026-12-01", status: "paid", categories: { name: "Rent" } },
    { amount: 500, date: "2026-12-03", status: "pending", categories: food },
    { amount: 60, date: "2026-12-02", status: "paid", categories: null },
    { type: "income", amount: 1000, date: "2026-12-02", status: "paid", categories: null },
  ]);

  it("adds day-to-day spending per date, in date order", () => {
    expect(p.daily).toEqual([
      { date: "2026-12-01", amount: 200.5 },
      { date: "2026-12-02", amount: 60 },
    ]);
  });
  it("sets rent aside and skips pending payments and income", () => {
    expect(p.rent).toBe(15000);
    expect(p.daily.some((d) => d.date === "2026-12-03")).toBe(false);
  });
});

describe("shared with friends", () => {
  const s = computeShared([
    // You paid a 1200 dinner for 4: you fronted 900 for friends.
    { type: "expense", amount: 300, paid_amount: 1200, status: "paid" },
    // A friend paid the cab; your share is 250.
    { type: "expense", amount: 250, split_payer: "Asha", status: "paid" },
    // Friends paid you back 600; you paid Asha back 250.
    { type: "transfer", amount: 600, transfer_direction: "in", status: "paid" },
    { type: "transfer", amount: 250, transfer_direction: "out", status: "paid" },
    // Ordinary spending and a pending split don't change what anyone owes.
    { type: "expense", amount: 500, paid_amount: null, status: "paid" },
    { type: "expense", amount: 100, paid_amount: 400, status: "pending" },
  ]);

  it("works out what you fronted and got back", () => {
    expect(s.fronted).toBe(900);
    expect(s.gotBack).toBe(600);
    expect(s.owedToYou).toBe(300);
  });
  it("works out what friends covered and you paid back", () => {
    expect(s.friendsCovered).toBe(250);
    expect(s.paidBack).toBe(250);
    expect(s.youOwe).toBe(0);
  });
  it("goes negative when friends paid you back more than you fronted", () => {
    expect(computeShared([{ type: "transfer", amount: 50, transfer_direction: "in" }]).owedToYou).toBe(-50);
  });
  it("keeps paisa exact", () => {
    const r = computeShared([
      { type: "expense", amount: 33.33, paid_amount: 100 },
      { type: "expense", amount: 33.33, paid_amount: 100 },
      { type: "expense", amount: 33.34, paid_amount: 100 },
    ]);
    expect(r.fronted).toBe(200);
  });
});
