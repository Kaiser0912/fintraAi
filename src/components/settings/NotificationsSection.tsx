"use client"

// Settings → Notifications (FIN-47). Both off by default. Switching one on asks
// Android for permission the first time; reminders are scheduled on the phone.

import { useEffect, useState } from "react"
import { useNeedsPurposeCount } from "@/components/sidebar/nav"
import {
  loadPrefs,
  notifyPermission,
  notifySupport,
  savePrefs,
  syncLabelReminder,
  syncWeeklySummary,
  type NotifySupport,
} from "@/lib/notifications"
import { DEFAULT_PREFS, timeLabel, validTime, type NotifyPrefs } from "@/lib/notifyPlan"

export function NotificationsSection() {
  const [support, setSupport] = useState<NotifySupport | null>(null)
  const [prefs, setPrefs] = useState<NotifyPrefs>(DEFAULT_PREFS)
  const [blocked, setBlocked] = useState(false)
  const waiting = useNeedsPurposeCount()

  useEffect(() => {
    setSupport(notifySupport())
    setPrefs(loadPrefs())
  }, [])

  if (!support) return null

  async function update(next: NotifyPrefs, turningOn: boolean) {
    setBlocked(false)
    if (turningOn && !(await notifyPermission(true))) {
      setBlocked(true)
      return
    }
    setPrefs(next)
    savePrefs(next)
    await Promise.all([syncLabelReminder(waiting), syncWeeklySummary()])
  }

  const ready = support === "ready"

  return (
    <section className="rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-4 sm:p-5">
      <h2 className="mb-4 text-base font-extrabold text-[var(--ink)]">Notifications</h2>
      {!ready ? (
        <p className="text-xs text-[var(--ink-3)]">
          {support === "web" ? "Available in the Fintra Android app." : "Install the latest Fintra app to get reminders."}
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <Toggle
            title="Label reminder"
            desc={
              prefs.label.on
                ? `At ${timeLabel(prefs.label.time)}, only on days when payments still need a purpose.`
                : "A nudge in the evening when payments still need a purpose."
            }
            on={prefs.label.on}
            onChange={(on) => update({ ...prefs, label: { ...prefs.label, on } }, on)}
          />
          {prefs.label.on && (
            <label className="-mt-1 flex items-center justify-between gap-4 pl-0.5">
              <span className="text-sm text-[var(--ink-2)]">Remind me at</span>
              <input
                type="time"
                value={prefs.label.time}
                onChange={(e) => validTime(e.target.value) && update({ ...prefs, label: { ...prefs.label, time: e.target.value } }, false)}
                className="tnum min-h-11 rounded-xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-base text-[var(--ink)]"
              />
            </label>
          )}
          <div className="h-px bg-[var(--hairline)]" />
          <Toggle
            title="Weekly summary"
            desc="Monday at 9:00 am: what you spent last week and where it went."
            on={prefs.weekly.on}
            onChange={(on) => update({ ...prefs, weekly: { on } }, on)}
          />
          {blocked && (
            <p className="text-xs text-[var(--neg)]">
              Notifications are turned off for Fintra. Open Android Settings → Apps → Fintra → Notifications → Allow, then switch
              this on again.
            </p>
          )}
        </div>
      )}
    </section>
  )
}

function Toggle({ title, desc, on, onChange }: { title: string; desc: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-bold text-[var(--ink)]">{title}</p>
        <p className="mt-0.5 text-xs text-[var(--ink-3)]">{desc}</p>
      </div>
      <label className="flex shrink-0 cursor-pointer items-center pt-0.5">
        <span className="sr-only">{title}</span>
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="h-6 w-6 accent-[var(--brand)]" />
      </label>
    </div>
  )
}
