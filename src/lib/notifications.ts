"use client"

/**
 * Phone notifications (FIN-45/46/47), scheduled on the device with Capacitor
 * Local Notifications: no server push, no accounts. Everything is off until
 * switched on in Settings → Notifications. In a browser, or an APK from before
 * this feature, every call here does nothing.
 */

import { isNativeApp } from "@/lib/native"
import { DEFAULT_PREFS, labelReminder, parsePrefs, type NotifyPrefs } from "@/lib/notifyPlan"

const PREFS_KEY = "fintra-notify"
const LABEL_ID = 4501
const WEEKLY_ID = 4601

export type NotifySupport = "web" | "update-app" | "ready"

export function notifySupport(): NotifySupport {
  if (!isNativeApp()) return "web"
  const cap = (window as unknown as { Capacitor?: { isPluginAvailable?: (n: string) => boolean } }).Capacitor
  return cap?.isPluginAvailable?.("LocalNotifications") ? "ready" : "update-app"
}

const plugin = async () => (await import("@capacitor/local-notifications")).LocalNotifications

export function loadPrefs(): NotifyPrefs {
  try {
    return parsePrefs(localStorage.getItem(PREFS_KEY))
  } catch {
    return DEFAULT_PREFS
  }
}

export function savePrefs(p: NotifyPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p))
  } catch {}
}

/** Whether Android lets Fintra post notifications. Asks when `ask` is set and it hasn't been refused for good. */
export async function notifyPermission(ask: boolean): Promise<boolean> {
  if (notifySupport() !== "ready") return false
  try {
    const ln = await plugin()
    let { display } = await ln.checkPermissions()
    if (display !== "granted" && ask) display = (await ln.requestPermissions()).display
    return display === "granted"
  } catch {
    return false
  }
}

async function cancel(id: number) {
  try {
    await (await plugin()).cancel({ notifications: [{ id }] })
  } catch {}
}

/**
 * FIN-45: the label reminder. Re-planned whenever the number of payments
 * waiting for a purpose changes or the app opens, so it never nags about
 * payments already labelled.
 */
export async function syncLabelReminder(waiting: number) {
  if (notifySupport() !== "ready") return
  const plan = labelReminder(loadPrefs(), waiting, new Date())
  await cancel(LABEL_ID)
  if (!plan || !(await notifyPermission(false))) return
  try {
    await (await plugin()).schedule({
      notifications: [
        {
          id: LABEL_ID,
          title: "Label your payments",
          body: plan.body,
          schedule: { at: plan.at, allowWhileIdle: true },
          // Inexact on purpose: an exact alarm needs a permission sideloaded apps
          // lack, and the plugin would open Android settings to ask for it.
          isExactNotification: false,
          extra: { url: "/dashboard" },
        },
      ],
    })
  } catch {}
}

/** FIN-46: Monday 9 am, every week, while switched on. */
export async function syncWeeklySummary() {
  if (notifySupport() !== "ready") return
  await cancel(WEEKLY_ID)
  if (!loadPrefs().weekly.on || !(await notifyPermission(false))) return
  try {
    await (await plugin()).schedule({
      notifications: [
        {
          id: WEEKLY_ID,
          title: "Your week in Fintra",
          body: "See what you spent last week and where it went.",
          // Capacitor weekdays: 1 = Sunday, 2 = Monday
          schedule: { on: { weekday: 2, hour: 9, minute: 0 }, allowWhileIdle: true },
          // Inexact on purpose: an exact alarm needs a permission sideloaded apps
          // lack, and the plugin would open Android settings to ask for it.
          isExactNotification: false,
          extra: { url: "/dashboard?week=1" },
        },
      ],
    })
  } catch {}
}

/** Calls `open(url)` when a Fintra notification is tapped. Returns a cleanup function. */
export async function onNotificationTap(open: (url: string) => void): Promise<() => void> {
  if (notifySupport() !== "ready") return () => {}
  try {
    const handle = await (await plugin()).addListener("localNotificationActionPerformed", (e) => {
      const url = (e.notification.extra as { url?: unknown } | undefined)?.url
      if (typeof url === "string" && url.startsWith("/")) open(url)
    })
    return () => void handle.remove()
  } catch {
    return () => {}
  }
}

/** Turns everything off on this phone (sign-out, delete account). */
export async function cancelAllNotifications() {
  if (notifySupport() !== "ready") return
  await Promise.all([cancel(LABEL_ID), cancel(WEEKLY_ID)])
}
