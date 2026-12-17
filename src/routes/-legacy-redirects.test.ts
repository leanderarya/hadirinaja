// @vitest-environment jsdom
import { describe, expect, it } from "vitest"

function catchRedirect(run: () => void) {
  try {
    run()
  } catch (thrown) {
    return thrown as {
      options: { to?: string; search?: unknown; replace?: boolean }
    }
  }
  throw new Error("Expected beforeLoad to throw a redirect")
}

type BeforeLoad = (args: { search: Record<string, unknown> }) => void

type LoadedRoute = {
  Route: { options: { beforeLoad?: BeforeLoad } }
}

const CASES: Array<[() => Promise<unknown>, string]> = [
  // The /reports layout must not redirect, or it would win over its
  // children; /reports itself is redirected by reports.index.
  [() => import("./reports.index"), "/hari-ini"],
  [() => import("./reports.attendance"), "/rekap"],
  [() => import("./reports.audit"), "/lainnya"],
  [() => import("./approvals"), "/perlu-ditindak"],
  [() => import("./access"), "/karyawan"],
  [() => import("./workspace"), "/karyawan"],
  [() => import("./settings"), "/outlet"],
  [() => import("./settings_.organization"), "/outlet"],
  [() => import("./settings_.attendance-policy"), "/outlet"],
  [() => import("./settings_.shift-templates"), "/jadwal"],
  [() => import("./settings_.outlet-calendar"), "/jadwal"],
  [() => import("./settings_.kiosk-devices"), "/lainnya"],
]

describe("legacy route entry points", () => {
  it.each(CASES)("redirects with replace to %#: %s", async (load, to) => {
    const { Route } = (await load()) as LoadedRoute
    const redirect = catchRedirect(() =>
      Route.options.beforeLoad?.({ search: {} })
    )
    expect(redirect.options.to).toBe(to)
    expect(redirect.options.replace).toBe(true)
  })

  it("keeps from/to/status when moving /reports/attendance to /rekap", async () => {
    const { Route } = (await import("./reports.attendance")) as LoadedRoute
    const redirect = catchRedirect(() =>
      Route.options.beforeLoad?.({
        search: { from: "2026-11-01", to: "2026-11-24", status: "present" },
      })
    )
    expect(redirect.options.to).toBe("/rekap")
    expect(redirect.options.replace).toBe(true)
    expect(redirect.options.search).toEqual({
      from: "2026-11-01",
      to: "2026-11-24",
      status: "present",
    })
  })

  it("does not move the routes the brief keeps", async () => {
    const kept = (await Promise.all([
      import("./_employee.attendance"),
      import("./_employee.requests"),
      import("./login"),
      import("./select-tenant"),
      import("./kiosk"),
      import("./_employee.scheduling"),
      import("./hari-ini"),
      import("./jadwal"),
      import("./perlu-ditindak"),
      import("./rekap"),
      import("./karyawan"),
      import("./outlet"),
      import("./lainnya"),
    ])) as LoadedRoute[]
    for (const mod of kept) expect(mod.Route.options.beforeLoad).toBeUndefined()
  })
})
