"use client"

// App-first pay: start a payment without a QR in Fintra. Amount and details
// are entered here; the payee is picked (or scanned) in the UPI app, which
// starts the payment itself, so UPI's limits on app-to-app payments don't apply.

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { NO_TARGET, savePayDraft } from "@/lib/upiQr"

export default function PayStartPage() {
  const router = useRouter()
  useEffect(() => {
    savePayDraft(NO_TARGET, { appFirst: true })
    router.replace("/pay/payee")
  }, [router])
  return <div className="mx-auto max-w-md px-5 pt-6" />
}
