// FIN-45/47: when the label reminder fires, and how settings are read.

import { describe, expect, it } from "vitest"
import { DEFAULT_PREFS, labelReminder, nextAt, parsePrefs, timeLabel } from "@/lib/notifyPlan"

const at = (s: string) => new Date(s) // local time

describe("next reminder time", () => {
  it("is today when the time is still ahead", () => {
    expect(nextAt("20:00", at("2026-12-30T18:30:00"))).toEqual(at("2026-12-30T20:00:00"))
  })
  it("is tomorrow once the time has passed", () => {
    expect(nextAt("20:00", at("2026-12-30T20:30:00"))).toEqual(at("2026-12-31T20:00:00"))
  })
  it("doesn't fire immediately when opened right at the time", () => {
    expect(nextAt("20:00", at("2026-12-30T19:59:30"))).toEqual(at("2026-12-31T20:00:00"))
  })
  it("rolls over the month and year", () => {
    expect(nextAt("08:15", at("2026-12-31T09:00:00"))).toEqual(at("2027-01-01T08:15:00"))
  })
})

describe("label reminder", () => {
  const on = { ...DEFAULT_PREFS, label: { on: true, time: "20:00" } }
  const now = at("2026-12-30T12:00:00")

  it("reminds when payments are waiting", () => {
    expect(labelReminder(on, 3, now)).toEqual({ at: at("2026-12-30T20:00:00"), body: "3 payments need a purpose. Tap to label them." })
    expect(labelReminder(on, 1, now)?.body).toBe("1 payment needs a purpose. Tap to label it.")
  })
  it("stays quiet with nothing to label, or when switched off", () => {
    expect(labelReminder(on, 0, now)).toBeNull()
    expect(labelReminder(DEFAULT_PREFS, 5, now)).toBeNull()
  })
})

describe("settings", () => {
  it("start with everything off", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS)
    expect(DEFAULT_PREFS.label.on || DEFAULT_PREFS.weekly.on).toBe(false)
  })
  it("survive broken or partial storage", () => {
    expect(parsePrefs("not json")).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('{"label":{"on":true,"time":"25:99"}}')).toEqual({ label: { on: true, time: "20:00" }, weekly: { on: false } })
    expect(parsePrefs('{"weekly":{"on":true}}').weekly.on).toBe(true)
  })
  it("show times the way people read them", () => {
    expect(timeLabel("20:00")).toBe("8:00 pm")
    expect(timeLabel("00:05")).toBe("12:05 am")
    expect(timeLabel("12:30")).toBe("12:30 pm")
  })
})
