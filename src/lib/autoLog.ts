"use client"

/**
 * Auto-log UPI payments (client side). Talks to the Android plugin
 * PaymentNotifications, parses what it captured, and matches captured
 * payments to a payment started in Fintra (which then counts as confirmed).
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

interface PaymentNotificationsPlugin {
  isEnabled(): Promise<{ enabled: boolean }>
  openSettings(): Promise<void>
  getPending(): Promise<{ items: RawUpiNotification[] }>
  remove(o: { ids: string[] }): Promise<void>
  addListener(event: "captured", fn: (item: RawUpiNotification) => void): Promise<PluginListenerHandle>
  getDiagnostics(): Promise<AutoLogDiagnostics>
  rebind(): Promise<void>
  rescan(): Promise<{ connected: boolean; kept: number }>
  smsStatus(): Promise<{ granted: boolean; lastScan: number }>
  requestSms(): Promise<{ granted: boolean }>
  scanSms(): Promise<{ granted: boolean; kept: number }>
}

const PaymentNotifications = registerPlugin<PaymentNotificationsPlugin>("PaymentNotifications")

export type AutoLogSupport = "web" | "update-app" | "ready"

/** "web": not in the Android app; "update-app": the installed APK predates this. */
export function autoLogSupport(): AutoLogSupport {
  if (!isNativeApp()) return "web"
  const cap = (window as unknown as { Capacitor?: { isPluginAvailable?: (n: string) => boolean } }).Capacitor
  return cap?.isPluginAvailable?.("PaymentNotifications") ? "ready" : "update-app"
}

export async function autoLogEnabled(): Promise<boolean> {
  if (autoLogSupport() !== "ready") return false
  try {
    return (await PaymentNotifications.isEnabled()).enabled
  } catch {
    return false
  }
}

export async function openAutoLogSettings() {
  if (autoLogSupport() === "ready") await PaymentNotifications.openSettings()
}

/** Listener state and the last notifications seen: app, time, what happened. No content. */
export interface AutoLogDiagnostics {
  enabled: boolean
  connected: boolean
  connectedAt: number
  disconnectedAt: number
  defaultSms: string
  queued: number
  seen: { pkg: string; at: number; result: string }[]
  smsGranted?: boolean
  smsLastScan?: number
}

// ─── Bank SMS (READ_SMS) ─────────────────────────────────────────────────────

/** null when the installed app predates SMS reading. */
export async function smsReadingStatus(): Promise<{ granted: boolean; lastScan: number } | null> {
  if (autoLogSupport() !== "ready") return null
  try {
    return await PaymentNotifications.smsStatus()
  } catch {
    return null
  }
}

export async function requestSmsReading(): Promise<boolean> {
  if (autoLogSupport() !== "ready") return false
  try {
    return (await PaymentNotifications.requestSms()).granted
  } catch {
    return false
  }
}

/** Reads new bank SMS from the inbox into the queue. */
export async function scanBankSms(): Promise<{ granted: boolean; kept: number } | null> {
  if (autoLogSupport() !== "ready") return null
  try {
    return await PaymentNotifications.scanSms()
  } catch {
    return null
  }
}

/** null when the installed app predates diagnostics. */
export async function autoLogDiagnostics(): Promise<AutoLogDiagnostics | null> {
  if (autoLogSupport() !== "ready") return null
  try {
    return await PaymentNotifications.getDiagnostics()
  } catch {
    return null
  }
}

export async function reconnectListener() {
  if (autoLogSupport() !== "ready") return
  try {
    await PaymentNotifications.rebind()
  } catch {}
}

/** Re-checks notifications in the shade (catches ones missed while disconnected). */
export async function rescanShade(): Promise<{ connected: boolean; kept: number } | null> {
  if (autoLogSupport() !== "ready") return null
  try {
    return await PaymentNotifications.rescan()
  } catch {
    return null
  }
}

/** Everything captured, raw (Labs page). */
export async function capturedRaw(): Promise<RawUpiNotification[]> {
  if (autoLogSupport() !== "ready") return []
  try {
    return (await PaymentNotifications.getPending()).items ?? []
  } catch {
    return []
  }
}

/** A captured payment; `ids` are all queue items it stands for (app notification + bank SMS). */
export type CapturedPayment = UpiPaymentNotice & { ids: string[] }

/** Captured payments you made, oldest first, one per payment. */
export async function capturedPayments(): Promise<CapturedPayment[]> {
  const raw = await capturedRaw()
  const parsed = raw.map(parseUpiNotification).filter((n): n is UpiPaymentNotice => n !== null)
  return collapseDuplicates(parsed).map((g) => ({ ...g.notice, ids: g.ids }))
}

/** Drops handled items (logged, skipped or matched) from the phone's queue. */
export async function forgetCaptured(ids: string[]) {
  if (!ids.length || autoLogSupport() !== "ready") return
  try {
    await PaymentNotifications.remove({ ids })
  } catch {}
}

export async function onCaptured(fn: () => void): Promise<() => void> {
  if (autoLogSupport() !== "ready") return () => {}
  const handle = await PaymentNotifications.addListener("captured", () => fn())
  return () => {
    handle.remove()
  }
}

/** A captured payment that is the one Fintra handed off: same amount, after hand-off. */
export function matchesPending(n: UpiPaymentNotice, p: PendingPayment): boolean {
  return Math.abs(n.amount - p.amount) < 0.005 && n.postedAt >= p.handedOffAt - 60_000
}

/** Notice for the payment Fintra handed off, if the UPI app already confirmed it. */
export async function confirmationFor(p: PendingPayment): Promise<CapturedPayment | null> {
  const list = await capturedPayments()
  return list.find((n) => matchesPending(n, p)) ?? null
}
