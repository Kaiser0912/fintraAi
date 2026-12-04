"use client"

// App navigation (FIN-10): one list for the phone tab bar, the desktop sidebar
// and the mobile header title. Pay is the raised button / primary action, not
// a tab; Settings sits behind the avatar.

import { useEffect, useState } from "react"
import { Home, ListOrdered, MessageCircle, Users } from "lucide-react"

export const NAV_TABS = [
  { name: "Home", href: "/dashboard", icon: Home },
  { name: "Activity", href: "/transactions", icon: ListOrdered },
  { name: "Shared", href: "/shared", icon: Users },
  { name: "Ask", desktopName: "Ask Fintra", href: "/chat", icon: MessageCircle },
] as const

/** Where the Pay button goes: app-first Pay (scan-in-Fintra is linked from there). */
export const PAY_HREF = "/pay/start"

export function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/")
}

/** Title for the mobile header. */
export function pageTitle(pathname: string): string {
  const tab = NAV_TABS.find((t) => isActive(pathname, t.href))
  if (tab) return tab.name
  if (pathname.startsWith("/settings")) return "Settings"
  if (pathname.startsWith("/pay")) return "Pay"
  if (pathname.startsWith("/labs")) return "Labs"
  return "Fintra"
}

/** The tab bar hides inside the pay flow (past the scanner) and on Settings, like the prototype. */
export function hideTabs(pathname: string): boolean {
  return (pathname.startsWith("/pay/") && pathname !== "/pay") || pathname.startsWith("/settings") || pathname.startsWith("/labs")
}

/** Count of entries that still need a purpose (sidebar badge). Refreshes when transactions change. */
export function useNeedsPurposeCount(): number {
  const [count, setCount] = useState(0)
  useEffect(() => {
    let cancelled = false
    const load = () =>
      fetch("/api/transactions?needsPurpose=true&limit=1", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => !cancelled && setCount(d?.pagination?.total ?? 0))
        .catch(() => {})
    load()
    window.addEventListener("transaction-added", load)
    return () => {
      cancelled = true
      window.removeEventListener("transaction-added", load)
    }
  }, [])
  return count
}
