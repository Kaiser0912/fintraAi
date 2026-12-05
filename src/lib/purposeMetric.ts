/**
 * FIN-38: share of this month's payments logged with a purpose.
 *
 * A payment is a paid expense that you paid (someone-else-paid entries are
 * left out). It has a purpose when its description says what it was for:
 * not empty, not still waiting for a label (needs_purpose), and not just the
 * payee's name — Pay saves the payee's name as the description when you skip
 * the purpose, and a bank SMS entry starts with no description.
 */

export interface PurposeRow {
  type: string
  status?: string | null
  description?: string | null
  needs_purpose?: boolean | null
  split_payer?: string | null
  counterparty?: string | null
  payees?: { name?: string | null; upi_id?: string | null } | { name?: string | null; upi_id?: string | null }[] | null
}

export interface PurposeShare {
  payments: number
  withPurpose: number
  /** Whole percent, or null when there are no payments yet. */
  percent: number | null
}

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase()
const FALLBACK_NAMES = new Set(["upi payment"])

export function hasPurpose(row: PurposeRow): boolean {
  if (row.needs_purpose) return false
  const d = norm(row.description)
  if (!d || FALLBACK_NAMES.has(d)) return false
  const payee = Array.isArray(row.payees) ? row.payees[0] : row.payees
  const names = [row.counterparty, payee?.name, payee?.upi_id].map(norm).filter(Boolean)
  return !names.includes(d)
}

export function isPayment(row: PurposeRow): boolean {
  return row.type === "expense" && (row.status == null || row.status === "paid") && !row.split_payer
}

export function purposeShare(rows: PurposeRow[]): PurposeShare {
  const payments = rows.filter(isPayment)
  const withPurpose = payments.filter(hasPurpose).length
  return {
    payments: payments.length,
    withPurpose,
    percent: payments.length ? Math.round((withPurpose / payments.length) * 100) : null,
  }
}
