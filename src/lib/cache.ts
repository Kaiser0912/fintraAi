"use client"

/**
 * Instant tabs: each screen's last data, kept in memory and in localStorage,
 * so a tab (or a fresh app start) paints at once while a background refresh
 * runs. Stale-while-revalidate; the server stays the source of truth.
 *
 * Scoped to the signed-in user: AuthProvider calls setCacheUser() on every
 * render, and a different user (or none) wipes everything first. Sign-out
 * clears it too, so one person never sees another's data on a shared phone.
 */

const PREFIX = "fintra-cache:"
const OWNER_KEY = "fintra-cache-owner"
const MAX_BYTES = 400_000

const mem = new Map<string, unknown>()
let user: string | null | undefined

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage
  } catch {
    return null
  }
}

export function clearCache() {
  mem.clear()
  const ls = storage()
  if (!ls) return
  try {
    for (let i = ls.length - 1; i >= 0; i--) {
      const k = ls.key(i)
      if (k?.startsWith(PREFIX)) ls.removeItem(k)
    }
    ls.removeItem(OWNER_KEY)
  } catch {}
}

/** Called during AuthProvider render (synchronous, before any screen reads the cache). */
export function setCacheUser(id: string | null) {
  if (id === user) return
  user = id
  const ls = storage()
  let owner: string | null = null
  try {
    owner = ls?.getItem(OWNER_KEY) ?? null
  } catch {}
  if (!id || owner !== id) {
    clearCache()
    if (id) {
      try {
        ls?.setItem(OWNER_KEY, id)
      } catch {}
    }
  }
}

export function readCache<T>(key: string): T | undefined {
  if (!user) return undefined
  if (mem.has(key)) return mem.get(key) as T
  try {
    const raw = storage()?.getItem(PREFIX + key)
    if (!raw) return undefined
    const v = JSON.parse(raw) as T
    mem.set(key, v)
    return v
  } catch {
    return undefined
  }
}

export function writeCache(key: string, value: unknown) {
  if (!user) return
  mem.set(key, value)
  try {
    const raw = JSON.stringify(value)
    if (raw.length <= MAX_BYTES) storage()?.setItem(PREFIX + key, raw)
  } catch {}
}
