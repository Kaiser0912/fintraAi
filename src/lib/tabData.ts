"use client"

/**
 * Instant tabs: what Activity and Shared load first, shared by the screens and
 * by the background warm-up (TabPrefetcher), so both read and write the same
 * cache entries (lib/cache).
 */

import { writeCache } from "@/lib/cache"

/** Activity's page size. */
export const ACTIVITY_PAGE = 40

/** This month's first and last day (YYYY-MM-DD), in the phone's time zone. */
export function monthBounds() {
  const now = new Date()
  const p = (n: number) => String(n).padStart(2, "0")
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  return { start: `${now.getFullYear()}-${p(now.getMonth() + 1)}-01`, end: `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(last)}` }
}

export const sharedKey = () => `shared:${monthBounds().start}`

/** Fetches Activity's unfiltered first page and Shared for this month into the cache. */
export async function warmTabData() {
  const { start, end } = monthBounds()
  const get = (url: string) => fetch(url, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject()))
  await Promise.allSettled([
    get(`/api/transactions?page=1&limit=${ACTIVITY_PAGE}`).then((j) =>
      writeCache("activity", { data: j.data, total: j.pagination?.total ?? 0 })
    ),
    Promise.all([get("/api/shared"), get(`/api/transactions?shared=true&startDate=${start}&endDate=${end}&limit=100`)]).then(
      ([s, t]) => writeCache(sharedKey(), { s, t: t.data })
    ),
  ])
}
