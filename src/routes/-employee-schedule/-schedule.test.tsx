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
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { resetEmployeeCache } from "@/components/employee/employee-session-store"
import { resetSwrCache } from "@/lib/backoffice/swr-cache"
import { schedulingSearch } from "@/lib/scheduling-search"

const state = vi.hoisted(() => ({
  apiRequest: vi.fn(),
}))

vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      readonly status: number,
      readonly code?: string
    ) {
      super(message)
    }
  },
  apiRequest: state.apiRequest,
}))

import { shiftDisplayName } from "./-data"
import { SchedulingPage } from "./-page"

const MORNING_SHIFT = {
  name: "Pagi",
  start_time: "08:00:00",
  end_time: "16:00:00",
  crosses_midnight: false,
}

const NIGHT_SHIFT = {
  name: "Malam",
  start_time: "22:00:00",
  end_time: "06:00:00",
  crosses_midnight: true,
}

function makeDay(
  workDate: string,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    employee_id: 1,
    tenant_id: 1,
    work_date: workDate,
    status: "unscheduled",
    outlet: null,
    timezone: "Asia/Jakarta",
    shift: null,
    scheduled_start: null,
    scheduled_end: null,
    provenance: { source: "none", entry_id: null },
    holiday_references: [],
    conflicts: [],
    ...overrides,
  }
}

function makeWeek(
  weekMonday: string,
  serverTime = "2026-12-18T10:00:00Z",
  dayOverrides: Record<string, Record<string, unknown>> = {}
) {
  const start = new Date(`${weekMonday}T12:00:00Z`)
  const days = Array.from({ length: 7 }, (_, index) => {
    const d = new Date(start)
    d.setUTCDate(d.getUTCDate() + index)
    const workDate = d.toISOString().slice(0, 10)
    return makeDay(workDate, dayOverrides[workDate] ?? {})
  })
  return {
    week_start: weekMonday,
    server_time: serverTime,
    days,
  }
}

function employeeSession(userId = 1, tenantId = 1, membershipId = 10) {
  return {
    user: { id: userId, name: `Karyawan ${userId}` },
    features: { kiosk_enabled: false },
    active_membership: {
      id: membershipId,
      roles: ["employee"],
      tenant: { id: tenantId, name: `Organisasi ${tenantId}` },
    },
  }
}

function mount(url = "/scheduling") {
  const root = createRootRoute({ component: Outlet })
  const route = createRoute({
    getParentRoute: () => root,
    path: "/scheduling",
    validateSearch: schedulingSearch,
    component: SchedulingPage,
  })
  const requestsRoute = createRoute({
    getParentRoute: () => root,
    path: "/requests",
    component: () => <p>Halaman Permintaan</p>,
  })
  const outletRoute = createRoute({
    getParentRoute: () => root,
    path: "/outlet",
    component: () => <p>Halaman Outlet</p>,
  })
  const history = createMemoryHistory({ initialEntries: [url] })
  const router = createRouter({
    routeTree: root.addChildren([route, requestsRoute, outletRoute]),
    history,
    defaultPendingMinMs: 0,
  })
  const view = render(<RouterProvider router={router} />)
  return { router, history, ...view }
}

beforeEach(() => {
  vi.clearAllMocks()
  resetEmployeeCache()
  resetSwrCache()
})

afterEach(() => {
  vi.useRealTimers()
  cleanup()
})

describe("Employee SchedulingPage", () => {
  it("makes strictly two calls on first load, none to removed endpoints, and prefetches next week only after render", async () => {
    vi.setSystemTime(new Date("2026-12-18T10:00:00Z"))
    const calls: string[] = []
    let resolveCurrent!: (v: unknown) => void
    const currentPromise = new Promise((r) => {
      resolveCurrent = r
    })

    state.apiRequest.mockImplementation(async (path: string) => {
      calls.push(path)
      if (path === "/auth/me") return employeeSession()
      if (path === "/management/scheduling/me/changes") {
        return {
          requests: [],
          server_now: "2026-12-18T10:00:00Z",
          employee_id: 1,
        }
      }
      if (path === "/management/scheduling/me/week?week_start=2026-12-14") {
        return currentPromise
      }
      if (path === "/management/scheduling/me/week?week_start=2026-12-21") {
        return makeWeek("2026-12-21", "2026-12-18T10:00:00Z")
      }
      throw new Error(`Unexpected API ${path}`)
    })

    mount("/scheduling")
    await waitFor(() =>
      expect(calls).toContain(
        "/management/scheduling/me/week?week_start=2026-12-14"
      )
    )
    expect(calls).toContain("/management/scheduling/me/changes")
    expect(calls).not.toContain(
      "/management/scheduling/me/week?week_start=2026-12-21"
    )
    expect(calls.some((p) => p.includes("/context"))).toBe(false)
    expect(calls.some((p) => p.includes("/attendance/me"))).toBe(false)

    await act(async () => {
      resolveCurrent(makeWeek("2026-12-14", "2026-12-18T10:00:00Z"))
    })

    await screen.findByText("Belum ada jadwal minggu ini.")
    await waitFor(() =>
      expect(calls).toContain(
        "/management/scheduling/me/week?week_start=2026-12-21"
      )
    )
  })

  it("corrects a week-off device clock using server_time and never marks the wrong day as Hari ini", async () => {
    // Device clock thinks it's Dec 10 (week 2026-12-07), server says Dec 18 (week 2026-12-14).
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"))
    state.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return employeeSession()
      if (path === "/management/scheduling/me/changes") {
        return {
          requests: [],
          server_now: "2026-12-18T10:00:00Z",
          employee_id: 1,
        }
      }
      if (path.includes("week_start=2026-12-07")) {
        return makeWeek("2026-12-07", "2026-12-18T10:00:00Z")
      }
      if (path.includes("week_start=2026-12-14")) {
        return makeWeek("2026-12-14", "2026-12-18T10:00:00Z", {
          "2026-12-18": {
            status: "scheduled",
            outlet: { id: 3, name: "Karangawen" },
            shift: MORNING_SHIFT,
            scheduled_start: "2026-12-18T01:00:00Z",
          },
        })
      }
      if (path.includes("week_start=2026-12-21")) {
        return makeWeek("2026-12-21", "2026-12-18T10:00:00Z")
      }
      throw new Error(`Unexpected API ${path}`)
    })

    mount("/scheduling")
    const today = await screen.findByRole("region", { name: "Hari ini" })
    await waitFor(() =>
      expect(today.textContent).toContain("Hari ini, Jum 18 Des")
    )
    expect(today.textContent).not.toContain("10 Des")
    expect(screen.getByText("14\u201320 Des")).toBeTruthy()
  })

  it("does not override explicit ?week= when correcting device clock", async () => {
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"))
    state.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return employeeSession()
      if (path === "/management/scheduling/me/changes") {
        return {
          requests: [],
          server_now: "2026-12-18T10:00:00Z",
          employee_id: 1,
        }
      }
      if (path.includes("week_start=2026-12-21")) {
        return makeWeek("2026-12-21", "2026-12-18T10:00:00Z")
      }
      if (path.includes("week_start=2026-12-07")) {
        return makeWeek("2026-12-07", "2026-12-18T10:00:00Z")
      }
      if (path.includes("week_start=2026-12-14")) {
        return makeWeek("2026-12-14", "2026-12-18T10:00:00Z", {
          "2026-12-18": {
            status: "scheduled",
            outlet: { id: 3, name: "Karangawen" },
            shift: MORNING_SHIFT,
            scheduled_start: "2026-12-18T01:00:00Z",
          },
        })
      }
      throw new Error(`Unexpected API ${path}`)
    })

    mount("/scheduling?week=2026-12-21")
    expect(
      await screen.findByText("Belum ada jadwal pada 21\u201327 Des.")
    ).toBeTruthy()
    const today = await screen.findByRole("region", { name: "Hari ini" })
    expect(today.textContent).toContain("Hari ini, Jum 18 Des")
  })

  it("advances Today at midnight in the schedule timezone using server offset", async () => {
    vi.useFakeTimers()
    // 23:59:59 Asia/Jakarta on Dec 18 = 16:59:59Z
    vi.setSystemTime(new Date("2026-12-18T16:59:59Z"))
    state.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return employeeSession()
      if (path === "/management/scheduling/me/changes") {
        return {
          requests: [],
          server_now: "2026-12-18T16:59:59Z",
          employee_id: 1,
        }
      }
      if (path.includes("week_start=2026-12-14")) {
        return makeWeek("2026-12-14", "2026-12-18T16:59:59Z", {
          "2026-12-18": {
            status: "scheduled",
            outlet: { id: 3, name: "Karangawen" },
            shift: MORNING_SHIFT,
            scheduled_start: "2026-12-18T01:00:00Z",
          },
          "2026-12-19": { status: "rest" },
        })
      }
      if (path.includes("week_start=2026-12-21")) {
        return makeWeek("2026-12-21", "2026-12-18T16:59:59Z")
      }
      throw new Error(`Unexpected API ${path}`)
    })

    mount("/scheduling")
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    const today = screen.getByRole("region", { name: "Hari ini" })
    expect(today.textContent).toContain("Hari ini, Jum 18 Des")

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500)
    })
    expect(today.textContent).toContain("Hari ini, Sab 19 Des")
    expect(today.textContent).toContain("Libur")
  })

  it("refreshes on focus only when data is older than 30 seconds", async () => {
    vi.setSystemTime(new Date("2026-12-18T10:00:00Z"))
    let weekCalls = 0
    state.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return employeeSession()
      if (path === "/management/scheduling/me/changes") {
        return {
          requests: [],
          server_now: "2026-12-18T10:00:00Z",
          employee_id: 1,
        }
      }
      if (path.includes("week_start=2026-12-14")) {
        weekCalls += 1
        return makeWeek("2026-12-14", "2026-12-18T10:00:00Z")
      }
      if (path.includes("week_start=2026-12-21")) {
        return makeWeek("2026-12-21", "2026-12-18T10:00:00Z")
      }
      throw new Error(`Unexpected API ${path}`)
    })

    mount("/scheduling")
    await screen.findByText("Belum ada jadwal minggu ini.")
    expect(weekCalls).toBe(1)

    // Focus after 10s: must NOT refetch
    vi.setSystemTime(new Date("2026-12-18T10:00:10Z"))
    fireEvent.focus(window)
    await act(async () => {
      await Promise.resolve()
    })
    expect(weekCalls).toBe(1)

    // Focus after 31s: MUST refetch
    vi.setSystemTime(new Date("2026-12-18T10:00:32Z"))
    fireEvent.focus(window)
    await waitFor(() => expect(weekCalls).toBe(2))
  })

  it("never shows out-of-order week responses under the selected range", async () => {
    vi.setSystemTime(new Date("2026-12-18T10:00:00Z"))
    let resolvePrev!: (v: unknown) => void
    const prevPromise = new Promise((r) => {
      resolvePrev = r
    })

    state.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return employeeSession()
      if (path === "/management/scheduling/me/changes") {
        return {
          requests: [],
          server_now: "2026-12-18T10:00:00Z",
          employee_id: 1,
        }
      }
      if (path.includes("week_start=2026-12-14")) {
        return makeWeek("2026-12-14", "2026-12-18T10:00:00Z", {
          "2026-12-18": {
            status: "scheduled",
            outlet: { id: 3, name: "Karangawen" },
            shift: MORNING_SHIFT,
            scheduled_start: "2026-12-18T01:00:00Z",
          },
        })
      }
      if (path.includes("week_start=2026-12-21")) {
        return makeWeek("2026-12-21", "2026-12-18T10:00:00Z", {
          "2026-12-22": {
            status: "scheduled",
            outlet: { id: 3, name: "Karangawen" },
            shift: { ...MORNING_SHIFT, name: "Shift Depan" },
            scheduled_start: "2026-12-22T01:00:00Z",
          },
        })
      }
      if (path.includes("week_start=2026-12-07")) {
        return prevPromise
      }
      throw new Error(`Unexpected API ${path}`)
    })

    mount("/scheduling")
    await screen.findByRole("region", { name: "Hari ini" })

    // Switch to previous week (slow), then immediately to current, then next week.
    fireEvent.click(screen.getByRole("button", { name: "Minggu sebelumnya" }))
    fireEvent.click(screen.getByRole("button", { name: "Minggu berikutnya" }))
    fireEvent.click(screen.getByRole("button", { name: "Minggu berikutnya" }))

    await screen.findByText("Shift Depan")

    // Now resolve the slow previous-week request; Shift Depan must stay, never replaced.
    await act(async () => {
      resolvePrev(
        makeWeek("2026-12-07", "2026-12-18T10:00:00Z", {
          "2026-12-08": {
            status: "scheduled",
            outlet: { id: 3, name: "Karangawen" },
            shift: { ...MORNING_SHIFT, name: "Shift Lama" },
            scheduled_start: "2026-12-08T01:00:00Z",
          },
        })
      )
    })

    expect(screen.getByText("Shift Depan")).toBeTruthy()
    expect(screen.queryByText("Shift Lama")).toBeNull()
  })

  it("renders overnight shifts, ignores policy_missing without shift, flags it with shift, and flags missing dates", async () => {
    vi.setSystemTime(new Date("2026-12-18T10:00:00Z"))
    state.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return employeeSession()
      if (path === "/management/scheduling/me/changes") {
        return {
          requests: [],
          server_now: "2026-12-18T10:00:00Z",
          employee_id: 1,
        }
      }
      if (path.includes("week_start=2026-12-14")) {
        const week = makeWeek("2026-12-14", "2026-12-18T10:00:00Z", {
          "2026-12-14": { conflicts: ["attendance_policy_missing"] },
          "2026-12-15": {
            status: "scheduled",
            outlet: { id: 3, name: "Karangawen" },
            shift: MORNING_SHIFT,
            conflicts: ["attendance_policy_missing"],
          },
          "2026-12-19": {
            status: "scheduled",
            outlet: { id: 3, name: "Karangawen" },
            shift: NIGHT_SHIFT,
            scheduled_start: "2026-12-19T15:00:00Z",
          },
        })
        // Remove Sunday (2026-12-20) to simulate missing date
        week.days = week.days.filter((d) => d.work_date !== "2026-12-20")
        return week
      }
      if (path.includes("week_start=2026-12-21")) {
        return makeWeek("2026-12-21", "2026-12-18T10:00:00Z")
      }
      throw new Error(`Unexpected API ${path}`)
    })

    mount("/scheduling")
    const items = await screen.findAllByRole("listitem")
    // Mon (Dec 14): policy_missing without shift -> Belum ada jadwal
    expect(items[0].textContent).toContain("Belum ada jadwal")
    // Tue (Dec 15): policy_missing WITH shift -> Jadwal bermasalah
    expect(items[1].textContent).toContain(
      "Jadwal bermasalah. Tanya pengelola."
    )
    // Sat (Dec 19): overnight shift -> 22.00–06.00 + selesai Min
    expect(items[5].textContent).toContain("22.00\u201306.00")
    expect(items[5].textContent).toContain("selesai Min")
    // Sun (Dec 20): missing date -> Jadwal bermasalah
    expect(items[6].textContent).toContain(
      "Jadwal bermasalah. Tanya pengelola."
    )
  })

  it("handles swap line variants (recipient, replacement, requester, expired, several, 403) and swap button eligibility", async () => {
    vi.setSystemTime(new Date("2026-12-18T10:00:00Z"))
    const serverNow = "2026-12-18T10:00:00Z"
    let changesResponse: unknown = {
      employee_id: 1,
      server_now: serverNow,
      requests: [
        {
          id: 1,
          kind: "swap",
          status: "pending",
          requester_id: 2,
          recipient_id: 1,
          requester_name: "Rina",
          recipient_name: "Budi",
          outlet_name: "Karangawen",
          source_date: "2026-12-19",
          target_date: "2026-12-20",
          source_shift: MORNING_SHIFT,
          target_shift: MORNING_SHIFT,
          reason: "Urusan keluarga",
          expires_at: "2026-12-19T00:00:00Z",
        },
        // Outgoing request (requester is 1) must NOT show in swap line
        {
          id: 2,
          kind: "replacement",
          status: "pending",
          requester_id: 1,
          recipient_id: 3,
          requester_name: "Budi",
          recipient_name: "Sari",
          outlet_name: "Karangawen",
          source_date: "2026-12-20",
          target_date: null,
          source_shift: MORNING_SHIFT,
          target_shift: null,
          reason: "Sakit",
          expires_at: "2026-12-19T00:00:00Z",
        },
        // Expired incoming request must NOT count
        {
          id: 3,
          kind: "replacement",
          status: "pending",
          requester_id: 4,
          recipient_id: 1,
          requester_name: "Andi",
          recipient_name: "Budi",
          outlet_name: "Karangawen",
          source_date: "2026-12-19",
          target_date: null,
          source_shift: MORNING_SHIFT,
          target_shift: null,
          reason: "Keperluan",
          expires_at: "2026-12-18T09:00:00Z",
        },
      ],
    }

    state.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return employeeSession()
      if (path === "/management/scheduling/me/changes") {
        if (changesResponse instanceof Error) throw changesResponse
        return changesResponse
      }
      if (path.includes("week_start=2026-12-14")) {
        return makeWeek("2026-12-14", serverNow, {
          "2026-12-19": {
            status: "scheduled",
            outlet: { id: 3, name: "Karangawen" },
            shift: MORNING_SHIFT,
            scheduled_start: "2026-12-19T01:00:00Z",
            provenance: { source: "published_roster", entry_id: 10 },
          },
        })
      }
      if (path.includes("week_start=2026-12-21")) {
        return makeWeek("2026-12-21", serverNow)
      }
      throw new Error(`Unexpected API ${path}`)
    })

    const first = mount("/scheduling")
    expect(
      await screen.findByText("Rina minta tukar shift Sab 19 Des")
    ).toBeTruthy()
    expect(
      screen.getByRole("link", { name: "Jawab" }).getAttribute("href")
    ).toBe("/requests")
    const swapLink = screen.getByRole("link", { name: "Tukar shift" })
    expect(swapLink.getAttribute("href")).toBe(
      "/requests?buat=tukar&week=2026-12-14"
    )
    first.unmount()
    first.history.destroy()

    // Several incoming pending requests -> count summary
    resetEmployeeCache()
    resetSwrCache()
    changesResponse = {
      employee_id: 1,
      server_now: serverNow,
      requests: [
        {
          id: 1,
          kind: "replacement",
          status: "pending",
          requester_id: 2,
          recipient_id: 1,
          requester_name: "Rina",
          recipient_name: "Budi",
          outlet_name: "Karangawen",
          source_date: "2026-12-19",
          target_date: null,
          source_shift: MORNING_SHIFT,
          target_shift: null,
          reason: "A",
          expires_at: "2026-12-19T00:00:00Z",
        },
        {
          id: 2,
          kind: "swap",
          status: "pending",
          requester_id: 3,
          recipient_id: 1,
          requester_name: "Sari",
          recipient_name: "Budi",
          outlet_name: "Karangawen",
          source_date: "2026-12-20",
          target_date: "2026-12-21",
          source_shift: MORNING_SHIFT,
          target_shift: MORNING_SHIFT,
          reason: "B",
          expires_at: "2026-12-19T00:00:00Z",
        },
      ],
    }
    const second = mount("/scheduling")
    expect(
      await screen.findByText("2 permintaan tukar shift menunggu jawaban Anda")
    ).toBeTruthy()
    second.unmount()
    second.history.destroy()

    // me/changes 403 -> hides swap line AND swap button, schedule still renders
    resetEmployeeCache()
    resetSwrCache()
    const { ApiError } = await import("@/lib/api")
    changesResponse = new ApiError("Forbidden", 403)
    const third = mount("/scheduling")
    await screen.findByRole("region", { name: "Hari ini" })
    expect(screen.queryByRole("link", { name: "Jawab" })).toBeNull()
    expect(screen.queryByRole("link", { name: "Tukar shift" })).toBeNull()
    third.unmount()
    third.history.destroy()
  })

  it("handles failed refresh with stale data, initial failure, and 403 without retry button", async () => {
    vi.setSystemTime(new Date("2026-12-18T10:00:00Z"))
    let failWeek = false
    let forbidWeek = false

    state.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return employeeSession()
      if (path === "/management/scheduling/me/changes") {
        return {
          requests: [],
          server_now: "2026-12-18T10:00:00Z",
          employee_id: 1,
        }
      }
      if (path.includes("week_start=2026-12-14")) {
        if (forbidWeek) {
          const { ApiError } = await import("@/lib/api")
          throw new ApiError(
            "Akun ini tidak terhubung ke identitas karyawan.",
            403
          )
        }
        if (failWeek) throw new Error("Network error")
        return makeWeek("2026-12-14", "2026-12-18T10:00:00Z", {
          "2026-12-18": {
            status: "scheduled",
            outlet: { id: 3, name: "Karangawen" },
            shift: MORNING_SHIFT,
          },
        })
      }
      if (path.includes("week_start=2026-12-21")) {
        return makeWeek("2026-12-21", "2026-12-18T10:00:00Z")
      }
      throw new Error(`Unexpected API ${path}`)
    })

    const first = mount("/scheduling")
    await screen.findByRole("region", { name: "Hari ini" })

    // Stale refresh failure: keeps old data and shows "Jadwal belum diperbarui." + "Coba lagi"
    failWeek = true
    vi.setSystemTime(new Date("2026-12-18T10:01:00Z"))
    fireEvent.focus(window)
    expect(await screen.findByText("Jadwal belum diperbarui.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Coba lagi" })).toBeTruthy()
    expect(screen.getByRole("region", { name: "Hari ini" })).toBeTruthy()
    first.unmount()
    first.history.destroy()

    // Initial failure without data: "Jadwal belum dapat dimuat." + "Coba lagi"
    resetEmployeeCache()
    resetSwrCache()
    const second = mount("/scheduling")
    expect(await screen.findByText("Jadwal belum dapat dimuat.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Coba lagi" })).toBeTruthy()
    second.unmount()
    second.history.destroy()

    // 403 from me/week: one-sentence message, NO retry button
    resetEmployeeCache()
    resetSwrCache()
    failWeek = false
    forbidWeek = true
    const third = mount("/scheduling")
    expect(
      await screen.findByText(
        "Akun Anda belum terhubung ke data karyawan. Hubungi pengelola."
      )
    ).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull()
    third.unmount()
    third.history.destroy()
  })

  it("isolates cached schedule data across account switches", async () => {
    vi.setSystemTime(new Date("2026-12-18T10:00:00Z"))
    let activeUser = 1
    state.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me")
        return employeeSession(activeUser, activeUser, activeUser * 10)
      if (path === "/management/scheduling/me/changes") {
        return {
          requests: [],
          server_now: "2026-12-18T10:00:00Z",
          employee_id: activeUser,
        }
      }
      if (path.includes("week_start=2026-12-14")) {
        return makeWeek("2026-12-14", "2026-12-18T10:00:00Z", {
          "2026-12-18": {
            status: "scheduled",
            outlet: { id: activeUser, name: `Outlet ${activeUser}` },
            shift: { ...MORNING_SHIFT, name: `Shift Akun ${activeUser}` },
            scheduled_start: "2026-12-18T01:00:00Z",
            scheduled_end: "2026-12-18T09:00:00Z",
          },
        })
      }
      if (path.includes("week_start=2026-12-21")) {
        return makeWeek("2026-12-21", "2026-12-18T10:00:00Z")
      }
      throw new Error(`Unexpected API ${path}`)
    })

    const first = mount("/scheduling")
    await screen.findByText("Shift Akun 1 \u00b7 Outlet 1")
    first.unmount()
    first.history.destroy()

    // Switch account: resetEmployeeCache simulates logging into account 2
    resetEmployeeCache()
    activeUser = 2
    const second = mount("/scheduling")
    await screen.findByText("Shift Akun 2 \u00b7 Outlet 2")
    expect(screen.queryByText("Shift Akun 1 \u00b7 Outlet 1")).toBeNull()
    second.unmount()
    second.history.destroy()
  })
})

describe("server clock and week in the URL", () => {
  const shift = {
    status: "scheduled",
    shift: MORNING_SHIFT,
    scheduled_start: "2026-12-18T01:00:00Z",
    scheduled_end: "2026-12-18T09:00:00Z",
    provenance: { source: "published_roster", entry_id: 7 },
  }

  function mockWeeks(changes: () => Record<string, unknown>) {
    state.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return employeeSession()
      if (path === "/management/scheduling/me/changes") return changes()
      const monday = path.split("week_start=")[1]
      return makeWeek(monday, new Date(Date.now()).toISOString(), {
        "2026-12-18": shift,
      })
    })
  }

  it("keeps today's date when only old cached data is available on a revisit", async () => {
    vi.setSystemTime(new Date("2026-12-18T16:00:00Z"))
    mockWeeks(() => ({ requests: [], employee_id: 1 }))
    const first = mount()
    await screen.findByText("Hari ini, Jum 18 Des")
    first.unmount()

    // Two hours later it is already Saturday in Jakarta, and the refresh fails.
    vi.setSystemTime(new Date("2026-12-18T18:00:00Z"))
    state.apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return employeeSession()
      throw new Error("offline")
    })
    mount()
    await screen.findByText("Hari ini, Sab 19 Des")
    await screen.findByText("Jadwal belum diperbarui.")
    expect(screen.queryByText("Hari ini, Jum 18 Des")).toBeNull()
  })

  it("keeps the chosen week in the URL and clears it for the current week", async () => {
    vi.setSystemTime(new Date("2026-12-18T03:00:00Z"))
    mockWeeks(() => ({ requests: [], employee_id: 1 }))
    const { router, history } = mount()
    await screen.findByText("Hari ini, Jum 18 Des")
    const entries = history.length
    fireEvent.click(screen.getByRole("button", { name: "Minggu berikutnya" }))
    await screen.findByText(/Belum ada jadwal pada/)
    expect(router.state.location.search).toEqual({ week: "2026-12-21" })
    fireEvent.click(screen.getByRole("button", { name: "Minggu ini" }))
    await waitFor(() => expect(router.state.location.search).toEqual({}))
    expect(history.length).toBe(entries)
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Minggu sebelumnya" })
    )
  })

  it("removes the swap line when the request expires while the page is open", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date("2026-12-18T03:00:00Z"))
    mockWeeks(() => ({
      employee_id: 1,
      server_now: new Date(Date.now()).toISOString(),
      requests: [
        {
          id: 1,
          kind: "swap",
          status: "pending",
          requester_id: 2,
          requester_name: "Rina",
          recipient_id: 1,
          source_date: "2026-12-19",
          expires_at: "2026-12-18T03:10:00Z",
        },
      ],
    }))
    mount()
    await screen.findByText("Rina minta tukar shift Sab 19 Des")
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000 + 1_000)
    })
    expect(screen.queryByText("Rina minta tukar shift Sab 19 Des")).toBeNull()
  })
})

it.each([
  ["Pagi 08:00\u201316:00", "Pagi"],
  ["Malam (22.00-06.00)", "Malam"],
  ["08:00\u201316:00", ""],
  ["Shift 2", "Shift 2"],
  [null, ""],
])("shows shift name %s without repeated hours", (name, expected) => {
  expect(shiftDisplayName(name)).toBe(expected)
})
