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
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { resetEmployeeCache } from "@/components/employee/employee-session-store"
import { resetSwrCache } from "@/lib/backoffice/swr-cache"
import { schedulingSearch } from "@/lib/scheduling-search"

const { apiRequest } = vi.hoisted(() => ({ apiRequest: vi.fn() }))
vi.mock("@/lib/api", () => ({
  apiRequest,
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      readonly status: number,
      readonly code?: string
    ) {
      super(message)
    }
  },
}))

import { SchedulingPage } from "./-employee-schedule/-page"

let employee = false
let serverTime = "2026-11-11T12:00:00Z"
let duplicateToday = false
let noScheduleWeek = false
let scheduledWeek = false

function personalWeek(week: string) {
  const start = new Date(`${week}T12:00:00Z`)
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start)
    date.setUTCDate(date.getUTCDate() + index)
    const workDate = date.toISOString().slice(0, 10)
    const weekday = date.getUTCDay()
    const day = {
      employee_id: 1,
      tenant_id: 1,
      work_date: workDate,
      status: "unscheduled" as const,
      outlet: null,
      timezone: "Asia/Jakarta",
      shift: null,
      scheduled_start: null,
      scheduled_end: null,
      policy: {
        tenant_version_id: null,
        outlet_version_id: null,
        effective: null,
      },
      provenance: {
        source: "none",
        schedule_rule_id: null,
        exception_id: null,
      },
      holiday_references: [],
      outlet_operating: null,
      conflicts: [] as string[],
    }
    if (noScheduleWeek) return day
    if (scheduledWeek && weekday === 3) {
      return {
        ...day,
        status: "scheduled" as const,
        outlet: { id: 1, name: "Outlet QA 1" },
        shift: {
          template_id: 1,
          version_id: 1,
          revision: 1,
          name: "Shift pagi",
          start_time: "09:00",
          end_time: "17:00",
          crosses_midnight: false,
        },
        scheduled_start: `${workDate}T02:00:00Z`,
        scheduled_end: `${workDate}T10:00:00Z`,
        conflicts: [],
      }
    }
    if (weekday === 1) return { ...day, status: "rest" as const }
    if (weekday === 2) {
      return {
        ...day,
        conflicts: ["attendance_policy_missing"],
      }
    }
    if (weekday === 4) {
      return {
        ...day,
        conflicts: ["outlet_closed"],
      }
    }
    return day
  })
  return { week_start: week, server_time: serverTime, days }
}

function mount(url = "/scheduling?outletId=2&week=2026-11-09") {
  const root = createRootRoute({ component: Outlet })
  const route = createRoute({
    getParentRoute: () => root,
    path: "/scheduling",
    validateSearch: schedulingSearch,
    component: SchedulingPage,
  })
  const outletRoute = createRoute({
    getParentRoute: () => root,
    path: "/outlet",
    component: () => <p>Halaman Outlet</p>,
  })
  const jadwalRoute = createRoute({
    getParentRoute: () => root,
    path: "/jadwal",
    component: () => <p>Halaman Jadwal</p>,
  })
  const requestsRoute = createRoute({
    getParentRoute: () => root,
    path: "/requests",
    component: () => <p>Halaman Permintaan</p>,
  })
  const history = createMemoryHistory({ initialEntries: [url] })
  const router = createRouter({
    routeTree: root.addChildren([
      route,
      outletRoute,
      jadwalRoute,
      requestsRoute,
    ]),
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
  employee = false
  serverTime = "2026-11-11T12:00:00Z"
  duplicateToday = false
  noScheduleWeek = false
  scheduledWeek = false
  apiRequest.mockImplementation(async (path: string) => {
    if (path === "/auth/me") {
      return {
        user: { id: 1, name: employee ? "Employee QA" : "Supervisor QA" },
        features: { kiosk_enabled: false },
        active_membership: {
          id: 10,
          roles: [employee ? "employee" : "supervisor"],
          tenant: { id: 1, name: "Organisasi QA" },
        },
      }
    }
    if (path === "/management/scheduling/me/changes") {
      return { requests: [], server_now: serverTime, employee_id: 1 }
    }
    if (path.includes("/me/week")) {
      const week = new URLSearchParams(path.split("?")[1]).get("week_start")
      if (!week) throw new Error("Missing personal week start")
      const response = personalWeek(week)
      if (duplicateToday && week === "2026-11-09") {
        const today = response.days.find(
          (day) => day.work_date === "2026-11-11"
        )
        if (today) response.days.push({ ...today })
      }
      return response
    }
    throw new Error(`Unexpected API ${path}`)
  })
})

afterEach(() => {
  vi.useRealTimers()
  cleanup()
  vi.unstubAllGlobals()
})

it("redirects managers on /scheduling to /jadwal with replace and preserves query params without schedule requests", async () => {
  employee = false
  const { history, router } = mount("/scheduling?outletId=2&week=2026-11-09")
  await screen.findByText("Halaman Jadwal")
  expect(history.location.pathname).toBe("/jadwal")
  expect(router.state.location.search).toMatchObject({
    outlet: 2,
    week: "2026-11-09",
  })
  expect(history.length).toBe(1)
  expect(
    apiRequest.mock.calls.some(([path]) =>
      path.includes("/management/scheduling")
    )
  ).toBe(false)
})

it("opens the notified week for Employee without calling context or attendance/me", async () => {
  employee = true
  mount()
  await waitFor(() =>
    expect(
      apiRequest.mock.calls.some(([path]) =>
        path.includes("/me/week?week_start=2026-11-09")
      )
    ).toBe(true)
  )
  expect(
    apiRequest.mock.calls.some(([path]) => path.includes("/context"))
  ).toBe(false)
  expect(
    apiRequest.mock.calls.some(([path]) => path.includes("/attendance/me"))
  ).toBe(false)
  const today = await screen.findByRole("region", { name: "Hari ini" })
  expect(today.textContent).toContain("Hari ini, Rab 11 Nov")
  expect(today.textContent).toContain("Belum ada jadwal")
})

it("hides today block, rows, and swap button when all seven days are unscheduled", async () => {
  employee = true
  noScheduleWeek = true
  vi.setSystemTime(new Date("2026-11-11T12:00:00Z"))
  mount("/scheduling")

  expect(await screen.findByText("Belum ada jadwal minggu ini.")).toBeTruthy()
  expect(screen.getByText("Absen tetap bisa dicatat.")).toBeTruthy()
  expect(screen.queryByRole("region", { name: "Hari ini" })).toBeNull()
  expect(screen.queryByRole("list")).toBeNull()
  expect(screen.queryByRole("link", { name: "Tukar shift" })).toBeNull()
  expect(screen.getByRole("button", { name: "Minggu sebelumnya" })).toBeTruthy()
  expect(screen.getByRole("button", { name: "Minggu berikutnya" })).toBeTruthy()
})

it("renders the normal personal schedule with today's shift and non-button semantic weekly rows", async () => {
  employee = true
  scheduledWeek = true
  vi.setSystemTime(new Date("2026-11-11T12:00:00Z"))
  mount("/scheduling")

  const today = await screen.findByRole("region", { name: "Hari ini" })
  await waitFor(() => expect(today.textContent).toContain("Shift pagi"))
  expect(today.textContent).toContain("09.00\u201317.00")
  expect(today.textContent).toContain("Outlet QA 1")

  const list = screen.getByRole("list")
  const items = list.querySelectorAll("li")
  expect(items).toHaveLength(7)
  expect(list.querySelectorAll("button")).toHaveLength(0)
  const todayItem = Array.from(items).find(
    (li) => li.getAttribute("aria-current") === "date"
  )
  expect(todayItem?.textContent).toContain("Hari ini")
  expect(todayItem?.textContent).toContain("Shift pagi")
  expect(todayItem?.textContent).not.toContain("Outlet QA 1")
})

it("keeps server Today visible while browsing another week and distinguishes rest from conflicts", async () => {
  employee = true
  vi.setSystemTime(new Date("2026-11-11T12:00:00Z"))
  const { router } = mount("/scheduling")

  const previous = await screen.findByRole("button", {
    name: "Minggu sebelumnya",
  })
  fireEvent.click(previous)

  await waitFor(() =>
    expect(apiRequest).toHaveBeenCalledWith(
      "/management/scheduling/me/week?week_start=2026-11-02",
      expect.any(Object)
    )
  )
  expect(router.state.location.pathname).toBe("/scheduling")
  const today = screen.getByRole("region", { name: "Hari ini" })
  expect(today.textContent).toContain("Hari ini, Rab 11 Nov")

  const weekRegion = screen.getByRole("region", { name: "2\u20138 Nov" })
  expect(weekRegion.textContent).toContain("Libur")
  expect(weekRegion.textContent).toContain("Belum ada jadwal")
  expect(weekRegion.textContent).toContain("Outlet tutup. Tanya pengelola.")
  expect(screen.getByRole("button", { name: "Minggu ini" })).toBeTruthy()

  // Advance >30s so focus triggers a stale refresh and updates Today.
  serverTime = "2026-11-16T00:01:00Z"
  vi.setSystemTime(new Date(Date.now() + 31_000))
  fireEvent.focus(window)
  await waitFor(() =>
    expect(today.textContent).toContain("Hari ini, Sen 16 Nov")
  )
})

it("does not choose the first of duplicate Today schedule rows", async () => {
  employee = true
  duplicateToday = true
  vi.setSystemTime(new Date("2026-11-11T12:00:00Z"))
  mount("/scheduling")

  const today = await screen.findByRole("region", { name: "Hari ini" })
  await waitFor(() =>
    expect(today.textContent).toContain("Jadwal bermasalah. Tanya pengelola.")
  )
  expect(today.textContent).not.toContain("Belum ada jadwal")
  const todayRow = screen
    .getAllByRole("listitem")
    .find((li) => li.getAttribute("aria-current") === "date")
  expect(todayRow?.textContent).toContain("Jadwal bermasalah. Tanya pengelola.")
})

it("uses a newly verified server date after returning to the page", async () => {
  employee = true
  serverTime = "2026-11-08T13:37:31Z"
  vi.setSystemTime(new Date("2026-11-08T13:37:31Z"))
  mount("/scheduling")

  const today = await screen.findByRole("region", { name: "Hari ini" })
  await waitFor(() =>
    expect(today.textContent).toContain("Hari ini, Min 8 Nov")
  )
  expect(apiRequest).toHaveBeenCalledWith(
    "/management/scheduling/me/week?week_start=2026-11-02",
    expect.any(Object)
  )

  serverTime = "2026-11-09T00:01:00Z"
  vi.setSystemTime(new Date(Date.now() + 31_000))
  fireEvent.focus(window)

  await waitFor(() =>
    expect(today.textContent).toContain("Hari ini, Sen 9 Nov")
  )
  await waitFor(() =>
    expect(
      apiRequest.mock.calls.some(([path]) =>
        path.includes("/me/week?week_start=2026-11-09")
      )
    ).toBe(true)
  )
})

it.each([
  "2026-11-10",
  "2026-02-30",
  "bad",
  "2026-11-09T00:00:00Z",
])("rejects invalid/non-Monday week %s", (week) => {
  expect(schedulingSearch({ week }).week).toBeUndefined()
})

it("redirects /scheduling#kebijakan to /outlet with replace even for manager role", async () => {
  employee = false
  const { history } = mount("/scheduling#kebijakan")
  await screen.findByText("Halaman Outlet")
  expect(history.location.pathname).toBe("/outlet")
  expect(history.length).toBe(1)
})
