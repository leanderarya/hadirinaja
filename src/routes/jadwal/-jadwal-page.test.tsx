// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { apiRequest, logout } = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  logout: vi.fn().mockResolvedValue(undefined),
}))

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiRequest,
}))
vi.mock("@/components/management-sidebar", () => ({
  useLogout: () => ({ busy: false, error: "", logout }),
}))

import { BackofficePage } from "@/components/backoffice/backoffice-page"
import { clearBackofficeSessionStore } from "@/components/backoffice/backoffice-session"
import { ApiError } from "@/lib/api"
import { resetSwrCache } from "@/lib/backoffice/swr-cache"
import { JADWAL_OUTLET_STORAGE_KEY, weekDates } from "./-adapter"
import { JadwalPage, JadwalPageBody } from "./-page"
import type {
  PlannerWeek,
  SchedulingContext,
  SchedulingHealth,
  ShiftTemplate,
} from "./-types"

const WEEK = "2026-12-21"
const NEXT_WEEK = "2026-12-28"
const DATES = weekDates(WEEK)

const SHIFTS: ShiftTemplate[] = [
  {
    id: 10,
    name: "Pagi",
    archived_at: null,
    versions: [
      {
        id: 101,
        revision: 1,
        start_time: "08:00:00",
        end_time: "16:00:00",
        crosses_midnight: false,
        effective_from: "2026-12-01",
      },
    ],
  },
  {
    id: 20,
    name: "Siang",
    archived_at: null,
    versions: [
      {
        id: 201,
        revision: 1,
        start_time: "13:00:00",
        end_time: "21:00:00",
        crosses_midnight: false,
        effective_from: "2026-12-01",
      },
    ],
  },
]

function makeContext(
  overrides: Partial<SchedulingContext> = {}
): SchedulingContext {
  return {
    tenant: { id: 1, name: "Cepat Kopi" },
    user: { id: 1, name: "Sari Pemilik" },
    roles: ["owner"],
    capabilities: {
      manage_templates: true,
      manage_schedules: true,
      manage_policies: true,
      manage_calendars: true,
      read_personal_schedule: false,
    },
    employee_id: null,
    business_units: [{ id: 1, name: "Unit 1" }],
    outlets: [
      { id: 1, name: "Cepat Kopi Sudirman", business_unit_id: 1 },
      { id: 2, name: "Cepat Kopi Kemang", business_unit_id: 1 },
    ],
    employees: [
      { id: 11, name: "Rina" },
      { id: 12, name: "Budi" },
    ],
    shift_templates: SHIFTS,
    ...overrides,
  }
}

function makeWeek(overrides: Partial<PlannerWeek> = {}): PlannerWeek {
  const outletId = overrides.outlet?.id ?? 1
  return {
    week_start: WEEK,
    version: 1,
    outlet: {
      id: outletId,
      name: outletId === 2 ? "Cepat Kopi Kemang" : "Cepat Kopi Sudirman",
      weekly_planner_start_on: "2026-12-14",
      min_staff: {
        "1": 2,
        "2": 2,
        "3": 2,
        "4": 2,
        "5": 2,
        "6": 1,
        "7": null,
      },
    },
    employees: [
      { id: 11, name: "Rina", assigned_dates: DATES },
      { id: 12, name: "Budi", assigned_dates: DATES.slice(0, 5) },
    ],
    draft: null,
    published: {
      revision_id: 50,
      entries: [
        {
          employee_id: 11,
          work_date: "2026-12-21",
          status: "work",
          shift_template_version_id: 101,
        },
        {
          employee_id: 12,
          work_date: "2026-12-21",
          status: "work",
          shift_template_version_id: 201,
        },
      ],
      publication_warnings: [],
    },
    staffing_report: {
      enabled: true,
      days: DATES.map((date) => ({
        work_date: date,
        target: date === "2026-12-27" ? null : date === "2026-12-26" ? 1 : 2,
        count: date === "2026-12-21" ? 2 : 0,
      })),
      deficits: [],
      conflicts: [],
      checksum: null,
    },
    published_weeks: [{ week_start: "2026-12-14", published_revision_id: 40 }],
    ...overrides,
  }
}

function makeCalendar(outletId: number, weekStart: string) {
  const days = weekDates(weekStart)
  return {
    outlet: {
      id: outletId,
      name: outletId === 2 ? "Cepat Kopi Kemang" : "Cepat Kopi Sudirman",
    },
    days: days.map((date, idx) => ({
      date,
      timezone: "Asia/Jakarta",
      status: idx === 6 ? ("closed" as const) : ("open" as const),
      holiday_references:
        idx === 4
          ? [{ id: 1, name: "Hari Raya Natal", region: "Nasional" }]
          : [],
      exception: null,
    })),
    versions: [
      {
        id: 1,
        effective_from: "2026-12-01",
        timezone: "Asia/Jakarta",
        operating_weekdays: [1, 2, 3, 4, 5, 6],
        reason: null,
      },
    ],
  }
}

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: width,
  })
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches:
      (query.includes("max-width: 767px") && width < 768) ||
      (query.includes("max-width: 1023px") && width < 1024),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    onchange: null,
    dispatchEvent: vi.fn(),
  }))
}

type MockControl = {
  role: "owner" | "supervisor"
  weekHandler?: (outletId: number, weekStart: string) => PlannerWeek
  shifts?: ShiftTemplate[]
  draftHandler?: (
    path: string,
    init?: { method?: string; body?: unknown; headers?: Record<string, string> }
  ) => PlannerWeek | Promise<PlannerWeek>
  publishHandler?: (
    path: string,
    init?: { method?: string; body?: unknown; headers?: Record<string, string> }
  ) => PlannerWeek | Promise<PlannerWeek>
  copyHandler?: () => PlannerWeek | Promise<PlannerWeek>
  healthHandler?: () => SchedulingHealth
}

function installApiMock(ctrl: MockControl) {
  apiRequest.mockImplementation(
    async (
      path: string,
      init?: {
        method?: string
        body?: unknown
        headers?: Record<string, string>
      }
    ) => {
      if (path === "/auth/me") {
        return {
          user: { id: 1, name: ctrl.role === "owner" ? "Sari" : "Adi" },
          features: { kiosk_enabled: false },
          memberships: [],
          active_membership: {
            id: 3,
            tenant: { id: 1, name: "Cepat Kopi" },
            roles: [ctrl.role],
          },
        }
      }
      if (path === "/management/approvals") {
        return { pending_count: 0, requests: [] }
      }
      if (path === "/management/scheduling/context") {
        return makeContext({
          roles: [ctrl.role],
          capabilities: {
            manage_templates: ctrl.role === "owner",
            manage_schedules: true,
            manage_policies: ctrl.role === "owner",
            manage_calendars: ctrl.role === "owner",
            read_personal_schedule: false,
          },
          shift_templates: ctrl.shifts ?? SHIFTS,
        })
      }
      if (path === "/management/scheduling/health") {
        if (ctrl.healthHandler) return ctrl.healthHandler()
        return {
          generated_at: "2026-12-21T02:00:00Z",
          timezone: "Asia/Jakarta",
          outlets: [],
        }
      }
      if (path.startsWith("/management/scheduling/shifts")) {
        return { shift_templates: ctrl.shifts ?? SHIFTS }
      }
      if (path.startsWith("/management/scheduling/holidays")) {
        return { holidays: [] }
      }
      if (path.startsWith("/management/scheduling/calendar?")) {
        const params = new URLSearchParams(path.split("?")[1])
        return makeCalendar(
          Number(params.get("outlet_id") ?? "1"),
          params.get("start_date") ?? WEEK
        )
      }
      const draftMatch = path.match(
        /\/management\/scheduling\/planner\/outlets\/(\d+)\/weeks\/([^/]+)\/draft$/
      )
      if (draftMatch && init?.method === "PUT") {
        if (ctrl.draftHandler) return ctrl.draftHandler(path, init)
        const oid = Number(draftMatch[1])
        const ws = draftMatch[2]
        const body = init.body as { entries: PlannerWeek["employees"] }
        return makeWeek({
          outlet: {
            id: oid,
            name: oid === 2 ? "Cepat Kopi Kemang" : "Cepat Kopi Sudirman",
            weekly_planner_start_on: "2026-12-14",
            min_staff: null,
          },
          week_start: ws,
          version: 2,
          draft: {
            revision_id: 77,
            entries: (
              body as unknown as {
                entries: NonNullable<PlannerWeek["draft"]>["entries"]
              }
            ).entries,
            publication_warnings: [],
          },
        })
      }
      const copyMatch = path.match(
        /\/management\/scheduling\/planner\/outlets\/(\d+)\/weeks\/([^/]+)\/copy$/
      )
      if (copyMatch && init?.method === "POST") {
        if (ctrl.copyHandler) return ctrl.copyHandler()
        return makeWeek({ version: 2 })
      }
      const pubMatch = path.match(
        /\/management\/scheduling\/planner\/outlets\/(\d+)\/weeks\/([^/]+)\/publish$/
      )
      if (pubMatch && init?.method === "POST") {
        if (ctrl.publishHandler) return ctrl.publishHandler(path, init)
        return makeWeek({ version: 3, draft: null })
      }
      const weekMatch = path.match(
        /\/management\/scheduling\/planner\/outlets\/(\d+)\/weeks\/([^/]+)$/
      )
      if (weekMatch) {
        const oid = Number(weekMatch[1])
        const ws = weekMatch[2]
        return ctrl.weekHandler
          ? ctrl.weekHandler(oid, ws)
          : makeWeek({
              outlet: {
                ...makeWeek().outlet,
                id: oid,
                name: oid === 2 ? "Cepat Kopi Kemang" : "Cepat Kopi Sudirman",
              },
              week_start: ws,
            })
      }
      throw new Error(`Unexpected API call: ${path}`)
    }
  )
}

async function pickFromPopover(label: RegExp) {
  await waitFor(() => {
    expect(document.querySelector('[data-slot="popover-content"]')).toBeTruthy()
  })
  const popover = document.querySelector(
    '[data-slot="popover-content"]'
  ) as HTMLElement
  fireEvent.click(within(popover).getByRole("button", { name: label }))
}

function TestBodyWrapper({
  search = { week: WEEK },
  onSearchChange,
}: {
  search?: { outlet?: number; week?: string }
  onSearchChange?: (next: { outlet?: number; week?: string }) => void
}) {
  return (
    <BackofficePage activeRoute="jadwal" title="Jadwal">
      <JadwalPageBody
        autosaveDelayMs={15}
        onSearchChange={onSearchChange}
        search={search}
      />
    </BackofficePage>
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date("2026-12-21T02:00:00Z")) // 09:00 WIB Monday 2026-12-21
  clearBackofficeSessionStore()
  resetSwrCache()
  apiRequest.mockReset()
  window.localStorage.clear()
  setViewportWidth(1280)
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    value: true,
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe("Jadwal page integration", () => {
  it("renders nav item Jadwal right after Hari ini, remembers outlet in localStorage, and lets ?outlet= override it", async () => {
    window.localStorage.setItem(JADWAL_OUTLET_STORAGE_KEY, "1")
    installApiMock({ role: "owner" })

    render(<JadwalPage search={{ outlet: 2, week: WEEK }} />)

    const nav = await screen.findByRole("navigation", {
      name: "Navigasi Backoffice",
    })
    const absenLabels = within(nav)
      .getAllByRole("link")
      .map((link) => link.textContent?.trim())
    expect(absenLabels.slice(0, 4)).toEqual([
      "Hari ini",
      "Jadwal",
      "Perlu ditindak",
      "Rekap",
    ])

    await screen.findByRole("table", {
      name: "Jadwal mingguan Cepat Kopi Kemang",
    })
    expect(screen.getByLabelText("Outlet").textContent).toContain(
      "Cepat Kopi Kemang"
    )
    expect(window.localStorage.getItem(JADWAL_OUTLET_STORAGE_KEY)).toBe("2")
    expect(screen.getByText("21–27 Des")).toBeTruthy()
  })

  it("enforces locked started cells with Sudah berjalan tooltip, disabled unassigned cells, closed/holiday headers, and Shift+click fill with fresh Idempotency-Key", async () => {
    const draftCalls: Array<{
      body: Record<string, unknown>
      key: string | undefined
    }> = []
    let version = 1
    installApiMock({
      role: "owner",
      draftHandler: (_path, init) => {
        version += 1
        draftCalls.push({
          body: init?.body as Record<string, unknown>,
          key: init?.headers?.["Idempotency-Key"],
        })
        const entries = (init?.body as { entries: PlannerWeek["employees"] })
          .entries as unknown as NonNullable<PlannerWeek["draft"]>["entries"]
        return makeWeek({
          version,
          draft: {
            revision_id: 100 + version,
            entries,
            publication_warnings: [],
          },
        })
      },
    })

    render(<TestBodyWrapper />)

    const table = await screen.findByRole("table", {
      name: "Jadwal mingguan Cepat Kopi Sudirman",
    })

    // Holiday & closed column markers.
    expect(within(table).getByText("Tutup")).toBeTruthy()
    expect(within(table).getByText(/Libur: Hari Raya Natal/)).toBeTruthy()

    // Rina on 2026-12-21 has published Pagi 08:00 <= 09:00 now -> locked ("Sudah berjalan").
    const rinaMon = screen.getByRole("button", {
      name: /Rina, Sen, 21 Des:.*Sudah berjalan/,
    })
    expect(rinaMon.getAttribute("data-locked")).toBe("true")
    expect(rinaMon.getAttribute("aria-disabled")).toBe("true")

    // Hover/focus opens tooltip "Sudah berjalan".
    fireEvent.focus(rinaMon)
    expect(await screen.findByText("Sudah berjalan")).toBeTruthy()

    // Budi on Sunday 27 Des is unassigned -> disabled button.
    const budiSun = screen.getByRole("button", {
      name: /Budi, Min, 27 Des: Tidak ditugaskan/,
    }) as HTMLButtonElement
    expect(budiSun.disabled).toBe(true)

    // Budi on 2026-12-21 has published Siang 13:00 > 09:00 -> editable, plus Sel 22 Des & Rab 23 Des.
    const rinaTue = screen.getByRole("button", { name: /Rina, Sel, 22 Des/ })
    const rinaThu = screen.getByRole("button", { name: /Rina, Kam, 24 Des/ })
    fireEvent.click(rinaTue)
    fireEvent.keyDown(document, { key: "Escape" })
    fireEvent.click(rinaThu, { shiftKey: true })

    // Pick "Pagi" from the popover to fill Tue..Thu (3 cells) in one batch.
    await pickFromPopover(/Pagi/)

    // Immediately saving indicator appears, then debounced PUT draft runs with Idempotency-Key.
    expect(screen.getByText("Menyimpan…")).toBeTruthy()
    await waitFor(() => expect(screen.getByText("Tersimpan")).toBeTruthy())
    expect(draftCalls).toHaveLength(1)
    expect(draftCalls[0].key).toBeTruthy()
    expect(draftCalls[0].body.expected_version).toBe(1)

    // Optimistic staffing footer shows updated count for Tue 22 Des (1/2).
    const cells = within(table).getAllByText("1/2")
    expect(cells.length).toBeGreaterThanOrEqual(3)

    // A second edit gets a distinct Idempotency-Key.
    const budiTue = screen.getByRole("button", { name: /Budi, Sel, 22 Des/ })
    fireEvent.click(budiTue)
    await pickFromPopover(/^Libur$/)
    await waitFor(() => expect(draftCalls).toHaveLength(2))
    expect(draftCalls[1].key).toBeTruthy()
    expect(draftCalls[1].key).not.toBe(draftCalls[0].key)
  })

  it("queues saves offline, keeps Terbitkan disabled until saved, and retries when online", async () => {
    const draftCalls: number[] = []
    installApiMock({
      role: "owner",
      draftHandler: (_path, init) => {
        draftCalls.push(1)
        return makeWeek({
          version: 2,
          draft: {
            revision_id: 88,
            entries: (
              init?.body as {
                entries: NonNullable<PlannerWeek["draft"]>["entries"]
              }
            ).entries,
            publication_warnings: [],
          },
        })
      },
    })

    render(<TestBodyWrapper />)
    await screen.findByRole("table")

    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: false,
    })

    const rinaTue = screen.getByRole("button", { name: /Rina, Sel, 22 Des/ })
    fireEvent.click(rinaTue)
    await pickFromPopover(/Pagi/)

    await waitFor(() =>
      expect(screen.getByText("Belum tersimpan")).toBeTruthy()
    )
    expect(draftCalls).toHaveLength(0)

    const publishBtn = screen.getByRole("button", {
      name: "Terbitkan",
    }) as HTMLButtonElement
    expect(publishBtn.disabled).toBe(true)

    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: true,
    })
    fireEvent(window, new Event("online"))

    await waitFor(() => expect(screen.getByText("Tersimpan")).toBeTruthy())
    expect(draftCalls).toHaveLength(1)
    expect(
      (screen.getByRole("button", { name: "Terbitkan" }) as HTMLButtonElement)
        .disabled
    ).toBe(false)
  })

  it("reloads the week on 409 draft conflict while preserving highlighted unsaved cells", async () => {
    let weekLoads = 0
    installApiMock({
      role: "owner",
      weekHandler: () => {
        weekLoads += 1
        return makeWeek({ version: weekLoads })
      },
      draftHandler: () => {
        throw new ApiError("Konflik versi", 409)
      },
    })

    render(<TestBodyWrapper />)
    await screen.findByRole("table")

    const rinaTue = screen.getByRole("button", { name: /Rina, Sel, 22 Des/ })
    fireEvent.click(rinaTue)
    await pickFromPopover(/Pagi/)

    await waitFor(() =>
      expect(
        screen.getByText(
          "Jadwal baru saja diubah orang lain. Periksa lalu ulangi perubahan yang ditandai."
        )
      ).toBeTruthy()
    )
    expect(weekLoads).toBe(2)
    const reloadedTue = screen.getByRole("button", {
      name: /Rina, Sel, 22 Des/,
    })
    expect(reloadedTue.getAttribute("data-unsaved")).toBe("true")
  })

  it("handles copy disabled without source, publish dialog with deficits + checksum, and cutover for Owner vs Supervisor", async () => {
    const publishCalls: Array<Record<string, unknown>> = []
    installApiMock({
      role: "owner",
      weekHandler: (_oid, ws) =>
        makeWeek({
          week_start: ws,
          outlet: {
            id: 1,
            name: "Cepat Kopi Sudirman",
            weekly_planner_start_on: null,
            min_staff: {
              "1": 2,
              "2": null,
              "3": null,
              "4": null,
              "5": null,
              "6": null,
              "7": null,
            },
          },
          published: null,
          draft: {
            revision_id: 91,
            entries: [
              {
                employee_id: 11,
                work_date: NEXT_WEEK,
                status: "work",
                shift_template_version_id: 101,
              },
            ],
            publication_warnings: [],
          },
          staffing_report: {
            enabled: true,
            days: [],
            deficits: [
              { work_date: NEXT_WEEK, required: 2, assigned: 1, missing: 1 },
            ],
            conflicts: [],
            checksum: "sum-xyz",
          },
          published_weeks: [],
        }),
      publishHandler: (_path, init) => {
        publishCalls.push(init?.body as Record<string, unknown>)
        return makeWeek({
          week_start: NEXT_WEEK,
          version: 2,
          outlet: {
            id: 1,
            name: "Cepat Kopi Sudirman",
            weekly_planner_start_on: NEXT_WEEK,
            min_staff: null,
          },
          draft: null,
          published: {
            revision_id: 92,
            entries: [],
            publication_warnings: [],
          },
        })
      },
    })

    const { unmount } = render(<TestBodyWrapper search={{ week: NEXT_WEEK }} />)

    await screen.findByText("Mulai pakai jadwal di Cepat Kopi Sudirman")
    const copyBtn = screen.getByRole("button", {
      name: "Salin minggu lalu",
    }) as HTMLButtonElement
    expect(copyBtn.disabled).toBe(true)

    const cutoverBtn = screen.getByRole("button", {
      name: "Terbitkan dan mulai pakai jadwal",
    })
    fireEvent.click(cutoverBtn)

    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByText("Kotak berubah")).toBeTruthy()
    expect(within(dialog).getByText("Rina")).toBeTruthy()
    expect(within(dialog).getByText(/1\/2 staf \(kurang 1\)/)).toBeTruthy()

    const confirmBtn = within(dialog).getByRole("button", {
      name: "Terbitkan dan mulai pakai jadwal",
    }) as HTMLButtonElement
    expect(confirmBtn.disabled).toBe(true)

    fireEvent.click(
      within(dialog).getByRole("checkbox", { name: "Tetap terbitkan" })
    )
    expect(confirmBtn.disabled).toBe(false)
    fireEvent.click(confirmBtn)

    await waitFor(() => expect(publishCalls).toHaveLength(1))
    expect(publishCalls[0]).toMatchObject({
      activate_cutover: true,
      warnings_checksum: "sum-xyz",
    })
    expect(await screen.findByText("Jadwal minggu ini terbit.")).toBeTruthy()
    unmount()

    // Supervisor sees guidance instead of Owner cutover action and read-only panels.
    clearBackofficeSessionStore()
    installApiMock({
      role: "supervisor",
      weekHandler: (_oid, ws) =>
        makeWeek({
          week_start: ws,
          outlet: {
            id: 1,
            name: "Cepat Kopi Sudirman",
            weekly_planner_start_on: null,
            min_staff: null,
          },
          published: null,
          draft: null,
        }),
    })

    render(<JadwalPage search={{ week: NEXT_WEEK }} />)
    await screen.findByText("Minta Owner mengaktifkan jadwal.")
    expect(
      screen.queryByRole("button", {
        name: "Terbitkan dan mulai pakai jadwal",
      })
    ).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Shift" }))
    await screen.findByText(/Hanya Owner yang dapat mengubah/)
    expect(screen.queryByRole("button", { name: "Shift baru" })).toBeNull()
  })

  it("renders mobile day view at 390px and empty states", async () => {
    setViewportWidth(390)
    installApiMock({ role: "owner" })

    const { unmount } = render(<TestBodyWrapper />)
    const tablist = await screen.findByRole("tablist", { name: "Pilih hari" })
    expect(within(tablist).getAllByRole("tab")).toHaveLength(7)

    // Switch to Tuesday tab (editable), tap Rina's row -> opens mobile Drawer -> pick Pagi.
    fireEvent.click(within(tablist).getByRole("tab", { name: /Sel 22/ }))
    fireEvent.click(await screen.findByRole("button", { name: /Rina/ }))
    await waitFor(() => {
      expect(
        document.querySelector('[data-slot="drawer-content"]')
      ).toBeTruthy()
    })
    const drawer = document.querySelector(
      '[data-slot="drawer-content"]'
    ) as HTMLElement
    expect(within(drawer).getByText("Selasa, 22 Desember")).toBeTruthy()
    fireEvent.click(within(drawer).getByRole("button", { name: /Pagi/ }))

    await waitFor(() => expect(screen.getByText("Tersimpan")).toBeTruthy())
    expect(screen.getByRole("button", { name: "Terbitkan" })).toBeTruthy()
    unmount()

    // Empty state: no shifts ("Buat shift pertama").
    clearBackofficeSessionStore()
    installApiMock({ role: "owner", shifts: [] })
    render(<TestBodyWrapper />)
    expect(
      await screen.findByRole("button", { name: "Buat shift pertama" })
    ).toBeTruthy()
  })

  it("renders empty employees state with link to Karyawan", async () => {
    installApiMock({
      role: "owner",
      weekHandler: () => makeWeek({ employees: [] }),
    })

    render(<TestBodyWrapper />)
    expect(
      await screen.findByText("Belum ada karyawan di outlet ini")
    ).toBeTruthy()
    expect(
      screen.getByRole("link", { name: "Buka Karyawan" }).getAttribute("href")
    ).toBe("/karyawan")
  })

  it("shows filtered health check card, dot indicator on other outlets with issues, and revalidates health on publish", async () => {
    let healthCalls = 0
    installApiMock({
      role: "owner",
      healthHandler: () => {
        healthCalls += 1
        return {
          generated_at: "2026-12-21T02:00:00Z",
          timezone: "Asia/Jakarta",
          outlets: [
            {
              outlet_id: 1,
              name: "Cepat Kopi Sudirman",
              active: true,
              planner_start_on: "2026-12-14",
              this_week: { week_start: WEEK, status: "published" },
              next_week: {
                week_start: NEXT_WEEK,
                status: "published",
                deficits: [
                  {
                    work_date: "2026-12-28",
                    required: 2,
                    assigned: 1,
                    missing: 1,
                  },
                ],
              },
              unscheduled_employees: [],
              unscheduled_sessions_this_week: 2,
            },
            {
              outlet_id: 2,
              name: "Cepat Kopi Kemang",
              active: true,
              planner_start_on: "2026-12-14",
              this_week: { week_start: WEEK, status: "published" },
              next_week: {
                week_start: NEXT_WEEK,
                status: "published",
                deficits: [
                  {
                    work_date: "2026-12-28",
                    required: 2,
                    assigned: 1,
                    missing: 1,
                  },
                ],
              },
              unscheduled_employees: [],
              unscheduled_sessions_this_week: 5,
            },
          ],
        }
      },
      weekHandler: () =>
        makeWeek({
          draft: {
            revision_id: 80,
            entries: [
              {
                employee_id: 11,
                work_date: "2026-12-22",
                status: "work",
                shift_template_version_id: 101,
              },
            ],
            publication_warnings: [],
          },
        }),
    })

    const onSearchChange = vi.fn()
    render(<TestBodyWrapper onSearchChange={onSearchChange} />)

    expect(await screen.findByText("2 absen tanpa jadwal")).toBeTruthy()
    expect(
      screen.queryByRole("link", { name: "2 absen tanpa jadwal" })
    ).toBeNull()

    const deficitLink = screen.getByRole("link", {
      name: "Staf kurang 1 hari",
    })
    expect(deficitLink.getAttribute("href")).toBe(
      `/jadwal?outlet=1&week=${NEXT_WEEK}`
    )
    expect(screen.queryByText("5 absen tanpa jadwal")).toBeNull()

    // Clicking an issue for another week navigates client-side without full reload
    fireEvent.click(deficitLink)
    expect(onSearchChange).toHaveBeenCalledWith({
      outlet: 1,
      week: NEXT_WEEK,
    })

    // Open outlet selector to verify dot indicator on the other outlet (Kemang)
    fireEvent.click(screen.getByLabelText("Outlet"))
    const kemangOption = await screen.findByRole("option", {
      name: /Cepat Kopi Kemang/,
    })
    expect(within(kemangOption).getByText("perlu dicek")).toBeTruthy()

    const sudirmanOption = screen.getByRole("option", {
      name: /Cepat Kopi Sudirman/,
    })
    expect(within(sudirmanOption).queryByText("perlu dicek")).toBeNull()

    // Close selector by clicking Sudirman, then publish and confirm health revalidates
    fireEvent.click(sudirmanOption)
    const callsBeforePublish = healthCalls
    fireEvent.click(screen.getByRole("button", { name: "Terbitkan" }))
    const dialog = await screen.findByRole("dialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Terbitkan" }))
    await waitFor(() => expect(healthCalls).toBeGreaterThan(callsBeforePublish))
  })
})
