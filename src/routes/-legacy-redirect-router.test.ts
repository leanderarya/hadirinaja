// @vitest-environment jsdom
import { createMemoryHistory, createRouter } from "@tanstack/react-router"
import { describe, expect, it } from "vitest"

import { routeTree } from "@/routeTree.gen"

// Resolves through the real route tree, so a parent layout's redirect cannot
// silently win over a child's (the /reports → /hari-ini regression).
async function resolve(url: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [url] }),
  })
  await router.load()
  const { pathname, searchStr } = router.state.location
  return `${pathname}${searchStr}`
}

describe("legacy manager URLs through the real router", () => {
  it.each([
    ["/reports", "/hari-ini"],
    ["/reports/audit", "/lainnya"],
    ["/approvals", "/perlu-ditindak"],
    ["/settings", "/outlet"],
    ["/settings/organization", "/outlet"],
    ["/settings/shift-templates", "/jadwal"],
    ["/settings/outlet-calendar", "/jadwal"],
    ["/settings/kiosk-devices", "/lainnya"],
  ])("%s lands on %s", async (from, to) => {
    expect(await resolve(from)).toBe(to)
  })

  it("/reports/attendance lands on /rekap and keeps the period", async () => {
    const landed = await resolve(
      "/reports/attendance?from=2026-11-01&to=2026-11-07"
    )
    expect(landed.startsWith("/rekap?")).toBe(true)
    expect(landed).toContain("from=2026-11-01")
    expect(landed).toContain("to=2026-11-07")
  })
})
