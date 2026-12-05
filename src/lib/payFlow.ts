"use client"

/**
 * Pay hand-off (FIN-24/28/32).
 *
 * NPCI refuses payments that another app starts towards personal UPI IDs and
 * unverified shops ("exceeded the bank limit"), so there are two ways to pay:
 *  - verified shop QR scanned in Fintra → handed to the UPI app unchanged
 *  - everything else → the UPI app opens on its home screen; you scan or pick
 *    the person there
 *
 * Either way Fintra first saves the payment as `pending` (doesn't count in
 * totals), then asks "Did it go through?" when you come back: yes marks it
 * paid, no deletes it. The pending marker lives in localStorage so the
 * question survives Android restarting the app while you were paying.
 */

import { isNativeApp } from "@/lib/native"
import type { PayDraft } from "@/lib/upiQr"
import { isUnevenSplit } from "@/lib/ledger"

export const UPI_APPS = [
  { id: "gpay", label: "Google Pay", pkg: "com.google.android.apps.nbu.paisa.user" },
  { id: "phonepe", label: "PhonePe", pkg: "com.phonepe.app" },
  { id: "paytm", label: "Paytm", pkg: "net.one97.paytm" },
  { id: "bhim", label: "BHIM", pkg: "in.org.npci.upiapp" },
] as const

// ─── Recently logged (no second "Log it?" for the same payment) ──────────────
// A payment confirmed in Fintra can still produce a bank SMS a minute later.

const RECENT_KEY = "fintra-recent-logged"

export function addRecentLogged(amount: number) {
  try {
    const now = Date.now()
    const list = (JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as { amount: number; at: number }[]).filter(
      (r) => now - r.at < 60 * 60_000
    )
    list.push({ amount, at: now })
    localStorage.setItem(RECENT_KEY, JSON.stringify(list))
  } catch {}
}

/** A captured payment that matches one just logged in Fintra (same amount, within ±30 minutes). */
export function wasJustLogged(amount: number, postedAt: number): boolean {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as { amount: number; at: number }[]
    return list.some((r) => Math.abs(r.amount - amount) < 0.005 && Math.abs(r.at - postedAt) < 30 * 60_000)
  } catch {
    return false
  }
}

/** Set when a shop QR hand-off failed, so the pay screen opens on "pay in the UPI app". */
export const PAY_FALLBACK_KEY = "fintra-pay-fallback"

export type UpiApp = (typeof UPI_APPS)[number]

/** The UPI app listed first on the Pay screen: set in Settings, or the last one used. */
export const PREFERRED_APP_KEY = "fintra-last-upi-app"

// ─── Pending payment marker ──────────────────────────────────────────────────

const PENDING_KEY = "fintra-pay-pending"

export interface PendingPayment {
  txId: string
  upiId: string
  amount: number // what you paid (whole bill)
  share: number // what counts for you
  payeeName: string
  categoryName: string | null
  categoryId?: string | null
  purpose?: string | null
  /** When you left for the UPI app. */
  handedOffAt: number
  /** How it was handed off: the shop's QR as scanned, or the UPI app's home screen. */
  method?: "shop" | "app"
  /** App-first with no name or purpose: take the payee's name from the bank SMS. */
  nameFromBank?: boolean
  appId?: string
  appLabel?: string
}

export function savePending(p: PendingPayment) {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(p))
  } catch {}
  window.dispatchEvent(new Event("fintra-pay-pending"))
}

export function loadPending(): PendingPayment | null {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null")
  } catch {
    return null
  }
}

export function clearPending() {
  try {
    localStorage.removeItem(PENDING_KEY)
  } catch {}
  window.dispatchEvent(new Event("fintra-pay-pending"))
}

// ─── API calls ───────────────────────────────────────────────────────────────

function today() {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

async function failText(res: Response) {
  try {
    const j = await res.json()
    return j.message ?? j.issues?.[0]?.message ?? `Error ${res.status}`
  } catch {
    return `Error ${res.status}`
  }
}

/** Saves the payment as pending (and remembers the payee). Returns the marker. */
export async function createPendingPayment(draft: PayDraft): Promise<PendingPayment> {
  const total = draft.amount ?? 0
  const share = draft.split ? draft.split.share : total
  const payeeName = draft.payeeName || draft.target.name || draft.target.upiId || "UPI payment"
  const body: Record<string, unknown> = {
    type: "expense",
    amount: share,
    categoryId: draft.categoryId,
    date: today(),
    description: draft.purpose || payeeName,
    status: "pending",
    source: "upi",
  }
  // App-first pay has no UPI ID yet (chosen in the UPI app).
  if (draft.target.upiId) {
    body.payee = {
      upiId: draft.target.upiId,
      name: payeeName,
      kind: draft.target.merchantCode && draft.target.merchantCode !== "0000" ? "merchant" : "personal",
    }
  }
  if (draft.split) {
    body.paidAmount = total
    body.splitTotal = total
    body.splitPeople = draft.split.people
    body.splitUneven = isUnevenSplit(total, draft.split.people, draft.split.share)
  }
  const res = await fetch("/api/transactions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(await failText(res))
  const tx = (await res.json()) as { id: string }
  return {
    txId: tx.id,
    upiId: draft.target.upiId,
    amount: total,
    share,
    payeeName,
    categoryName: draft.categoryName ?? null,
    categoryId: draft.categoryId ?? null,
    purpose: draft.purpose ?? null,
    handedOffAt: Date.now(),
    nameFromBank: Boolean(draft.appFirst && !draft.purpose && !draft.payeeName),
  }
}

export async function markPaid(txId: string) {
  const res = await fetch(`/api/transactions/${txId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "paid" }),
  })
  if (!res.ok) throw new Error(await failText(res))
}

/** Removes a payment (it didn't go through, or Undo). */
export async function deletePayment(txId: string) {
  const res = await fetch(`/api/transactions/${txId}`, { method: "DELETE" })
  if (!res.ok && res.status !== 404) throw new Error(await failText(res))
}

// ─── Opening the UPI app ─────────────────────────────────────────────────────

/** Hands a verified shop's QR to the UPI app exactly as scanned. */
export function openShopQr(raw: string) {
  const t = raw.trim()
  window.location.href = `upi://pay?${t.slice(t.indexOf("?") + 1)}`
}

/**
 * Opens a UPI app's home screen (no payment details: NPCI blocks those for
 * personal IDs). Returns false when it can't be opened from here.
 */
export async function openUpiApp(app: UpiApp): Promise<boolean> {
  if (isNativeApp()) {
    const cap = (window as unknown as { Capacitor?: { isPluginAvailable?: (n: string) => boolean } }).Capacitor
    if (!cap?.isPluginAvailable?.("AppLauncher")) return false
    try {
      const { AppLauncher } = await import("@capacitor/app-launcher")
      const { completed } = await AppLauncher.openUrl({ url: app.pkg })
      return completed
    } catch {
      return false
    }
  }
  if (/Android/i.test(navigator.userAgent)) {
    window.location.href = `intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${app.pkg};end`
    return true
  }
  return false
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Older WebViews: fall back to a hidden textarea.
    try {
      const ta = document.createElement("textarea")
      ta.value = text
      ta.style.position = "fixed"
      ta.style.opacity = "0"
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand("copy")
      ta.remove()
      return ok
    } catch {
      return false
    }
  }
}
