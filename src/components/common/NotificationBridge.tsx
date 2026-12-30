"use client"

// Keeps the phone's scheduled notifications in step with the app (FIN-45/46):
// the label reminder follows the number of payments waiting for a purpose,
// and tapping a notification opens the screen it is about.

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useNeedsPurposeCount } from "@/components/sidebar/nav"
import { onNotificationTap, syncLabelReminder, syncWeeklySummary } from "@/lib/notifications"

export function NotificationBridge() {
  const router = useRouter()
  const waiting = useNeedsPurposeCount()

  useEffect(() => {
    void syncLabelReminder(waiting)
  }, [waiting])

  useEffect(() => {
    void syncWeeklySummary()
    let off = () => {}
    void onNotificationTap((url) => router.push(url)).then((fn) => (off = fn))
    return () => off()
  }, [router])

  return null
}
