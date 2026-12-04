// Checks category guessing. Run: node scripts/category-guess-check.mjs
import { guessCategory } from "../src/lib/categoryGuess.ts"

// The app's category names (from supabase/seed.sql).
const names = ["Bills", "Cash", "Entertainment", "Fees", "Food", "Food and drinks", "Gifts & Charity", "Groceries", "Health", "Hobbies", "Investment", "Lent", "Others", "Personal Care", "Public Transport", "Rent", "Rental", "Shopping", "Sports & Fitness", "Subscriptions", "Taxi", "Transport", "Travel", "Utilities"]
const cats = names.map((name) => ({ id: name, name }))

const cases = [
  ["chai with Aman", "Food and drinks"],
  ["Swiggy dinner", "Food and drinks"],
  ["milk and eggs", "Groceries"],
  ["auto to office", "Taxi"],
  ["metro card recharge", "Public Transport"],
  ["November rent", "Rent"],
  ["electricity bill", "Bills"],
  ["Netflix", "Subscriptions"],
  ["new shoes from Myntra", "Shopping"],
  ["medicine", "Health"],
  ["haircut", "Personal Care"],
  ["movie night", "Entertainment"],
  ["gym membership", "Sports & Fitness"],
  ["birthday gift for Riya", "Gifts & Charity"],
  ["random thing", null],
  ["", null],
]

let fail = 0
for (const [text, want] of cases) {
  const got = guessCategory(text, cats)
  const ok = got === want
  if (!ok) fail++
  console.log(`${ok ? "PASS" : "FAIL"}  ${JSON.stringify(text).padEnd(26)} → ${got}`)
}
console.log(fail ? `\n${fail} failed` : "\nall passed")
process.exit(fail ? 1 : 0)
