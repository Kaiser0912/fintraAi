// Instant tabs cache: data survives in memory and on the phone, but only for
// the account that saved it.

import { beforeEach, describe, expect, it, vi } from "vitest"

class FakeStorage {
  private m = new Map<string, string>()
  get length() {
    return this.m.size
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null
  }
  getItem(k: string) {
    return this.m.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.m.set(k, v)
  }
  removeItem(k: string) {
    this.m.delete(k)
  }
}

let ls: FakeStorage

async function freshModule() {
  vi.resetModules() // new in-memory state, same "phone" storage
  return import("@/lib/cache")
}

beforeEach(() => {
  ls = new FakeStorage()
  vi.stubGlobal("window", { localStorage: ls })
})

describe("instant tabs cache", () => {
  it("keeps data across an app restart for the same user", async () => {
    let c = await freshModule()
    c.setCacheUser("asha")
    c.writeCache("activity", { total: 3 })
    c = await freshModule()
    c.setCacheUser("asha")
    expect(c.readCache("activity")).toEqual({ total: 3 })
  })

  it("never shows one user's data to another", async () => {
    let c = await freshModule()
    c.setCacheUser("asha")
    c.writeCache("activity", { total: 3 })
    c.setCacheUser("ravi")
    expect(c.readCache("activity")).toBeUndefined()
    c = await freshModule()
    c.setCacheUser("asha")
    expect(c.readCache("activity")).toBeUndefined() // wiped when Ravi signed in
  })

  it("reads and writes nothing while signed out", async () => {
    const c = await freshModule()
    c.setCacheUser(null)
    c.writeCache("activity", { total: 3 })
    expect(c.readCache("activity")).toBeUndefined()
    expect(ls.length).toBe(0)
  })

  it("clears everything on sign-out", async () => {
    const c = await freshModule()
    c.setCacheUser("asha")
    c.writeCache("dashboard", { x: 1 })
    c.clearCache()
    expect(c.readCache("dashboard")).toBeUndefined()
    expect(ls.length).toBe(0)
  })
})
