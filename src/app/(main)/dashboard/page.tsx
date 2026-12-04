"use client"

import React, { useEffect } from "react"
import { useTransactionStore } from "@/store/transactionStore"
import { useDashboardStore } from "@/store/dashboardStore"
import { HomeScreen } from "@/components/home/HomeScreen"

export default function Dashboard() {
  const { fetchAllCategories } = useTransactionStore()
  const { fetchDashboard } = useDashboardStore()

  // One request hydrates every section (stale-while-revalidate: cached data
  // paints instantly on revisit, refresh runs in the background). This is the
  // only place Home fetches or listens — sections just read the store.
  useEffect(() => {
    fetchAllCategories()
    fetchDashboard()

    const refresh = () => fetchDashboard()
    window.addEventListener("transaction-added", refresh)
    return () => window.removeEventListener("transaction-added", refresh)
  }, [fetchAllCategories, fetchDashboard])

  return <HomeScreen />
}
