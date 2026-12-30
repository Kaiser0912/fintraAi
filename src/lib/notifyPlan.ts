/**
 * Notification rules (FIN-45/46/47), kept free of Capacitor so they can be
 * tested. The phone schedules what these functions decide (lib/notifications).
 */

export interface NotifyPrefs {
  /** 8 pm-style reminder when payments are waiting for a purpose. */
  label: { on: boolean; time: string } // "HH:MM", 24-hour
  /** Monday-morning nudge to look at last week. */
  weekly: { on: boolean }
}

export const DEFAULT_PREFS: NotifyPrefs = { label: { on: false, time: "20:00" }, weekly: { on: false } }

/** Reads stored prefs, filling anything missing or broken with the defaults (everything off). */
export function parsePrefs(raw: string | null | undefined): NotifyPrefs {
  try {
    const p = JSON.parse(raw ?? "null") as Partial<NotifyPrefs> | null
    const time = typeof p?.label?.time === "string" && validTime(p.label.time) ? p.label.time : DEFAULT_PREFS.label.time
    return { label: { on: p?.label?.on === true, time }, weekly: { on: p?.weekly?.on === true } }
  } catch {
    return DEFAULT_PREFS
  }
}

export function validTime(t: string): boolean {
  const m = /^(\d{2}):(\d{2})$/.exec(t)
  return Boolean(m) && Number(m![1]) < 24 && Number(m![2]) < 60
}

/** The next time the clock shows `time`: today if still ahead (by a minute or more), otherwise tomorrow. */
export function nextAt(time: string, now: Date): Date {
  const [h, m] = time.split(":").map(Number)
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0, 0)
  if (at.getTime() - now.getTime() < 60_000) at.setDate(at.getDate() + 1)
  return at
}

/** What the label reminder should do given how many payments wait for a purpose. */
export function labelReminder(prefs: NotifyPrefs, waiting: number, now: Date): { at: Date; body: string } | null {
  if (!prefs.label.on || waiting <= 0) return null
  return {
    at: nextAt(prefs.label.time, now),
    body: waiting === 1 ? "1 payment needs a purpose. Tap to label it." : `${waiting} payments need a purpose. Tap to label them.`,
  }
}

/** "20:00" → "8:00 pm" for the settings screen. */
export function timeLabel(time: string): string {
  const [h, m] = time.split(":").map(Number)
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`
}
