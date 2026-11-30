import { describe, expect, it, vi } from "vitest"

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }))
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiRequest,
}))

import { loadAllRows } from "./rekap-api"

describe("loadAllRows", () => {
  it("fetches pages after the first in parallel (max 3) and keeps page order", async () => {
    let inFlight = 0
    let peak = 0
    apiRequest.mockImplementation(async (path: string) => {
      const page = Number(new URLSearchParams(path.split("?")[1]).get("page"))
      inFlight += 1
      peak = Math.max(peak, inFlight)
      // Later pages answer first, so order must come from the page number.
      await new Promise((resolve) => setTimeout(resolve, (6 - page) * 5))
      inFlight -= 1
      return {
        data: [{ id: `p${page}` }],
        pagination: { current_page: page, last_page: 5, has_more: page < 5 },
      }
    })

    const rows = await loadAllRows({ from: "2026-11-01", to: "2026-11-30" })

    expect(rows.map((row) => (row as unknown as { id: string }).id)).toEqual([
      "p1",
      "p2",
      "p3",
      "p4",
      "p5",
    ])
    expect(apiRequest).toHaveBeenCalledTimes(5)
    expect(String(apiRequest.mock.calls[0][0])).toContain("per_page=500")
    expect(peak).toBe(3)
  })

  it("makes a single request when everything fits on page 1", async () => {
    apiRequest.mockReset()
    apiRequest.mockResolvedValue({
      data: [],
      pagination: { current_page: 1, last_page: 1, has_more: false },
    })
    await loadAllRows({ from: "2026-11-01", to: "2026-11-30" })
    expect(apiRequest).toHaveBeenCalledTimes(1)
  })
})
