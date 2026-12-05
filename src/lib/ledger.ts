/**
 * Ledger rules shared by API routes, the dashboard and the chat agent.
 *
 * Transaction types:
 *   income / expense — counted in totals, budgets, charts and history.
 *   transfer         — money moving between you and someone else (settle-ups,
 *                      lending). Never counted as income or spending.
 *
 * Status: only `paid` rows count. `pending` is a payment waiting for "Did it
 * go through?", `failed` one that didn't.
 *
 * Amounts: `amount` is your share and is what totals use. `paid_amount` is the
 * cash that left your account (null = same as amount). `split_payer` set means
 * someone else paid and you owe them your share.
 *
 * The pure functions below hold the maths; the server code only fetches rows.
 * They're covered by tests/ledger.test.ts (FIN-7).
 */
export type TransactionType = "income" | "expense" | "transfer";
export type CountedType = "income" | "expense";
export type TransferDirection = "in" | "out";

/** True when a row of this type affects income/spending totals and history. */
export function countsInTotals(type: string | null | undefined): type is CountedType {
  return type === "income" || type === "expense";
}

/** True when a row counts in totals: income or expense, and paid. A missing status means paid (the column default). */
export function isCounted(row: { type?: string | null; status?: string | null }): boolean {
  return countsInTotals(row.type) && (row.status == null || row.status === "paid");
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Your share of a bill split equally. */
export function splitShare(total: number, people: number): number {
  if (!(total > 0) || !(people >= 1)) return 0;
  return round2(total / people);
}

/**
 * A split where your share isn't the equal share. Compares shares, not
 * share × people against the bill: 33.33 × 3 = 99.99 is still an equal split
 * of ₹100 (and floating point puts that difference just over 0.01).
 */
export function isUnevenSplit(total: number, people: number, share: number): boolean {
  return Math.abs(share - splitShare(total, people)) >= 0.005;
}

// ─── Totals and categories ──────────────────────────────────────────────────

type Cat = { id: string; name: string; icon: string };

export interface TotalsRow {
  type: string;
  amount: number | string;
  status?: string | null;
  categories?: Cat | Cat[] | null;
}

export interface CategoryTotal {
  categoryId: string;
  name: string;
  icon: string;
  totalAmount: number;
  percentage: number;
}

const firstCat = (c: Cat | Cat[] | null | undefined) => (Array.isArray(c) ? c[0] ?? null : c ?? null);

/** Income, spending and per-category breakdown, counting paid income/expense rows only. */
export function summarizeTotals(rows: TotalsRow[]) {
  const counted = rows.filter(isCounted);
  const sum = (type: CountedType) => counted.filter((t) => t.type === type).reduce((s, t) => s + Number(t.amount), 0);
  const totalIncome = sum("income");
  const totalExpense = sum("expense");

  function byCategory(type: CountedType): CategoryTotal[] {
    const total = type === "income" ? totalIncome : totalExpense;
    const map = new Map<string, Cat & { total: number }>();
    for (const t of counted) {
      if (t.type !== type) continue;
      const cat = firstCat(t.categories);
      if (!cat) continue;
      const hit = map.get(cat.id);
      if (hit) hit.total += Number(t.amount);
      else map.set(cat.id, { ...cat, total: Number(t.amount) });
    }
    return [...map.values()]
      .sort((a, b) => b.total - a.total)
      .map((c) => ({
        categoryId: c.id,
        name: c.name,
        icon: c.icon,
        totalAmount: c.total,
        percentage: total > 0 ? Math.round((c.total / total) * 100) : 0,
      }));
  }

  return {
    total: { totalIncome, totalExpense, netBalance: totalIncome - totalExpense },
    incomeByCategory: byCategory("income"),
    expenseByCategory: byCategory("expense"),
  };
}

// ─── Budgets ────────────────────────────────────────────────────────────────

export interface BudgetRow {
  id: string;
  category_id: string | null;
  amount: number | string;
  categories?: { id?: string; name: string; icon?: string } | { id?: string; name: string; icon?: string }[] | null;
}

export interface BudgetLine {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  amount: number;
  spent: number;
  percentage: number;
}

export const budgetPercent = (spent: number, amount: number) => (amount > 0 ? Math.round((spent / amount) * 100) : 0);

/**
 * Spent against each budget. A budget without a category is the overall one.
 * Only paid expenses count (your share); income, transfers, pending and failed don't.
 */
export function computeBudgets(
  budgets: BudgetRow[],
  rows: { type?: string | null; amount: number | string; category_id: string | null; status?: string | null }[]
) {
  const spentByCategory = new Map<string, number>();
  let totalExpense = 0;
  for (const t of rows) {
    if (t.type !== "expense" || !isCounted(t)) continue;
    const amt = Number(t.amount);
    totalExpense += amt;
    if (t.category_id) spentByCategory.set(t.category_id, (spentByCategory.get(t.category_id) ?? 0) + amt);
  }

  let overall: { id: string; amount: number; spent: number; percentage: number } | null = null;
  const items: BudgetLine[] = [];
  for (const b of budgets) {
    const amount = Number(b.amount);
    if (!b.category_id) {
      overall = { id: b.id, amount, spent: round2(totalExpense), percentage: budgetPercent(totalExpense, amount) };
      continue;
    }
    const cat = Array.isArray(b.categories) ? b.categories[0] : b.categories;
    const spent = spentByCategory.get(b.category_id) ?? 0;
    items.push({
      id: b.id,
      categoryId: b.category_id,
      categoryName: cat?.name ?? "Unknown",
      categoryIcon: cat?.icon ?? "",
      amount,
      spent: round2(spent),
      percentage: budgetPercent(spent, amount),
    });
  }
  items.sort((a, b) => b.percentage - a.percentage);
  return { overall, items, totalExpense: round2(totalExpense) };
}

// ─── On pace? ───────────────────────────────────────────────────────────────

const RENT_NAMES = new Set(["rent", "rental"]);

/** Day-to-day spending per date for the pace line: paid expenses, rent set aside. */
export function computePace(
  rows: { type?: string | null; amount: number | string; date: string; status?: string | null; categories?: { name: string } | { name: string }[] | null }[]
) {
  const byDate = new Map<string, number>();
  let rent = 0;
  for (const row of rows) {
    if (!isCounted({ type: row.type ?? "expense", status: row.status }) || (row.type ?? "expense") !== "expense") continue;
    const cat = Array.isArray(row.categories) ? row.categories[0] : row.categories;
    const amount = Number(row.amount) || 0;
    if (cat && RENT_NAMES.has(String(cat.name).toLowerCase())) {
      rent += amount;
      continue;
    }
    const d = String(row.date).slice(0, 10);
    byDate.set(d, (byDate.get(d) ?? 0) + amount);
  }
  return {
    daily: [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, amount]) => ({ date, amount: round2(amount) })),
    rent: round2(rent),
  };
}

// ─── Shared with friends ────────────────────────────────────────────────────

export interface SharedRow {
  type: string;
  amount: number | string;
  paid_amount?: number | string | null;
  split_payer?: string | null;
  transfer_direction?: string | null;
  status?: string | null;
}

/**
 * Money shared with friends. None of it is income or spending.
 *   fronted        what you paid for friends: paid_amount − amount on bills you paid
 *   gotBack        transfers in (friends paying you back)
 *   friendsCovered your share of bills someone else paid
 *   paidBack       transfers out (you paying friends back)
 */
export function computeShared(rows: SharedRow[]) {
  let fronted = 0, gotBack = 0, friendsCovered = 0, paidBack = 0;
  for (const r of rows) {
    if (r.status != null && r.status !== "paid") continue;
    const amount = Number(r.amount);
    if (r.type === "transfer") {
      if (r.transfer_direction === "in") gotBack += amount;
      else if (r.transfer_direction === "out") paidBack += amount;
    } else if (r.type === "expense") {
      if (r.split_payer) friendsCovered += amount;
      else if (r.paid_amount != null && Number(r.paid_amount) > amount) fronted += Number(r.paid_amount) - amount;
    }
  }
  return {
    fronted: round2(fronted),
    gotBack: round2(gotBack),
    friendsCovered: round2(friendsCovered),
    paidBack: round2(paidBack),
    /** What friends still owe you (can be negative). */
    owedToYou: round2(fronted - gotBack),
    /** What you still owe friends. */
    youOwe: round2(friendsCovered - paidBack),
  };
}
