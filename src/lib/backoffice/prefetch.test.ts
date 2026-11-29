import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }))

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiRequest,
}))

import { prefetchRoute } from "./prefetch"
import { getCached, resetSwrCache } from "./swr-cache"
import { swrKeys } from "./swr-keys"
import { todayInWib } from "./hari-ini"

const SESSION = {
  user: { id: 1, name: "Sari Pemilik", email: "sari@example.test" },
  features: { kiosk_enabled: false },
  memberships: [],
  active_membership: {
    id: 3,
    tenant: { id: 2, name: "Kopi Contoh" },
    roles: ["owner"],
  },
} as const

beforeEach(() => {
  apiRequest.mockReset()
})
afterEach(() => resetSwrCache())

describe("prefetchRoute", () => {
  it("warms the Hari ini board cache so the page loads it without a fetch", async () => {
    apiRequest.mockResolvedValue({ date: "2026-11-28", outlets: [], employees: [] })
    prefetchRoute("hari-ini", { session: SESSION as never })
    // Fire-and-forget; wait a tick for the promise to settle.
    await vi.waitFor(() => {
      expect(getCached(swrKeys.hariIniBoard(todayInWib()))).toBeTruthy()
    })
  })

  it("skips the request when the key is already cached", async () => {
    apiRequest.mockResolvedValue({ date: "2026-11-28", outlets: [], employees: [] })
    prefetchRoute("hari-ini", { session: SESSION as never })
    await vi.waitFor(() =>
      expect(getCached(swrKeys.hariIniBoard(todayInWib()))).toBeTruthy()
    )
    const calls = apiRequest.mock.calls.length
    prefetchRoute("hari-ini", { session: SESSION as never })
    await Promise.resolve()
    expect(apiRequest.mock.calls.length).toBe(calls)
  })

  it("never throws when the prefetch request fails", async () => {
    apiRequest.mockRejectedValue(new Error("offline"))
    // Should not reject or throw synchronously.
    expect(() =>
      prefetchRoute("perlu-ditindak", { session: SESSION as never })
    ).not.toThrow()
    await Promise.resolve()
  })
})
