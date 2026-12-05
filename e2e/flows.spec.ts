import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// FIN-12: pay, split, someone-else-paid and settle-up, end to end: through the
// real screens, into the real database, and back out through the totals.
// Runs as the local seed user; starts by clearing their entries.

type Tx = {
  id: string;
  type: "income" | "expense" | "transfer";
  amount: number;
  description: string | null;
  category: { name: string } | null;
  paidAmount: number | null;
  splitTotal: number | null;
  splitPeople: number | null;
  splitPayer: string | null;
  status: string;
  source: string;
  transferDirection: "in" | "out" | null;
  counterparty: string | null;
};

const pad = (n: number) => String(n).padStart(2, "0");
const now = new Date();
const month = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
const monthStart = `${month}-01`;
const monthEnd = `${month}-${pad(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate())}`;

async function entries(request: APIRequestContext): Promise<Tx[]> {
  const res = await request.get("/api/transactions?limit=100");
  expect(res.ok()).toBeTruthy();
  return (await res.json()).data as Tx[];
}

async function clearEntries(request: APIRequestContext) {
  for (const t of await entries(request)) {
    const res = await request.delete(`/api/transactions/${t.id}`);
    expect(res.ok() || res.status() === 404).toBeTruthy();
  }
}

/** Starts an app-first payment and returns on the "Pay with" screen. */
async function startPayment(page: Page, opts: { amount: string; purpose: string; category: string; split?: boolean }) {
  await page.goto(opts.split ? "/pay/start?split=1" : "/pay/start");
  await page.waitForURL(/\/pay\/payee/);
  await page.locator("#pay-amount").fill(opts.amount);
  await page.locator("#pay-purpose").fill(opts.purpose);
  await page.getByRole("button", { name: /^Category/ }).click();
  // Category chips are "<icon> Name"; the icon is aria-hidden.
  await page.getByRole("button", { name: new RegExp(`^(\\S+ )?${opts.category}$`, "u") }).click();
  await page.getByRole("button", { name: /^Pay ₹/ }).click();
  await page.waitForURL(/\/pay\/go/);
}

/** Picks Google Pay (can't open on desktop, so Fintra says to open it yourself), then comes back. */
async function handOffAndReturn(page: Page) {
  await page.getByRole("button", { name: /Google Pay/ }).click();
  await expect(page.getByText(/Open Google Pay yourself/)).toBeVisible();
  // Coming back later: Fintra asks once the hand-off is a few seconds old.
  await page.waitForTimeout(3500);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Did the payment go through?" })).toBeVisible();
}

test.describe.serial("money flows", () => {
  test("start from a clean slate", async ({ request }) => {
    await clearEntries(request);
    expect(await entries(request)).toEqual([]);
  });

  test("pay and split a bill: your share counts, the rest is fronted", async ({ page, request }) => {
    await startPayment(page, { amount: "1200", purpose: "Team dinner", category: "Food", split: true });
    await expect(page.getByText("Your share ₹400")).toBeVisible();

    // Saved as pending before leaving for the UPI app: doesn't count yet.
    await page.getByRole("button", { name: /Google Pay/ }).click();
    await expect(page.getByText(/Open Google Pay yourself/)).toBeVisible();
    let tx = (await entries(request)).find((t) => t.description === "Team dinner");
    expect(tx?.status).toBe("pending");

    await page.waitForTimeout(3500);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Did the payment go through?" })).toBeVisible();
    await page.getByRole("button", { name: "Yes, paid. Log it" }).click();
    await page.waitForURL(/\/pay\/done/);

    tx = (await entries(request)).find((t) => t.description === "Team dinner");
    expect(tx).toMatchObject({
      type: "expense",
      amount: 400,
      paidAmount: 1200,
      splitTotal: 1200,
      splitPeople: 3,
      status: "paid",
      source: "upi",
      category: { name: "Food" },
    });
  });

  test("a payment that didn't go through leaves nothing behind", async ({ page, request }) => {
    await startPayment(page, { amount: "250", purpose: "Failed test payment", category: "Shopping" });
    await handOffAndReturn(page);
    await page.getByRole("button", { name: "No, it didn't go through" }).click();
    await expect(page.getByText(/Nothing was logged/)).toBeVisible();
    expect((await entries(request)).some((t) => t.description === "Failed test payment")).toBe(false);
  });

  test("someone else paid: only your share is logged, and you owe them", async ({ page, request }) => {
    await page.goto("/shared");
    await page.getByRole("button", { name: "Someone else paid" }).click();
    await page.locator("#ot-what").fill("Movie night");
    await page.locator("#ot-total").fill("900");
    await page.locator("#ot-who").fill("Priya");
    await page.getByRole("button", { name: "More people" }).click(); // 3 people
    await page.getByRole("button", { name: /^(\S+ )?Entertainment$/u }).click();
    await page.getByRole("button", { name: "Log my ₹300 share" }).click();

    await expect
      .poll(async () => (await entries(request)).find((t) => t.splitPayer === "Priya"))
      .toMatchObject({ type: "expense", amount: 300, splitTotal: 900, splitPeople: 3, status: "paid" });
  });

  test("settle up: money back is a transfer, not income", async ({ page, request }) => {
    await page.goto("/shared");
    await page.getByRole("button", { name: "Settle up" }).click();
    await page.getByRole("button", { name: "I got money back" }).click();
    await page.locator("#st-who").fill("Aman");
    await page.locator("#st-amt").fill("500");
    await page.getByRole("button", { name: "Record ₹500 received" }).click();

    await expect
      .poll(async () => (await entries(request)).find((t) => t.type === "transfer"))
      .toMatchObject({ type: "transfer", amount: 500, transferDirection: "in", counterparty: "Aman" });
  });

  test("totals: shares count, transfers and failed payments don't", async ({ request }) => {
    const summary = await (await request.get(`/api/summary?startDate=${monthStart}&endDate=${monthEnd}`)).json();
    expect(summary.total).toEqual({ totalIncome: 0, totalExpense: 700, netBalance: -700 });
    expect(summary.expenseByCategory.map((c: { name: string; totalAmount: number }) => [c.name, c.totalAmount])).toEqual([
      ["Food", 400],
      ["Entertainment", 300],
    ]);

    const shared = await (await request.get(`/api/shared?month=${month}`)).json();
    expect(shared).toMatchObject({
      fronted: 800, // 1200 dinner − your 400
      gotBack: 500, // Aman
      owedToYou: 300,
      friendsCovered: 300, // your share of Priya's movie night
      paidBack: 0,
      youOwe: 300,
    });
  });
});
