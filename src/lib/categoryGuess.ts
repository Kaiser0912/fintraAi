/**
 * Guess a category from what a payment was for ("chai with Aman" → Food).
 * Matches keywords against the user's own category names, so it works with
 * whatever categories exist. Returns null when nothing fits (the user picks).
 * No imports: scripts/category-guess-check.mjs runs this file directly.
 */

interface Cat {
  id: string
  name: string
}

// Category name (lower-case, any of these) → words that suggest it.
const RULES: { names: string[]; words: string[] }[] = [
  { names: ["food and drinks", "food & drinks", "food"], words: ["food", "chai", "tea", "coffee", "lunch", "dinner", "breakfast", "snack", "biryani", "pizza", "burger", "restaurant", "cafe", "swiggy", "zomato", "maggi", "momos", "juice", "dhaba", "canteen", "mess"] },
  { names: ["groceries"], words: ["grocer", "grocery", "kirana", "milk", "vegetable", "veggies", "sabzi", "fruit", "ration", "atta", "rice", "dal", "eggs", "bread", "blinkit", "zepto", "bigbasket", "dmart"] },
  { names: ["taxi", "transport"], words: ["auto", "cab", "taxi", "uber", "ola", "rapido", "petrol", "fuel", "diesel", "parking", "toll"] },
  { names: ["public transport", "transport"], words: ["metro", "bus", "train", "local", "railway", "irctc"] },
  { names: ["travel"], words: ["flight", "hotel", "trip", "travel", "makemytrip", "goibibo", "airbnb", "holiday"] },
  { names: ["rent", "rental"], words: ["rent", "landlord", "pg", "hostel", "deposit"] },
  { names: ["bills", "utilities"], words: ["electricity", "power bill", "water bill", "gas", "cylinder", "broadband", "wifi", "internet", "recharge", "mobile bill", "dth", "bill"] },
  { names: ["subscriptions"], words: ["netflix", "spotify", "prime", "hotstar", "youtube", "subscription", "icloud", "chatgpt"] },
  { names: ["shopping"], words: ["amazon", "flipkart", "myntra", "clothes", "shirt", "shoes", "shopping", "meesho", "ajio"] },
  { names: ["health"], words: ["medicine", "pharmacy", "doctor", "hospital", "clinic", "chemist", "apollo", "test", "lab"] },
  { names: ["personal care"], words: ["haircut", "salon", "barber", "parlour", "spa", "grooming"] },
  { names: ["entertainment"], words: ["movie", "cinema", "pvr", "inox", "concert", "game", "bowling", "party"] },
  { names: ["sports & fitness"], words: ["gym", "yoga", "football", "cricket", "badminton", "fitness", "turf"] },
  { names: ["fees"], words: ["fees", "fee", "tuition", "college", "course", "exam", "coaching"] },
  { names: ["gifts & charity"], words: ["gift", "donation", "charity", "birthday", "wedding"] },
  { names: ["lent"], words: ["lent", "loan to", "borrowed"] },
  { names: ["investment"], words: ["sip", "mutual fund", "stocks", "zerodha", "groww", "investment"] },
]

export function guessCategory(text: string, categories: Cat[]): string | null {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9& ]+/g, " ")} `
  if (!t.trim()) return null
  const byName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]))
  for (const rule of RULES) {
    if (!rule.words.some((w) => t.includes(` ${w}`))) continue
    for (const n of rule.names) {
      const id = byName.get(n)
      if (id) return id
    }
  }
  return null
}
