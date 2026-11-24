// @vitest-environment jsdom

import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import type { ComponentType } from "react"
import { toast } from "sonner"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }))
vi.mock("sonner", () => ({
  Toaster: () => null,
  toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() },
}))
vi.mock("@/lib/api", () => ({
  apiRequest,
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      readonly status = 500
    ) {
      super(message)
    }
  },
  downloadApiFile: vi.fn(() => {
    throw new Error("CSV download is disabled in synthetic report tests")
  }),
}))
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>()
  return {
    ...actual,
    createFileRoute: () => (options: object) => ({ options }),
  }
})

import { Route as AttendanceRoute } from "./reports.attendance"
import { Route as AuditRoute } from "./reports.audit"
import { Route as OverviewRoute } from "./reports.index"

const OverviewPage = OverviewRoute.options.component as ComponentType
const AttendancePage = AttendanceRoute.options.component as ComponentType
const AuditPage = AuditRoute.options.component as ComponentType

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

function mount(
  path: "/reports" | "/reports/attendance" | "/reports/audit",
  component: ComponentType
) {
  const Page = component
  const root = createRootRoute({ component: Outlet })
  const route = createRoute({
    getParentRoute: () => root,
    path,
    component: () => <Page />,
  })
  const router = createRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory({ initialEntries: [path] }),
    defaultPendingMinMs: 0,
  })
  return render(<RouterProvider router={router} />)
}

const session = {
  user: { id: 1, name: "Synthetic User" },
  active_membership: {
    id: 1,
    tenant: { id: 1, name: "Synthetic Organization" },
    roles: ["owner"],
  },
}

const filterOptions = {
  business_units: [{ id: 1, name: "Synthetic Unit" }],
  outlets: [
    {
      id: 2,
      name: "Synthetic Outlet",
      business_unit_id: 1,
      business_unit_name: "Synthetic Unit",
    },
  ],
  maximum_days: 31,
}

const overview = {
  metrics: {
    unique_employees: 2,
    scheduled_employee_workdays: 4,
    recorded_attendance_employee_workdays: 3,
    recorded_attendance_unique_employees: 2,
    employee_workdays: 4,
    attendance_sessions: 3,
    pending_review_requests: 1,
    employee_workdays_with_unresolved_review: 1,
    potential_absence_employee_workdays: 1,
    known_effective_duration_seconds: 7200,
    active_attendance_sessions: 1,
    completed_attendance_sessions: 2,
    known_actual_duration_seconds: 7200,
  },
  outcomes: { present: 3 },
  approval_requests: {
    total_requests: 1,
    by_type_and_status: [{ type: "leave", status: "pending", requests: 1 }],
  },
  provenance: {
    active_tenant: { name: "Synthetic Organization" },
    generated_at: "2026-11-24T00:00:00Z",
    reporting_semantics: "Synthetic fixture only.",
    values: "Synthetic fixture only.",
  },
}

function attendanceResult(data: unknown[] = []) {
  return {
    data,
    pagination: {
      current_page: 1,
      per_page: 25,
      total: data.length,
      last_page: 1,
      has_more: false,
    },
    totals: {
      employee_workdays: data.length,
      unique_employees: data.length,
      attendance_sessions: 0,
      known_actual_duration_seconds: 0,
      known_effective_duration_seconds: 0,
    },
    provenance: {
      generated_at: "2026-11-24T00:00:00Z",
      reporting_semantics: "Synthetic fixture only.",
      values: "Synthetic fixture only.",
    },
  }
}

const syntheticRow = {
  work_date: "2026-11-24",
  employee: { id: 901, name: "Synthetic Display Row" },
  outlets: [
    {
      id: 902,
      name: "Synthetic Outlet",
      business_unit_name: "Synthetic Unit",
    },
  ],
  schedule: {
    status: "scheduled",
    shift: { name: "Synthetic Shift" },
    scheduled_start: null,
    scheduled_end: null,
    timezone: "UTC",
  },
  sessions: [],
  actual_duration_seconds: null,
  effective_duration_seconds: null,
  leave_requests: [],
  overtime_requests: [],
  review: {
    status: "none",
    indicators: [],
    unreviewed_indicators: [],
    cases: [],
  },
  outcome: "present",
  is_finalized: false,
  finalization: null,
  correction_decision_ids: [],
  source_attendance_event_ids: [],
}

function installNetworkGuard() {
  const fetchMock = vi.fn(() =>
    Promise.reject(new Error("Network access is forbidden in this test"))
  )
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

beforeEach(() => {
  apiRequest.mockReset()
  vi.mocked(toast.error).mockClear()
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("reports route synthetic states", () => {
  it("keeps the overview loading until the deferred synthetic dashboard resolves", async () => {
    const dashboard = deferred<typeof overview>()
    const fetchMock = installNetworkGuard()
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return session
      if (path === "/management/reports/filters") return filterOptions
      if (path.startsWith("/management/reports/dashboard?"))
        return dashboard.promise
      throw new Error(`Unexpected synthetic API request: ${path}`)
    })

    mount("/reports", OverviewPage)
    const loadingStates = await screen.findAllByRole("status")
    expect(
      loadingStates.some((state) =>
        state.textContent?.includes("Memuat data organisasi")
      )
    ).toBe(true)
    expect(
      screen
        .getByRole("region", { name: "Ringkasan kehadiran" })
        .getAttribute("aria-busy")
    ).toBe("true")

    await act(async () => dashboard.resolve(overview))
    expect(
      (await screen.findByText("3 dari 4 hari kerja tercatat")).textContent
    ).toContain("3 dari 4 hari kerja tercatat")
    expect(screen.getByText("Hadir").textContent).toContain("Hadir")
    expect(
      screen.getByRole("list", {
        name: "Hari kerja karyawan menurut status kehadiran",
      }).textContent
    ).toContain("Hadir3")
    expect(screen.getByText("Synthetic Unit").textContent).toContain(
      "Synthetic Unit"
    )
    expect(
      screen
        .getByRole("region", { name: "Ringkasan kehadiran" })
        .getAttribute("aria-busy")
    ).toBe("false")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    {
      path: "/reports" as const,
      component: OverviewPage,
      reportPath: "/management/reports/dashboard?",
      report: overview,
    },
    {
      path: "/reports/attendance" as const,
      component: AttendancePage,
      reportPath: "/management/reports/attendance?",
      report: attendanceResult(),
    },
    {
      path: "/reports/audit" as const,
      component: AuditPage,
      reportPath: "/management/reports/audit?",
      report: {
        data: [],
        pagination: {
          current_page: 1,
          per_page: 25,
          total: 0,
          last_page: 1,
          has_more: false,
        },
        provenance: {
          timestamp_semantics: "Synthetic fixture only.",
          historical_coverage: "Synthetic fixture only.",
        },
      },
    },
  ])("starts $path reads only after access succeeds and in parallel", async ({
    path,
    component,
    reportPath,
    report,
  }) => {
    const pendingSession = deferred<typeof session>()
    const pendingOptions = deferred<typeof filterOptions>()
    const fetchMock = installNetworkGuard()
    apiRequest.mockImplementation((requestPath: string) => {
      if (requestPath === "/auth/me") return pendingSession.promise
      if (requestPath === "/management/reports/filters")
        return pendingOptions.promise
      if (requestPath.startsWith(reportPath)) return Promise.resolve(report)
      throw new Error(`Unexpected synthetic API request: ${requestPath}`)
    })

    mount(path, component)
    await act(async () => {
      await Promise.resolve()
    })
    expect(apiRequest.mock.calls.map(([requestPath]) => requestPath)).toEqual([
      "/auth/me",
    ])

    await act(async () => pendingSession.resolve(session))
    await act(async () => {
      await Promise.resolve()
    })

    const requestedPaths = apiRequest.mock.calls.map(([requestPath]) =>
      String(requestPath)
    )
    expect(requestedPaths[0]).toBe("/auth/me")
    expect(requestedPaths).toContain("/management/reports/filters")
    expect(
      requestedPaths.some((requestPath) => requestPath.startsWith(reportPath))
    ).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()

    await act(async () => pendingOptions.resolve(filterOptions))
  })

  it("renders a successful empty overview distinctly from a failed read and retries", async () => {
    const empty = {
      ...overview,
      metrics: Object.fromEntries(
        Object.keys(overview.metrics).map((key) => [key, 0])
      ),
      outcomes: {},
      approval_requests: { total_requests: 0, by_type_and_status: [] },
    }
    const fetchMock = installNetworkGuard()
    let dashboardAttempt = 0
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return session
      if (path === "/management/reports/filters") return filterOptions
      if (path.startsWith("/management/reports/dashboard?")) {
        dashboardAttempt += 1
        if (dashboardAttempt === 1) return empty
        if (dashboardAttempt === 2) throw new Error("Synthetic read failure")
        return overview
      }
      throw new Error(`Unexpected synthetic API request: ${path}`)
    })

    mount("/reports", OverviewPage)
    const chartRows = await screen.findAllByRole("listitem")
    expect(chartRows[0].textContent).toBe("Hadir0")
    expect(
      screen.getByText("Belum ada permintaan atau kasus tinjauan.").textContent
    ).toContain("Belum ada permintaan atau kasus tinjauan.")
    expect(screen.queryByRole("alert")).toBeNull()
    expect(toast.error).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText("Outlet"), {
      target: { value: "2" },
    })
    await waitFor(() => expect(toast.error).toHaveBeenCalledOnce())
    const [message, options] = vi.mocked(toast.error).mock.calls[0]
    expect(message).toBe("Ringkasan laporan belum dapat dimuat.")
    const action = options?.action as { label?: string } | undefined
    expect(action?.label).toBe("Coba lagi")

    fireEvent.change(screen.getByLabelText("Outlet"), {
      target: { value: "" },
    })
    await waitFor(() =>
      expect(
        screen.getByRole("list", {
          name: "Hari kerja karyawan menurut status kehadiran",
        }).textContent
      ).toContain("Hadir3")
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("keeps attendance report loading until a synthetic row resolves and renders it in report roles", async () => {
    const result = deferred<ReturnType<typeof attendanceResult>>()
    const fetchMock = installNetworkGuard()
    let attendanceCalls = 0
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return session
      if (path === "/management/reports/filters") return filterOptions
      if (path.startsWith("/management/reports/attendance?")) {
        attendanceCalls += 1
        return result.promise
      }
      throw new Error(`Unexpected synthetic API request: ${path}`)
    })

    mount("/reports/attendance", AttendancePage)
    const loadingStates = await screen.findAllByRole("status")
    expect(
      loadingStates.some((state) =>
        state.textContent?.includes("Memuat laporan")
      )
    ).toBe(true)
    expect(attendanceCalls).toBe(1)

    await act(async () => result.resolve(attendanceResult([syntheticRow])))
    expect(await screen.findByRole("table")).toBeTruthy()
    const table = screen.getByRole("table")
    expect(
      within(table).getByText("Synthetic Display Row").textContent
    ).toContain("Synthetic Display Row")
    expect(within(table).getByText("Synthetic Outlet").textContent).toContain(
      "Synthetic Outlet"
    )
    expect(screen.getAllByText("1 hasil · 1 Outlet").length).toBeGreaterThan(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("renders a successful empty attendance report distinctly from a failed read and retries from a toast", async () => {
    const fetchMock = installNetworkGuard()
    let attendanceAttempt = 0
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return session
      if (path === "/management/reports/filters") return filterOptions
      if (path.startsWith("/management/reports/attendance?")) {
        attendanceAttempt += 1
        if (attendanceAttempt === 1) return attendanceResult()
        if (attendanceAttempt === 2)
          throw new Error("Synthetic report read failure")
        return attendanceResult([syntheticRow])
      }
      throw new Error(`Unexpected synthetic API request: ${path}`)
    })

    mount("/reports/attendance", AttendancePage)
    const emptyStates = await screen.findAllByText(
      "Tidak ada hari kerja karyawan yang cocok dengan filter ini."
    )
    expect(emptyStates.length).toBeGreaterThan(0)
    expect(screen.queryByRole("alert")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Filter" }))
    fireEvent.click(screen.getByRole("button", { name: "Terapkan filter" }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledOnce())
    expect(vi.mocked(toast.error).mock.calls[0][0]).toBe(
      "Laporan detail belum dapat dimuat."
    )
    const retry = vi.mocked(toast.error).mock.calls[0][1]?.action as
      | { label?: string; onClick?: () => void }
      | undefined
    expect(retry?.label).toBe("Coba lagi")
    expect(
      screen.getAllByText(
        "Tidak ada hari kerja karyawan yang cocok dengan filter ini."
      ).length
    ).toBeGreaterThan(0)

    act(() => retry?.onClick?.())
    expect(await screen.findByRole("table")).toBeTruthy()
    expect(
      within(screen.getByRole("table")).getByText("Synthetic Display Row")
        .textContent
    ).toContain("Synthetic Display Row")
    expect(screen.queryByRole("alert")).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("surfaces audit read failures as a retry toast and preserves the audit screen", async () => {
    const fetchMock = installNetworkGuard()
    let attempts = 0
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return session
      if (path === "/management/reports/filters") return filterOptions
      if (path.startsWith("/management/reports/audit?")) {
        attempts += 1
        if (attempts === 1) throw new Error("Synthetic audit read failure")
        return {
          data: [],
          pagination: {
            current_page: 1,
            per_page: 25,
            total: 0,
            last_page: 1,
            has_more: false,
          },
          provenance: {
            timestamp_semantics: "Synthetic fixture only.",
            historical_coverage: "Synthetic fixture only.",
          },
        }
      }
      throw new Error(`Unexpected synthetic API request: ${path}`)
    })

    mount("/reports/audit", AuditPage)
    await waitFor(() => expect(toast.error).toHaveBeenCalledOnce())
    expect(toast.error).toHaveBeenCalledWith(
      "Riwayat audit belum dapat dimuat.",
      expect.objectContaining({
        action: expect.objectContaining({ label: "Coba lagi" }),
      })
    )
    expect(screen.queryByRole("alert")).toBeNull()
    expect(screen.getByText("Aktivitas audit")).toBeTruthy()

    const retry = vi.mocked(toast.error).mock.calls[0][1]?.action as
      | { onClick?: () => void }
      | undefined
    act(() => retry?.onClick?.())
    await waitFor(() => expect(attempts).toBe(2))
    expect(screen.queryByRole("alert")).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
