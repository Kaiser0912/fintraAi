"use client"

// Instant tabs: once the app has settled after start-up, load every tab's page
// into the router (kept 5 minutes, see next.config staleTimes) and Activity /
// Shared data into the cache, so the first switch to a tab is already local.

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { NAV_TABS } from "@/components/sidebar/nav"
import { warmTabData } from "@/lib/tabData"

const EXTRA = ["/pay", "/settings"]

export function TabPrefetcher() {
  const router = useRouter()
  useEffect(() => {
    const run = () => {
      for (const t of NAV_TABS) router.prefetch(t.href)
      for (const href of EXTRA) router.prefetch(href)
      void warmTabData()
    }
    // Don't compete with the screen that is loading right now.
    // Older Android WebViews lack requestIdleCallback.
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(run, { timeout: 3000 })
      return () => window.cancelIdleCallback(id)
    }
    const id = window.setTimeout(run, 1500)
    return () => window.clearTimeout(id)
  }, [router])
  return null
}
