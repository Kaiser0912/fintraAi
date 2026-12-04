"use client"

/**
 * Auto-log from bank SMS (client side). Optional: off until switched on in
 * Settings. Talks to the Android plugin BankSms, parses the bank debit SMS it
 * kept, matches them to payments started in Fintra (which then count as
 * confirmed) and checks for payments already logged, so nothing is logged twice.
 */

import { registerPlugin, type PluginListenerHandle } from "@capacitor/core"
import { isNativeApp } from "@/lib/native"
import {
  collapseDuplicates,
  parseUpiNotification,
  type RawUpiNotification,
  type UpiPaymentNotice,
} from "@/lib/upiNotifications"
import type { PendingPayment } from "@/lib/payFlow"

interface SmsState {
  granted: boolean
  on: boolean
  lastScan: number
}

interface BankSmsPlugin {
  status(): Promise<SmsState>
  setOn(o: { on: boolean }): Promise<SmsState>
  scan(): Promise<SmsState & { kept: number }>
  getPending(): Promise<{ items: RawUpiNotification[] }>
  remove(o: { ids: string[] }): Promise<void>
  getDiagnostics(): Promise<AutoLogDiagnostics>
  addListener(event: "captured", fn: (item: RawUpiNotification) => void): Promise<PluginListenerHandle>
}

const BankSms = registerPlugin<BankSmsPlugin>("BankSms")

export type AutoLogSupport = "web" | "update-app" | "ready"

/** "web": not in the Android app; "update-app": the installed APK predates SMS auto-log. */
export function autoLogSupport(): AutoLogSupport {
  if (!isNativeApp()) return "web"
  const cap = (window as unknown as { Capacitor?: { isPluginAvailable?: (n: string) => boolean } }).Capacitor
  return cap?.isPluginAvailable?.("BankSms") ? "ready" : "update-app"
}

const ready = () => autoLogSupport() === "ready"

export async function smsStatus(): Promise<SmsState | null> {
  if (!ready()) return null
  try {
    return await BankSms.status()
  } catch {
    return null
  }
}

/** Switches SMS reading on (asks for SMS permission first) or off. Returns the new state. */
export async function setSmsReading(on: boolean): Promise<SmsState | null> {
  if (!ready()) return null
  try {
    return await BankSms.setOn({ on })
  } catch {
    return null
  }
}

/** Reads new bank SMS from the inbox into the queue (does nothing while off). */
export async function scanBankSms(): Promise<(SmsState & { kept: number }) | null> {
  if (!ready()) return null
  try {
    return await BankSms.scan()
  } catch {
    return null
  }
}

/** SMS reading state and what it saw: sender, time, result. Never message text. */
export interface AutoLogDiagnostics extends SmsState {
  queued: number
  seen: { pkg: string; at: number; result: string }[]
}

export async function autoLogDiagnostics(): Promise<AutoLogDiagnostics | null> {
  if (!ready()) return null
  try {
    return await BankSms.getDiagnostics()
  } catch {
    return null
  }
}

/** Everything kept, raw (diagnostics page). */
export async function capturedRaw(): Promise<RawUpiNotification[]> {
  if (!ready()) return []
  try {
    return (await BankSms.getPending()).items ?? []
  } catch {
    return []
  }
}

/** A captured payment; `ids` are all queue items it stands for. */
export type CapturedPayment = UpiPaymentNotice & { ids: string[] }

/** Captured payments you made, oldest first, one per payment. */
export async function capturedPayments(): Promise<CapturedPayment[]> {
  const parsed = (await capturedRaw()).map(parseUpiNotification).filter((n): n is UpiPaymentNotice => n !== null)
  return collapseDuplicates(parsed).map((g) => ({ ...g.notice, ids: g.ids }))
}

/** Drops handled items (logged, skipped or matched); the phone remembers them so they don't come back. */
export async function forgetCaptured(ids: string[]) {
  if (!ids.length || !ready()) return
  try {
    await BankSms.remove({ ids })
  } catch {}
}

export async function onCaptured(fn: () => void): Promise<() => void> {
  if (!ready()) return () => {}
  const handle = await BankSms.addListener("captured", () => fn())
  return () => {
    handle.remove()
  }
}

/** A captured payment that is the one Fintra handed off: same amount, after hand-off. */
export function matchesPending(n: UpiPaymentNotice, p: PendingPayment): boolean {
  return Math.abs(n.amount - p.amount) < 0.005 && n.postedAt >= p.handedOffAt - 60_000
}

/** The bank SMS for the payment Fintra handed off, if it has arrived. */
export async function confirmationFor(p: PendingPayment): Promise<CapturedPayment | null> {
  const list = await capturedPayments()
  return list.find((n) => matchesPending(n, p)) ?? null
}

// ─── Already logged? (no double entries) ─────────────────────────────────────

export interface LoggedMatch {
  id: string
  date: string
  amount: number
  description: string | null
  category: string | null
}

function ymd(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/**
 * A paid expense already in Fintra for the same amount (what left your account:
 * the whole bill on a split) dated the SMS's day or the day before. Covers
 * payments added by hand, from chat, or with "Yes, it's paid" before the SMS came.
 */
export async function findAlreadyLogged(n: UpiPaymentNotice, skipIds: string[] = []): Promise<LoggedMatch | null> {
  const day = new Date(n.postedAt || Date.now())
  const before = new Date(day.getTime() - 24 * 60 * 60_000)
  try {
    const res = await fetch(
      `/api/transactions?type=expense&startDate=${ymd(before)}&endDate=${ymd(day)}&limit=100`,
      { cache: "no-store" }
    )
    if (!res.ok) return null
    const { data } = (await res.json()) as {
      data: {
        id: string
        date: string
        amount: number
        paidAmount: number | null
        status: string
        description: string | null
        category: { name: string } | null
      }[]
    }
    const hit = data.find(
      (t) =>
        t.status !== "failed" &&
        !skipIds.includes(t.id) &&
        Math.abs((t.paidAmount ?? t.amount) - n.amount) < 0.005
    )
    return hit
      ? { id: hit.id, date: hit.date, amount: hit.paidAmount ?? hit.amount, description: hit.description, category: hit.category?.name ?? null }
      : null
  } catch {
    return null
  }
}
