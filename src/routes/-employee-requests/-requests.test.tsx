// @vitest-environment jsdom
import {
  createBrowserHistory,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  resetEmployeeCache,
  revalidateEmployeeSession,
} from "@/components/employee/employee-session-store"
import type { PersonalCorrectionOptions } from "@/lib/attendance-correction-navigation"

const state = vi.hoisted(() => ({
  request: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))

vi.mock("@/lib/notifications", () => ({
  notifications: {
    success: state.success,
    error: state.error,
    confirm: vi.fn(async () => false),
  },
}))

vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      readonly status: number,
      readonly code?: string,
      readonly errors?: Record<string, string[]>
    ) {
      super(message)
      this.name = "ApiError"
    }
  },
  apiRequest: state.request,
}))

import { ApiError } from "@/lib/api"
import { resetSwrCache } from "@/lib/backoffice/swr-cache"
import { requestsSearch } from "./-data"
import { RequestsPageView } from "./-page"

const MORNING_SHIFT = {
  name: "Pagi",
  start_time: "08:00:00",
  end_time: "16:00:00",
  crosses_midnight: false,
}

const EVENING_SHIFT = {
  name: "Siang",
  start_time: "13:00:00",
  end_time: "21:00:00",
  crosses_midnight: false,
}

function mountRequestsRouter(
  initialUrl = "/requests",
  useBrowserHistory = false
) {
  let history:
    | ReturnType<typeof createMemoryHistory>
    | ReturnType<typeof createBrowserHistory>
  if (useBrowserHistory) {
    window.history.replaceState(null, "", initialUrl)
    history = createBrowserHistory()
  } else {
    history = createMemoryHistory({ initialEntries: [initialUrl] })
  }
  const rootRoute = createRootRoute({
    component: () => (
      <div>
        <nav aria-label="Navigasi bawah">
          <Link to="/attendance">Beranda</Link>
        </nav>
        <Outlet />
      </div>
    ),
  })
  const requestsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/requests",
    validateSearch: requestsSearch,
    component: function RequestsTestPage() {
      const search = requestsRoute.useSearch()
      const navigate = requestsRoute.useNavigate()
      return (
        <RequestsPageView
          navigate={(opts) =>
            navigate({
              to: opts.to,
              search: opts.search,
              replace: opts.replace,
            })
          }
          search={search}
        />
      )
    },
  })
  const attendanceRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/attendance",
    component: () => <p>Halaman Beranda</p>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([requestsRoute, attendanceRoute]),
    history,
  })
  const rendered = render(<RouterProvider router={router} />)
  return { ...rendered, router, history }
}

function defaultSession(userId = 7, tenantId = 2, name = "Budi QA") {
  return {
    user: { id: userId, name, email: "budi@example.test" },
    features: { kiosk_enabled: false },
    active_membership: {
      id: tenantId * 10 + userId,
      tenant: { id: tenantId, name: `Organisasi ${tenantId}` },
      roles: ["employee"],
    },
    memberships: [],
  }
}

beforeEach(() => {
  resetEmployeeCache()
  state.request.mockReset()
  state.success.mockClear()
  state.error.mockClear()
  window.history.replaceState(null, "", "/requests")
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }))
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("Employee Permintaan redesign", () => {
  it("drives steps from URL, pushes history for Back, and falls back to list on unknown ?buat", async () => {
    state.request.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return defaultSession()
      if (path === "/attendance/me/requests") {
        return {
          requests: [],
          request_access: {
            status: "available",
            linked: true,
            can_submit: true,
          },
          reconstruction_outlets: [],
        }
      }
      if (path === "/management/scheduling/me/changes") {
        return { requests: [], server_now: "2026-12-18T10:00:00Z" }
      }
      throw new Error(`Unexpected ${path}`)
    })

    const { history } = mountRequestsRouter("/requests?buat=tidak_ada")
    await screen.findByRole("heading", { name: "Permintaan" })
    expect(await screen.findByText("Belum ada permintaan.")).toBeTruthy()
    expect(
      state.request.mock.calls.some(([p]) =>
        String(p).startsWith("/attendance/me/effective")
      )
    ).toBe(false)

    fireEvent.click(screen.getByRole("button", { name: "Ajukan" }))
    await screen.findByRole("heading", { name: "Ajukan permintaan" })
    expect(history.location.search).toBe("?buat=pilih")

    fireEvent.click(screen.getByRole("button", { name: "Lembur" }))
    await screen.findByRole("heading", { name: "Ajukan lembur" })
    expect(history.location.search).toBe("?buat=lembur")

    act(() => {
      history.back()
    })
    await screen.findByRole("heading", { name: "Ajukan permintaan" })
    expect(history.location.search).toBe("?buat=pilih")

    act(() => {
      history.back()
    })
    await screen.findByRole("heading", { name: "Permintaan" })
    expect(history.location.search).toBe("?buat=tidak_ada")
  })

  it("blocks leaving a dirty form via Back or tab link with 'Buang isian?' and skips prompt after submit", async () => {
    state.request.mockImplementation(
      async (path: string, opts?: { method?: string }) => {
        if (opts?.method === "POST") return { request: { id: 90 } }
        if (path === "/auth/me") return defaultSession()
        if (path === "/attendance/me/requests") {
          return {
            requests: [],
            request_access: {
              status: "available",
              linked: true,
              can_submit: true,
            },
            reconstruction_outlets: [],
          }
        }
        if (path === "/management/scheduling/me/changes") {
          return { requests: [], server_now: "2026-12-18T10:00:00Z" }
        }
        throw new Error(`Unexpected ${path}`)
      }
    )

    mountRequestsRouter("/requests?buat=lembur")
    await screen.findByRole("heading", { name: "Ajukan lembur" })

    fireEvent.change(screen.getByLabelText("Alasan"), {
      target: { value: "Tutup toko" },
    })

    // Try navigating via tab bar Link
    fireEvent.click(screen.getByRole("link", { name: "Beranda" }))
    expect(await screen.findByText("Buang isian?")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Lanjut mengisi" }))
    await waitFor(() => expect(screen.queryByText("Buang isian?")).toBeNull())
    expect(screen.getByLabelText<HTMLTextAreaElement>("Alasan").value).toBe(
      "Tutup toko"
    )

    // Try leaving via header Back button
    fireEvent.click(screen.getByRole("button", { name: "Kembali" }))
    expect(await screen.findByText("Buang isian?")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Lanjut mengisi" }))
    await waitFor(() => expect(screen.queryByText("Buang isian?")).toBeNull())

    // Submit form -> no prompt, navigates cleanly to /requests
    fireEvent.click(screen.getByRole("button", { name: "Kirim permintaan" }))
    await screen.findByRole("heading", { name: "Permintaan" })
    expect(screen.queryByText("Buang isian?")).toBeNull()
    const post = state.request.mock.calls.find(([, o]) => o?.method === "POST")
    expect(post?.[1].body).toEqual({
      type: "overtime",
      work_date: expect.any(String),
      starts_at: expect.stringMatching(/T17:00$/),
      ends_at: expect.stringMatching(/T19:00$/),
      reason: "Tutup toko",
    })
    expect(post?.[1].body.attendance_session_id).toBeUndefined()
  })

  it("merges both sources into groups, limits Selesai to 10 with Tampilkan semua, and hides empty groups", async () => {
    const completedLeaves = Array.from({ length: 12 }, (_, index) => ({
      id: 200 + index,
      type: "leave",
      status: index % 2 === 0 ? "approved" : "rejected",
      employee: { id: 17, name: "Budi QA" },
      work_date: null,
      starts_on: `2026-11-${String(index + 1).padStart(2, "0")}`,
      ends_on: `2026-11-${String(index + 1).padStart(2, "0")}`,
      reason: `Izin ${index + 1}`,
      outlet: null,
      details: { category: "permission" },
      classification: null,
      decision_history: [],
    }))

    state.request.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return defaultSession()
      if (path === "/attendance/me/requests") {
        return {
          requests: [
            {
              id: 101,
              type: "leave",
              status: "pending",
              employee: { id: 17, name: "Budi QA" },
              work_date: null,
              starts_on: "2026-12-20",
              ends_on: "2026-12-22",
              reason: "Mudik",
              outlet: null,
              details: { category: "annual" },
              classification: null,
              decision_history: [],
            },
            ...completedLeaves,
          ],
          request_access: {
            status: "available",
            linked: true,
            can_submit: true,
          },
          reconstruction_outlets: [],
        }
      }
      if (path === "/management/scheduling/me/changes") {
        return {
          employee_id: 17,
          server_now: "2026-12-18T10:00:00Z",
          requests: [
            {
              id: 501,
              kind: "swap",
              status: "pending",
              requester_id: 25,
              recipient_id: 17,
              requester_name: "Rina",
              recipient_name: "Budi QA",
              outlet_name: "Karangawen",
              source_date: "2026-12-19",
              target_date: "2026-12-20",
              source_shift: MORNING_SHIFT,
              target_shift: EVENING_SHIFT,
              reason: "Acara",
            },
            {
              id: 502,
              kind: "swap",
              status: "pending",
              requester_id: 17,
              recipient_id: 30,
              requester_name: "Budi QA",
              recipient_name: "Dina",
              outlet_name: "Karangawen",
              source_date: "2026-12-21",
              target_date: "2026-12-22",
              source_shift: MORNING_SHIFT,
              target_shift: EVENING_SHIFT,
              reason: "Keperluan keluarga",
            },
          ],
        }
      }
      throw new Error(`Unexpected ${path}`)
    })

    mountRequestsRouter("/requests")
    const needsGroup = await screen.findByRole("heading", {
      name: "Perlu jawaban Anda",
    })
    const pendingGroup = screen.getByRole("heading", { name: "Menunggu" })
    const completedGroup = screen.getByRole("heading", { name: "Selesai" })

    expect(
      within(needsGroup.parentElement as HTMLElement).getByText(
        "Tukar shift dengan Rina"
      )
    ).toBeTruthy()
    expect(
      within(needsGroup.parentElement as HTMLElement).getByText(
        "Sab 19 Des, 08.00\u201316.00"
      )
    ).toBeTruthy()

    expect(
      within(pendingGroup.parentElement as HTMLElement).getByText("Cuti")
    ).toBeTruthy()
    expect(
      within(pendingGroup.parentElement as HTMLElement).getByText(
        "20\u201322 Des"
      )
    ).toBeTruthy()
    expect(
      within(pendingGroup.parentElement as HTMLElement).getByText(
        "Menunggu jawaban Dina"
      )
    ).toBeTruthy()

    const completedList = completedGroup.parentElement?.querySelector("ol")
    if (!completedList) throw new Error("Completed list missing")
    expect(within(completedList).getAllByRole("button")).toHaveLength(10)

    fireEvent.click(screen.getByRole("button", { name: "Tampilkan semua" }))
    expect(within(completedList).getAllByRole("button")).toHaveLength(12)
  })

  it("keeps loaded list visible with one 'Coba lagi' line on partial failure and treats 403 swaps as empty", async () => {
    let failChanges = true
    state.request.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return defaultSession()
      if (path === "/attendance/me/requests") {
        return {
          requests: [
            {
              id: 101,
              type: "leave",
              status: "pending",
              employee: { id: 17, name: "Budi QA" },
              work_date: null,
              starts_on: "2026-12-20",
              ends_on: "2026-12-20",
              reason: "Izin",
              outlet: null,
              details: { category: "permission" },
              classification: null,
              decision_history: [],
            },
          ],
          request_access: {
            status: "available",
            linked: true,
            can_submit: true,
          },
          reconstruction_outlets: [],
        }
      }
      if (path === "/management/scheduling/me/changes") {
        if (failChanges) throw new ApiError("Server error", 500)
        return { requests: [], server_now: "2026-12-18T10:00:00Z" }
      }
      throw new Error(`Unexpected ${path}`)
    })

    mountRequestsRouter("/requests")
    await screen.findByText("Izin")
    expect(
      await screen.findByText("Daftar tukar shift belum dapat dimuat.")
    ).toBeTruthy()

    failChanges = false
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }))
    await waitFor(() =>
      expect(
        screen.queryByText("Daftar tukar shift belum dapat dimuat.")
      ).toBeNull()
    )

    // Now test 403 on me/changes -> no error shown
    cleanup()
    resetEmployeeCache()
    state.request.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return defaultSession()
      if (path === "/attendance/me/requests") {
        return {
          requests: [],
          request_access: {
            status: "available",
            linked: true,
            can_submit: true,
          },
          reconstruction_outlets: [],
        }
      }
      if (path === "/management/scheduling/me/changes") {
        throw new ApiError("Forbidden", 403)
      }
      throw new Error(`Unexpected ${path}`)
    })
    mountRequestsRouter("/requests")
    await screen.findByText("Belum ada permintaan.")
    expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Ajukan" }))
    await screen.findByRole("heading", { name: "Ajukan permintaan" })
    expect(screen.queryByRole("button", { name: "Tukar shift" })).toBeNull()
  })

  it("merges correction and reconstruction by date, handles multiple sessions on one date, and hides session IDs", async () => {
    const correctionOptions: PersonalCorrectionOptions = {
      tenant_id: 2,
      employee_id: 17,
      evaluated_at: "2026-12-18T10:00:00Z",
      sessions: [
        {
          session_id: 701,
          work_date: "2026-12-16",
          outlet: { id: 3, name: "Outlet A" },
          correction_type: "session",
          can_start: true,
          deadline: {
            exclusive_at: "2026-12-22T17:00:00Z",
            historical_timezone: "Asia/Jakarta",
            owner_required: false,
          },
        },
        {
          session_id: 702,
          work_date: "2026-12-16",
          outlet: { id: 4, name: "Outlet B" },
          correction_type: "missing_checkout",
          can_start: true,
          deadline: {
            exclusive_at: "2026-12-22T17:00:00Z",
            historical_timezone: "Asia/Jakarta",
            owner_required: false,
          },
        },
        {
          session_id: 703,
          work_date: "2026-12-14",
          outlet: { id: 3, name: "Outlet A" },
          correction_type: "session",
          can_start: false,
          deadline: {
            exclusive_at: "2026-12-20T17:00:00Z",
            historical_timezone: "Asia/Jakarta",
            owner_required: true,
          },
        },
      ],
      reconstructions: [
        {
          work_date: "2026-12-15",
          outlet: { id: 3, name: "Outlet A" },
          correction_type: "reconstruction",
          can_start: true,
          deadline: {
            exclusive_at: "2026-12-22T17:00:00Z",
            historical_timezone: "Asia/Jakarta",
            owner_required: false,
          },
        },
        {
          work_date: "2026-12-13",
          outlet: { id: 3, name: "Outlet A" },
          correction_type: "reconstruction",
          can_start: false,
          deadline: {
            exclusive_at: "2026-12-17T17:00:00Z",
            historical_timezone: "Asia/Jakarta",
            owner_required: false,
          },
        },
      ],
    }

    state.request.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return defaultSession()
      if (path === "/attendance/me/requests") {
        return {
          requests: [],
          request_access: {
            status: "available",
            linked: true,
            can_submit: true,
          },
          reconstruction_outlets: [{ id: 3, name: "Outlet A" }],
        }
      }
      if (path === "/management/scheduling/me/changes") {
        return { requests: [], server_now: "2026-12-18T10:00:00Z" }
      }
      if (path.startsWith("/attendance/me/effective?")) {
        return {
          correction_options: correctionOptions,
          attendance: [
            {
              work_date: "2026-12-16",
              outcome: "present",
              sessions: [
                {
                  id: 701,
                  outlet: { id: 3, name: "Outlet A" },
                  original: {
                    check_in_at: "2026-12-16T01:00:00Z",
                    check_out_at: "2026-12-16T05:00:00Z",
                    events: [],
                  },
                  effective: {
                    check_in_at: "2026-12-16T01:00:00Z",
                    check_out_at: "2026-12-16T05:00:00Z",
                    duration_seconds: 14400,
                  },
                  correction: null,
                },
                {
                  id: 702,
                  outlet: { id: 4, name: "Outlet B" },
                  original: {
                    check_in_at: "2026-12-16T07:00:00Z",
                    check_out_at: null,
                    events: [],
                  },
                  effective: {
                    check_in_at: "2026-12-16T07:00:00Z",
                    check_out_at: null,
                    duration_seconds: null,
                  },
                  correction: null,
                },
              ],
              actual_duration_seconds: null,
              effective_duration_seconds: null,
              approved_leave: null,
              overtime_requests: [],
              review: { status: "none", indicators: [], cases: [] },
              unresolved_conflicts: [],
              is_finalized: false,
            },
          ],
        }
      }
      throw new Error(`Unexpected ${path}`)
    })

    mountRequestsRouter("/requests?buat=koreksi")
    const dateSelect = await screen.findByLabelText("Tanggal")

    // Expired & owner_required dates remain visible and disabled with reason
    const ownerRequiredOpt = screen.getByRole<HTMLOptionElement>("option", {
      name: /Sen 14 Des \(Memerlukan persetujuan Owner\)/,
    })
    const expiredOpt = screen.getByRole<HTMLOptionElement>("option", {
      name: /Min 13 Des \(Batas waktu terlewati\)/,
    })
    expect(ownerRequiredOpt.disabled).toBe(true)
    expect(expiredOpt.disabled).toBe(true)

    // Pick date with 2 sessions -> shows session chooser by check-in time & outlet, no session ID
    fireEvent.change(dateSelect, { target: { value: "2026-12-16" } })
    const sessionSelect = await screen.findByLabelText("Jam masuk dan outlet")
    expect(
      within(sessionSelect).getByRole("option", { name: "08.00 · Outlet A" })
    ).toBeTruthy()
    expect(
      within(sessionSelect).getByRole("option", { name: "14.00 · Outlet B" })
    ).toBeTruthy()
    expect(screen.queryByText(/701|702|sesi #/i)).toBeNull()

    fireEvent.change(sessionSelect, { target: { value: "s:702" } })
    expect(
      await screen.findByText(
        "Tercatat masuk 14.00, keluar belum tercatat. Outlet B"
      )
    ).toBeTruthy()

    // Pick date without sessions -> automatically picks reconstruction
    fireEvent.change(dateSelect, { target: { value: "2026-12-15" } })
    expect(
      await screen.findByText("Belum ada absen tercatat. Outlet A")
    ).toBeTruthy()
    expect(screen.getByLabelText("Jam masuk")).toBeTruthy()
    expect(screen.getByLabelText("Jam keluar")).toBeTruthy()
  })

  it("handles leave validation on submit, shifts Sampai, and shows Sakit helper text", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-18T10:00:00Z"))
    try {
      state.request.mockImplementation(async (path: string) => {
        if (path === "/auth/me") return defaultSession()
        if (path === "/attendance/me/requests") {
          return {
            requests: [],
            request_access: {
              status: "available",
              linked: true,
              can_submit: true,
            },
            reconstruction_outlets: [],
          }
        }
        if (path === "/management/scheduling/me/changes") {
          return { requests: [], server_now: "2026-12-18T10:00:00Z" }
        }
        throw new Error(`Unexpected ${path}`)
      })

      mountRequestsRouter("/requests?buat=izin")
      await screen.findByRole("heading", {
        name: "Ajukan izin, sakit, atau cuti",
      })

      const submitBtn = screen.getByRole<HTMLButtonElement>("button", {
        name: "Kirim permintaan",
      })
      expect(submitBtn.disabled).toBe(false)

      // Switch to Sakit -> shows helper text
      fireEvent.click(screen.getByRole("radio", { name: "Sakit" }))
      expect(
        await screen.findByText("Tidak perlu menulis diagnosis.")
      ).toBeTruthy()

      // Shift Mulai past Sampai -> Sampai follows
      fireEvent.change(screen.getByLabelText("Sampai"), {
        target: { value: "2026-12-18" },
      })
      fireEvent.change(screen.getByLabelText("Mulai"), {
        target: { value: "2026-12-25" },
      })
      expect(screen.getByLabelText<HTMLInputElement>("Sampai").value).toBe(
        "2026-12-25"
      )

      // Submit with empty reason -> inline error under field + focus moves to reason
      fireEvent.click(submitBtn)
      const errorMsg = await screen.findByText("Isi alasan permintaan.")
      const reasonInput = screen.getByLabelText("Alasan")
      expect(reasonInput.getAttribute("aria-invalid")).toBe("true")
      expect(reasonInput.getAttribute("aria-describedby")).toContain(
        errorMsg.id
      )
      expect(document.activeElement).toBe(reasonInput)
    } finally {
      vi.useRealTimers()
    }
  })

  it("prioritizes &week shifts in ?buat=tukar, confirms swap acceptance with both shifts, and reloads on 409", async () => {
    let swapPending = true
    let fail409 = false
    state.request.mockImplementation(
      async (path: string, opts?: { method?: string }) => {
        if (path === "/auth/me") return defaultSession()
        if (path === "/attendance/me/requests") {
          return {
            requests: [],
            request_access: {
              status: "available",
              linked: true,
              can_submit: true,
            },
            reconstruction_outlets: [],
          }
        }
        if (path === "/management/scheduling/me/changes") {
          return {
            server_now: "2026-12-18T10:00:00Z",
            employee_id: 17,
            requests: swapPending
              ? [
                  {
                    id: 61,
                    kind: "swap",
                    status: "pending",
                    requester_id: 25,
                    recipient_id: 17,
                    requester_name: "Rina",
                    recipient_name: "Budi QA",
                    outlet_name: "Karangawen",
                    source_date: "2026-12-19",
                    target_date: "2026-12-20",
                    source_shift: MORNING_SHIFT,
                    target_shift: EVENING_SHIFT,
                    reason: "Tukar",
                  },
                ]
              : [],
          }
        }
        if (path === "/management/scheduling/me/week?week_start=2026-12-21") {
          return {
            week_start: "2026-12-21",
            server_time: "2026-12-18T10:00:00Z",
            days: [
              {
                work_date: "2026-12-23",
                scheduled_start: "2026-12-23T08:00:00+07:00",
                status: "scheduled",
                outlet: { id: 3, name: "Karangawen" },
                shift: MORNING_SHIFT,
                provenance: { source: "published_roster", entry_id: 902 },
              },
            ],
          }
        }
        if (path === "/management/scheduling/me/week?week_start=2026-12-14") {
          return {
            week_start: "2026-12-14",
            server_time: "2026-12-18T10:00:00Z",
            days: [
              {
                work_date: "2026-12-19",
                scheduled_start: "2026-12-19T08:00:00+07:00",
                status: "scheduled",
                outlet: { id: 3, name: "Karangawen" },
                shift: MORNING_SHIFT,
                provenance: { source: "published_roster", entry_id: 901 },
              },
            ],
          }
        }
        if (path.startsWith("/management/scheduling/me/changes/options")) {
          return { recipients: [] }
        }
        if (
          path === "/management/scheduling/me/changes/61/respond" &&
          opts?.method === "POST"
        ) {
          if (fail409) {
            swapPending = false
            throw new ApiError("Revisi roster berubah.", 409)
          }
          return {}
        }
        throw new Error(`Unexpected ${path}`)
      }
    )

    // First check &week=2026-12-21 puts 2026-12-23 first
    mountRequestsRouter("/requests?buat=tukar&week=2026-12-21")
    const sourceSelect =
      await screen.findByLabelText<HTMLSelectElement>("Shift saya")
    await waitFor(() => expect(sourceSelect.options.length).toBe(2))
    expect(sourceSelect.options[0].value).toBe("902")
    expect(sourceSelect.options[1].value).toBe("901")

    // Go to /requests and test accept confirmation + 409 reload
    cleanup()
    resetEmployeeCache()
    fail409 = true
    mountRequestsRouter("/requests")
    fireEvent.click(await screen.findByRole("button", { name: "Terima" }))
    expect(await screen.findByText("Terima tukar shift?")).toBeTruthy()
    expect(
      screen.getByText(
        /melepas shift Anda pada Min 20 Des \(13\.00\u201321\.00\)/
      )
    ).toBeTruthy()
    expect(
      screen.getByText(
        /menerima shift Rina pada Sab 19 Des \(08\.00\u201316\.00\)/
      )
    ).toBeTruthy()

    const dialog = screen.getByRole("alertdialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Terima" }))
    expect(await screen.findByText("Revisi roster berubah.")).toBeTruthy()
    expect(await screen.findByText("Belum ada permintaan.")).toBeTruthy()
  })

  it("blocks double tap while submitting and clears cached data across account switch", async () => {
    let resolvePost!: (v: unknown) => void
    let activeUser = defaultSession(7, 2, "Budi QA")
    let requestRows = [
      {
        id: 1,
        type: "leave",
        status: "pending",
        employee: { id: 17, name: "Budi QA" },
        work_date: null,
        starts_on: "2026-12-20",
        ends_on: "2026-12-20",
        reason: "Budi leave",
        outlet: null,
        details: { category: "permission" },
        classification: null,
        decision_history: [],
      },
    ]

    state.request.mockImplementation(
      async (path: string, opts?: { method?: string }) => {
        if (opts?.method === "POST") {
          return new Promise((resolve) => {
            resolvePost = resolve
          })
        }
        if (path === "/auth/me") return activeUser
        if (path === "/attendance/me/requests") {
          return {
            requests: requestRows,
            request_access: {
              status: "available",
              linked: true,
              can_submit: true,
            },
            reconstruction_outlets: [],
          }
        }
        if (path === "/management/scheduling/me/changes") {
          return { requests: [], server_now: "2026-12-18T10:00:00Z" }
        }
        throw new Error(`Unexpected ${path}`)
      }
    )

    const { unmount } = mountRequestsRouter("/requests?buat=lembur")
    await screen.findByRole("heading", { name: "Ajukan lembur" })
    fireEvent.change(screen.getByLabelText("Alasan"), {
      target: { value: "Stok opname" },
    })
    const form = document.getElementById(
      "employee-request-form"
    ) as HTMLFormElement
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(
      state.request.mock.calls.filter(([, o]) => o?.method === "POST")
    ).toHaveLength(1)
    await act(async () => {
      resolvePost({ request: { id: 88 } })
    })
    await screen.findByRole("heading", { name: "Permintaan" })
    expect(await screen.findByText("Izin")).toBeTruthy()
    unmount()

    // Switch account via forced session refresh without manual cache clear -> user 99 on same tenant must not see user 7's cached items
    activeUser = defaultSession(99, 2, "Siti QA")
    requestRows = []
    await revalidateEmployeeSession({ force: true })
    mountRequestsRouter("/requests")
    await screen.findByText("Belum ada permintaan.")
    expect(screen.queryByText("Izin")).toBeNull()
  })

  it("opens detail from #request-<id>, confirms cancellation for overtime and outgoing swaps, and expires swaps using server_now", async () => {
    const serverNow = Date.parse("2030-01-04T02:00:00Z")
    let overtimeCancelled = false
    let swapCancelled = false
    state.request.mockImplementation(
      async (path: string, opts?: { method?: string; body?: unknown }) => {
        if (path === "/auth/me") return defaultSession()
        if (path === "/attendance/me/requests") {
          return {
            requests: [
              {
                id: 301,
                type: "overtime",
                status: overtimeCancelled ? "cancelled" : "pending",
                employee: { id: 17, name: "Budi QA" },
                work_date: "2026-12-20",
                starts_on: null,
                ends_on: null,
                reason: "Inventaris",
                outlet: null,
                details: {
                  starts_at: "2026-12-20T17:00",
                  ends_at: "2026-12-20T19:00",
                },
                classification: null,
                decision_history: [],
              },
            ],
            request_access: {
              status: "available",
              linked: true,
              can_submit: true,
            },
            reconstruction_outlets: [],
          }
        }
        if (path === "/management/scheduling/me/changes") {
          return {
            server_now: new Date(serverNow).toISOString(),
            employee_id: 17,
            requests: [
              {
                id: 701,
                kind: "replacement",
                status: swapCancelled ? "cancelled" : "pending",
                requester_id: 17,
                recipient_id: 25,
                requester_name: "Budi QA",
                recipient_name: "Rina",
                outlet_name: "Karangawen",
                source_date: "2026-12-21",
                target_date: null,
                source_shift: MORNING_SHIFT,
                target_shift: null,
                reason: "Ada acara",
              },
              {
                id: 702,
                kind: "swap",
                status: "pending",
                requester_id: 25,
                recipient_id: 17,
                requester_name: "Rina",
                recipient_name: "Budi QA",
                outlet_name: "Karangawen",
                source_date: "2026-12-22",
                target_date: "2026-12-23",
                source_shift: MORNING_SHIFT,
                target_shift: EVENING_SHIFT,
                reason: "Tukar",
                expires_at: new Date(serverNow + 150).toISOString(),
              },
            ],
          }
        }
        if (
          path === "/attendance/me/requests/301/cancel" &&
          opts?.method === "POST"
        ) {
          overtimeCancelled = true
          return {}
        }
        if (
          path === "/management/scheduling/me/changes/701/respond" &&
          opts?.method === "POST"
        ) {
          swapCancelled = true
          return {}
        }
        throw new Error(`Unexpected ${path}`)
      }
    )

    window.history.replaceState(null, "", "/requests#request-301")
    mountRequestsRouter("/requests")

    // #request-301 opens detail automatically
    const detail = await screen.findByRole("dialog")
    expect(within(detail).getByText("17.00\u201319.00")).toBeTruthy()

    // Cancelling overtime requires confirmation
    fireEvent.click(
      within(detail).getByRole("button", { name: "Batalkan permintaan" })
    )
    expect(await screen.findByText("Batalkan permintaan?")).toBeTruthy()
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Batalkan",
      })
    )
    await waitFor(() => expect(overtimeCancelled).toBe(true))

    // Detail closes after cancel; wait for swap #702 to expire via server_now
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(await screen.findByText("Kedaluwarsa")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Terima" })).toBeNull()

    // Cancelling outgoing swap #701 confirms first
    fireEvent.click(screen.getByRole("button", { name: /Minta pengganti/ }))
    const swapDetail = await screen.findByRole("dialog")
    fireEvent.click(
      within(swapDetail).getByRole("button", { name: "Batalkan permintaan" })
    )
    expect(await screen.findByText("Batalkan permintaan?")).toBeTruthy()
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Batalkan",
      })
    )
    await waitFor(() => expect(swapCancelled).toBe(true))
  })

  it("ignores delayed swap recipient options after switching shift and validates swap fields on submit", async () => {
    let resolveFirst!: (value: unknown) => void
    const pendingFirst = new Promise((done) => {
      resolveFirst = done
    })

    state.request.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return defaultSession()
      if (path === "/attendance/me/requests") {
        return {
          requests: [],
          request_access: {
            status: "available",
            linked: true,
            can_submit: true,
          },
          reconstruction_outlets: [],
        }
      }
      if (path === "/management/scheduling/me/changes") {
        return { requests: [], server_now: "2026-12-18T10:00:00Z" }
      }
      if (
        path.startsWith("/management/scheduling/me/week?week_start=2026-12-14")
      ) {
        return {
          week_start: "2026-12-14",
          server_time: "2026-12-18T10:00:00Z",
          days: [
            {
              work_date: "2026-12-19",
              scheduled_start: "2026-12-19T08:00:00+07:00",
              status: "scheduled",
              outlet: { id: 3, name: "Karangawen" },
              shift: MORNING_SHIFT,
              provenance: { source: "published_roster", entry_id: 10 },
            },
            {
              work_date: "2026-12-20",
              scheduled_start: "2026-12-20T13:00:00+07:00",
              status: "scheduled",
              outlet: { id: 3, name: "Karangawen" },
              shift: EVENING_SHIFT,
              provenance: { source: "published_roster", entry_id: 11 },
            },
          ],
        }
      }
      if (path.startsWith("/management/scheduling/me/week?")) {
        return {
          week_start: "2026-12-21",
          server_time: "2026-12-18T10:00:00Z",
          days: [],
        }
      }
      if (path.includes("entry_id=10")) return pendingFirst
      if (path.includes("entry_id=11")) {
        return { recipients: [{ id: 3, name: "Rekan Baru", shifts: [] }] }
      }
      throw new Error(`Unexpected ${path}`)
    })

    mountRequestsRouter("/requests?buat=tukar")
    const sourceSelect =
      await screen.findByLabelText<HTMLSelectElement>("Shift saya")
    await waitFor(() => expect(sourceSelect.options.length).toBe(2))
    fireEvent.change(sourceSelect, { target: { value: "11" } })
    await screen.findByRole("option", { name: "Rekan Baru" })

    await act(async () => {
      resolveFirst({ recipients: [{ id: 2, name: "Rekan Lama", shifts: [] }] })
    })
    expect(screen.queryByRole("option", { name: "Rekan Lama" })).toBeNull()

    // Submit with missing recipient -> button enabled, inline error + focus moves to Rekan
    const submitBtn = screen.getByRole<HTMLButtonElement>("button", {
      name: "Kirim permintaan",
    })
    expect(submitBtn.disabled).toBe(false)
    fireEvent.click(submitBtn)
    const recipientError = await screen.findByText(
      "Pilih rekan untuk menukar shift."
    )
    const recipientSelect = screen.getByLabelText("Rekan")
    expect(recipientSelect.getAttribute("aria-invalid")).toBe("true")
    expect(recipientSelect.getAttribute("aria-describedby")).toContain(
      recipientError.id
    )
    expect(document.activeElement).toBe(recipientSelect)
  })

  it("explains an empty colleague list instead of leaving a dead choice", async () => {
    state.request.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return defaultSession()
      if (path === "/attendance/me/requests") return { requests: [] }
      if (path === "/management/scheduling/me/changes") {
        return { requests: [], server_now: "2026-12-18T10:00:00Z" }
      }
      if (path.includes("/options?")) return { recipients: [] }
      if (path.startsWith("/management/scheduling/me/week?")) {
        return {
          week_start: "2026-12-14",
          server_time: "2026-12-18T10:00:00Z",
          days: [
            {
              work_date: "2026-12-19",
              scheduled_start: "2026-12-19T08:00:00+07:00",
              status: "scheduled",
              outlet: { id: 3, name: "Karangawen" },
              shift: MORNING_SHIFT,
              provenance: { source: "published_roster", entry_id: 10 },
            },
          ],
        }
      }
      throw new Error(`Unexpected ${path}`)
    })

    mountRequestsRouter("/requests?buat=tukar")
    await screen.findByRole("option", { name: "Belum ada rekan yang tersedia" })
    fireEvent.click(screen.getByRole("button", { name: "Kirim permintaan" }))
    await screen.findByText(
      "Belum ada rekan yang bisa mengambil shift ini. Pilih shift lain."
    )
    expect(document.activeElement).toBe(screen.getByLabelText("Shift saya"))
  })

  it("uses changes.employee_id without context fallback and makes strictly 2 list calls after session", async () => {
    const requestedPaths: string[] = []
    state.request.mockImplementation(async (path: string) => {
      requestedPaths.push(path)
      if (path === "/auth/me") return defaultSession()
      if (path === "/attendance/me/requests") {
        return {
          requests: [],
          request_access: {
            status: "available",
            linked: true,
            can_submit: true,
          },
          reconstruction_outlets: [],
        }
      }
      if (path === "/management/scheduling/me/changes") {
        // Missing top-level employee_id: must NOT infer from names or call scheduling/context
        return {
          requests: [
            {
              id: 71,
              kind: "swap",
              status: "pending",
              outlet_id: 3,
              outlet_name: "Karangawen",
              requester_id: 9,
              recipient_id: 42,
              requester_name: "Nama Lain",
              recipient_name: "Budi Santoso",
              source_date: "2026-12-19",
              target_date: "2026-12-20",
              source_shift: MORNING_SHIFT,
              target_shift: EVENING_SHIFT,
              reason: "Butuh tukar shift",
              expires_at: "2026-12-19T08:00:00Z",
              result: null,
            },
          ],
          server_now: "2026-12-18T10:00:00Z",
        }
      }
      throw new Error(`Unexpected ${path}`)
    })

    mountRequestsRouter("/requests")
    const menungguHeading = await screen.findByRole("heading", {
      name: "Menunggu",
    })
    expect(
      screen.queryByRole("heading", { name: "Perlu jawaban Anda" })
    ).toBeNull()
    expect(screen.queryByRole("button", { name: "Terima" })).toBeNull()
    expect(
      within(menungguHeading.parentElement as HTMLElement).getByText(
        "Tukar shift"
      )
    ).toBeTruthy()
    expect(requestedPaths.filter((p) => p !== "/auth/me")).toEqual([
      "/attendance/me/requests",
      "/management/scheduling/me/changes",
    ])
  })

  it("checks returned status when responding to swap, handles mismatch with reload, and uses success toast", async () => {
    let listLoads = 0
    let respondStatus: "expired" | "accepted" = "expired"
    state.request.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (path === "/auth/me") return defaultSession()
        if (path === "/attendance/me/requests") {
          return {
            requests: [],
            request_access: {
              status: "available",
              linked: true,
              can_submit: true,
            },
            reconstruction_outlets: [],
          }
        }
        if (path === "/management/scheduling/me/changes") {
          listLoads += 1
          return {
            employee_id: 42,
            requests: [
              {
                id: 88,
                kind: "swap",
                status:
                  listLoads === 2
                    ? "expired"
                    : listLoads >= 4
                      ? "accepted"
                      : "pending",
                requester_id: 9,
                recipient_id: 42,
                requester_name: "Rekan",
                recipient_name: "Budi Santoso",
                outlet_name: "Karangawen",
                source_date: "2026-12-19",
                target_date: "2026-12-20",
                source_shift: MORNING_SHIFT,
                target_shift: EVENING_SHIFT,
                reason: "Urusan keluarga",
                expires_at: "2026-12-19T08:00:00Z",
              },
            ],
            server_now: "2026-12-18T10:00:00Z",
          }
        }
        if (
          path === "/management/scheduling/me/changes/88/respond" &&
          init?.method === "POST"
        ) {
          return {
            id: 88,
            kind: "swap",
            status: respondStatus,
          }
        }
        throw new Error(`Unexpected ${path}`)
      }
    )

    mountRequestsRouter("/requests")
    await screen.findByRole("heading", { name: "Perlu jawaban Anda" })
    fireEvent.click(screen.getByRole("button", { name: "Terima" }))
    const acceptDialog = await screen.findByRole("alertdialog")
    fireEvent.click(
      within(acceptDialog).getByRole("button", { name: "Terima" })
    )

    await waitFor(() => expect(listLoads).toBe(2))
    expect(state.success).not.toHaveBeenCalled()
    expect(
      await screen.findByText(/Permintaan sudah kedaluwarsa/i)
    ).toBeTruthy()
    expect(
      screen.queryByRole("heading", { name: "Status permintaan" })
    ).toBeNull()

    // Now test matching accepted status triggers notifications.success once and reloads cleanly
    respondStatus = "accepted"
    resetSwrCache()
    cleanup()
    listLoads = 2
    mountRequestsRouter("/requests")
    await screen.findByRole("heading", { name: "Perlu jawaban Anda" })
    fireEvent.click(screen.getByRole("button", { name: "Terima" }))
    const confirmDialog = await screen.findByRole("alertdialog")
    fireEvent.click(
      within(confirmDialog).getByRole("button", { name: "Terima" })
    )
    await waitFor(() => expect(state.success).toHaveBeenCalledTimes(1))
    expect(
      screen.queryByRole("heading", { name: "Status permintaan" })
    ).toBeNull()
  })

  it("handles 5xx/network failure on respond/cancel as unknown outcome inside detail without resending", async () => {
    let listReloads = 0
    let respondAttempts = 0
    state.request.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (path === "/auth/me") return defaultSession()
        if (path === "/attendance/me/requests") {
          listReloads += 1
          return {
            requests: [],
            request_access: {
              status: "available",
              linked: true,
              can_submit: true,
            },
            reconstruction_outlets: [],
          }
        }
        if (path === "/management/scheduling/me/changes") {
          listReloads += 1
          return {
            employee_id: 42,
            requests: [
              {
                id: 89,
                kind: "swap",
                status: "pending",
                requester_id: 9,
                recipient_id: 42,
                requester_name: "Rekan",
                recipient_name: "Budi Santoso",
                outlet_name: "Karangawen",
                source_date: "2026-12-19",
                target_date: "2026-12-20",
                source_shift: MORNING_SHIFT,
                target_shift: EVENING_SHIFT,
                reason: "Urusan keluarga",
                expires_at: "2026-12-19T08:00:00Z",
              },
            ],
            server_now: "2026-12-18T10:00:00Z",
          }
        }
        if (
          path === "/management/scheduling/me/changes/89/respond" &&
          init?.method === "POST"
        ) {
          respondAttempts += 1
          throw new ApiError("Server error", 500)
        }
        throw new Error(`Unexpected ${path}`)
      }
    )

    mountRequestsRouter("/requests")
    const swapRow = await screen.findByRole("button", {
      name: /Tukar shift.*Lihat detail/,
    })
    fireEvent.click(swapRow)
    const detail = await screen.findByRole("dialog")
    expect(within(detail).queryByText(/Belum ada keputusan/)).toBeNull()
    fireEvent.click(within(detail).getByRole("button", { name: "Terima" }))
    const acceptDialog = await screen.findByRole("alertdialog")
    fireEvent.click(
      within(acceptDialog).getByRole("button", { name: "Terima" })
    )

    const errAlert = await within(detail).findByRole("alert")
    expect(errAlert.textContent).toContain(
      "Hasil tindakan belum dapat dipastikan"
    )
    expect(respondAttempts).toBe(1)
    expect(listReloads).toBeGreaterThanOrEqual(4)
  })

  it("does not show empty state while one source is still loading or failed", async () => {
    let resolveChanges!: (value: unknown) => void
    let failChanges = false
    state.request.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return defaultSession()
      if (path === "/attendance/me/requests") {
        return {
          requests: [],
          request_access: {
            status: "available",
            linked: true,
            can_submit: true,
          },
          reconstruction_outlets: [],
        }
      }
      if (path === "/management/scheduling/me/changes") {
        if (failChanges) throw new ApiError("Down", 500)
        return new Promise((resolve) => {
          resolveChanges = resolve
        })
      }
      throw new Error(`Unexpected ${path}`)
    })

    mountRequestsRouter("/requests")
    await screen.findByRole("heading", { name: "Permintaan" })
    // Attendance resolved empty while changes is still pending -> must NOT show empty copy
    expect(screen.queryByText("Belum ada permintaan.")).toBeNull()

    await act(async () => {
      resolveChanges({
        requests: [],
        employee_id: 42,
        server_now: "2026-12-18T10:00:00Z",
      })
    })
    expect(await screen.findByText("Belum ada permintaan.")).toBeTruthy()

    // One source failing must also suppress empty copy and show retry
    cleanup()
    resetSwrCache()
    failChanges = true
    mountRequestsRouter("/requests")
    expect(
      await screen.findByRole("button", { name: "Coba lagi" })
    ).toBeTruthy()
    expect(screen.queryByText("Belum ada permintaan.")).toBeNull()
  })

  it("allows direct ?buat= submit while access is loading, never blocks swap, and blocks only when denied", async () => {
    let pendingRequests = true
    let resolveRequests!: (value: unknown) => void
    const submitted: string[] = []
    state.request.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (path === "/auth/me") return defaultSession()
        if (path === "/attendance/me/requests" && init?.method === "POST") {
          submitted.push(String(init.body))
          return { id: 91, type: "leave", status: "pending" }
        }
        if (path === "/attendance/me/requests") {
          if (pendingRequests) {
            return new Promise((resolve) => {
              resolveRequests = resolve
            })
          }
          return {
            requests: [],
            request_access: {
              status: "employee_link_required",
              linked: false,
              can_submit: false,
            },
            reconstruction_outlets: [],
          }
        }
        if (path === "/management/scheduling/me/changes") {
          return {
            employee_id: 42,
            requests: [],
            server_now: "2026-12-18T10:00:00Z",
          }
        }
        if (path.startsWith("/management/scheduling/me/week?")) {
          return {
            week_start: "2026-12-14",
            server_time: "2026-12-18T10:00:00Z",
            days: [],
          }
        }
        throw new Error(`Unexpected ${path}`)
      }
    )

    mountRequestsRouter("/requests?buat=izin")
    await screen.findByRole("heading", {
      name: "Ajukan izin, sakit, atau cuti",
    })
    fireEvent.change(screen.getByLabelText("Mulai"), {
      target: { value: "2026-12-20" },
    })
    fireEvent.change(screen.getByLabelText("Alasan"), {
      target: { value: "Acara keluarga" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Kirim permintaan" }))

    await waitFor(() => expect(submitted).toHaveLength(1))
    await waitFor(() => expect(state.success).toHaveBeenCalledTimes(1))
    expect(state.success).toHaveBeenCalledWith(
      "Permintaan terkirim dan menunggu keputusan pengelola.",
      expect.objectContaining({ id: expect.stringContaining(":submitted") })
    )

    // Clean pending promise & switch to known denied access -> swap MUST stay accessible
    pendingRequests = false
    await act(async () => {
      resolveRequests({
        requests: [],
        request_access: {
          status: "employee_link_required",
          linked: false,
          can_submit: false,
        },
        reconstruction_outlets: [],
      })
    })
    cleanup()
    resetSwrCache()
    mountRequestsRouter("/requests?buat=tukar")
    expect(
      await screen.findByRole("heading", { name: "Ajukan tukar shift" })
    ).toBeTruthy()
    expect(screen.queryByText("Identitas karyawan belum terhubung")).toBeNull()

    cleanup()
    resetSwrCache()
    mountRequestsRouter("/requests?buat=izin")
    expect(
      await screen.findByText("Identitas karyawan belum terhubung")
    ).toBeTruthy()
    expect(screen.queryByLabelText("Alasan")).toBeNull()
  })

  it("waits for all weeks to settle before defaulting swap shift and shows load error when weeks fail", async () => {
    let resolveNextWeek!: (value: unknown) => void
    let failWeeks = false
    state.request.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return defaultSession()
      if (path === "/attendance/me/requests") {
        return {
          requests: [],
          request_access: {
            status: "available",
            linked: true,
            can_submit: true,
          },
          reconstruction_outlets: [],
        }
      }
      if (path === "/management/scheduling/me/changes") {
        return {
          employee_id: 42,
          requests: [],
          server_now: "2026-12-18T10:00:00Z",
        }
      }
      if (
        path.startsWith("/management/scheduling/me/week?week_start=2026-12-14")
      ) {
        if (failWeeks) throw new ApiError("Week failed", 500)
        return {
          week_start: "2026-12-14",
          server_time: "2026-12-18T10:00:00Z",
          days: [
            {
              work_date: "2026-12-19",
              scheduled_start: "2026-12-19T08:00:00+07:00",
              status: "scheduled",
              outlet: { id: 3, name: "Karangawen" },
              shift: MORNING_SHIFT,
              provenance: { source: "published_roster", entry_id: 10 },
            },
          ],
        }
      }
      if (
        path.startsWith("/management/scheduling/me/week?week_start=2026-12-21")
      ) {
        if (failWeeks) throw new ApiError("Week failed", 500)
        return new Promise((resolve) => {
          resolveNextWeek = resolve
        })
      }
      if (path.includes("recipients")) return { recipients: [] }
      throw new Error(`Unexpected ${path}`)
    })

    mountRequestsRouter("/requests?buat=tukar&week=2026-12-21")
    const sourceSelect =
      await screen.findByLabelText<HTMLSelectElement>("Shift saya")
    // Must not stick onto entry 10 while week 2026-12-21 is still loading
    expect(sourceSelect.value).toBe("")

    await act(async () => {
      resolveNextWeek({
        week_start: "2026-12-21",
        server_time: "2026-12-18T10:00:00Z",
        days: [
          {
            work_date: "2026-12-22",
            scheduled_start: "2026-12-22T13:00:00+07:00",
            status: "scheduled",
            outlet: { id: 3, name: "Karangawen" },
            shift: EVENING_SHIFT,
            provenance: { source: "published_roster", entry_id: 20 },
          },
        ],
      })
    })
    await waitFor(() => expect(sourceSelect.value).toBe("20"))

    // Verify load error when weeks fail instead of empty copy
    cleanup()
    resetSwrCache()
    failWeeks = true
    mountRequestsRouter("/requests?buat=tukar")
    expect(
      await screen.findByText("Jadwal shift belum dapat dimuat.")
    ).toBeTruthy()
    expect(screen.getByRole("button", { name: "Coba lagi" })).toBeTruthy()
    expect(screen.queryByText(/Belum ada shift/)).toBeNull()
  })

  it("navigates cleanly with history back, replaces on submit, and stays without discard prompt while submitting", async () => {
    let resolveSubmit!: (value: unknown) => void
    state.request.mockImplementation(
      async (path: string, init?: RequestInit) => {
        if (path === "/auth/me") return defaultSession()
        if (path === "/attendance/me/requests" && init?.method === "POST") {
          return new Promise((resolve) => {
            resolveSubmit = resolve
          })
        }
        if (path === "/attendance/me/requests") {
          return {
            requests: [],
            request_access: {
              status: "available",
              linked: true,
              can_submit: true,
            },
            reconstruction_outlets: [],
          }
        }
        if (path === "/management/scheduling/me/changes") {
          return {
            employee_id: 42,
            requests: [],
            server_now: "2026-12-18T10:00:00Z",
          }
        }
        throw new Error(`Unexpected ${path}`)
      }
    )

    const { router, history, unmount } = mountRequestsRouter("/requests", true)
    try {
      await screen.findByRole("heading", { name: "Permintaan" })
      fireEvent.click(screen.getByRole("button", { name: "Ajukan" }))
      await screen.findByRole("heading", { name: "Ajukan permintaan" })
      fireEvent.click(screen.getByRole("button", { name: /Izin/ }))
      await screen.findByRole("heading", {
        name: "Ajukan izin, sakit, atau cuti",
      })

      // Dirty form -> header Back asks once via blocker -> Buang pops history back to ?buat=pilih
      fireEvent.change(screen.getByLabelText("Mulai"), {
        target: { value: "2026-12-20" },
      })
      fireEvent.change(screen.getByLabelText("Alasan"), {
        target: { value: "Keperluan pribadi" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Kembali" }))
      await screen.findByRole("heading", { name: "Buang isian?" })
      fireEvent.click(screen.getByRole("button", { name: "Buang" }))
      await screen.findByRole("heading", { name: "Ajukan permintaan" })
      expect(router.state.location.searchStr).toContain("buat=pilih")

      // Re-enter izin -> start in-flight submit -> clicking Back must NOT offer Buang
      fireEvent.click(screen.getByRole("button", { name: /Izin/ }))
      await screen.findByRole("heading", {
        name: "Ajukan izin, sakit, atau cuti",
      })
      fireEvent.change(screen.getByLabelText("Mulai"), {
        target: { value: "2026-12-20" },
      })
      fireEvent.change(screen.getByLabelText("Alasan"), {
        target: { value: "Keperluan pribadi" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Kirim permintaan" }))

      fireEvent.click(screen.getByRole("button", { name: "Kembali" }))
      expect(screen.queryByRole("heading", { name: "Buang isian?" })).toBeNull()
      expect(
        screen.getByRole("heading", { name: "Ajukan izin, sakit, atau cuti" })
      ).toBeTruthy()

      // Finish submit -> replaces history back to /requests with single toast and no notice card
      await act(async () => {
        resolveSubmit({ id: 99, type: "leave", status: "pending" })
      })
      await screen.findByRole("heading", { name: "Permintaan" })
      expect(state.success).toHaveBeenCalledTimes(1)
      expect(
        screen.queryByRole("heading", { name: "Status permintaan" })
      ).toBeNull()

      // Going back from /requests must go to ?buat=pilih, NOT reopen the submitted form
      await act(async () => {
        router.history.back()
      })
      await screen.findByRole("heading", { name: "Ajukan permintaan" })
    } finally {
      unmount()
      history.destroy()
    }
  })

  it("excludes legacy and already-started shifts from swap and sends Idempotency-Key for replacement and swap", async () => {
    state.request.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return defaultSession()
      if (path === "/attendance/me/requests") return { requests: [] }
      if (path === "/management/scheduling/me/changes") {
        return { requests: [], server_now: "2026-12-18T10:00:00Z" }
      }
      if (path.startsWith("/management/scheduling/me/week?")) {
        return {
          week_start: "2026-12-14",
          server_time: "2026-12-18T10:00:00Z",
          days: [
            {
              work_date: "2026-12-19",
              scheduled_start: "2026-12-19T08:00:00+07:00",
              status: "scheduled",
              outlet: { id: 3, name: "Karangawen" },
              shift: MORNING_SHIFT,
              provenance: { source: "legacy", entry_id: 10 },
            },
            {
              work_date: "2026-12-18",
              scheduled_start: "2026-12-18T08:00:00+07:00",
              status: "scheduled",
              outlet: { id: 3, name: "Karangawen" },
              shift: MORNING_SHIFT,
              provenance: { source: "published_roster", entry_id: 11 },
            },
          ],
        }
      }
      throw new Error(`Unexpected ${path}`)
    })

    const first = mountRequestsRouter("/requests?buat=tukar")
    await screen.findByText(
      "Belum ada shift terjadwal yang bisa ditukar pada minggu ini atau minggu depan."
    )
    first.unmount()
    first.history.destroy()

    resetEmployeeCache()
    const posts: Array<{ path: string; options: unknown }> = []
    state.request.mockImplementation(
      async (path: string, options?: unknown) => {
        const method = (options as { method?: string } | undefined)?.method
        if (method === "POST") {
          posts.push({ path, options })
          return { id: 101, kind: "replacement", status: "pending" }
        }
        if (path === "/auth/me") return defaultSession()
        if (path === "/attendance/me/requests") return { requests: [] }
        if (path === "/management/scheduling/me/changes") {
          return { requests: [], server_now: "2026-12-18T10:00:00Z" }
        }
        if (path.includes("/options?")) {
          return {
            recipients: [
              {
                id: 2,
                name: "Rekan B",
                shifts: [
                  { entry_id: 20, date: "2026-12-20", shift: MORNING_SHIFT },
                ],
              },
            ],
          }
        }
        if (path.startsWith("/management/scheduling/me/week?")) {
          return {
            week_start: "2026-12-14",
            server_time: "2026-12-18T10:00:00Z",
            days: [
              {
                work_date: "2026-12-19",
                scheduled_start: "2026-12-19T08:00:00+07:00",
                status: "scheduled",
                outlet: { id: 3, name: "Karangawen" },
                shift: MORNING_SHIFT,
                provenance: { source: "published_roster", entry_id: 10 },
              },
            ],
          }
        }
        throw new Error(`Unexpected ${path}`)
      }
    )

    const second = mountRequestsRouter("/requests?buat=tukar")
    await screen.findByRole("option", { name: "Rekan B" })
    fireEvent.change(screen.getByLabelText("Rekan"), {
      target: { value: "2" },
    })
    fireEvent.change(screen.getByLabelText("Alasan"), {
      target: { value: "Urusan keluarga" },
    })
    // Swap mode requires target shift first
    fireEvent.click(screen.getByRole("button", { name: "Kirim permintaan" }))
    await screen.findByText("Pilih shift rekan.")
    expect(posts).toHaveLength(0)

    // Switch to replacement -> submits without target_entry_id and with Idempotency-Key
    fireEvent.click(screen.getByRole("radio", { name: "Minta pengganti" }))
    fireEvent.click(screen.getByRole("button", { name: "Kirim permintaan" }))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toEqual({
      path: "/management/scheduling/me/changes",
      options: expect.objectContaining({
        method: "POST",
        body: {
          kind: "replacement",
          source_entry_id: 10,
          recipient_id: 2,
          reason: "Urusan keluarga",
        },
        headers: { "Idempotency-Key": expect.any(String) },
      }),
    })
    second.unmount()
    second.history.destroy()

    // Swap mode with target_entry_id selected sends kind: "swap" + target_entry_id
    resetEmployeeCache()
    posts.length = 0
    const third = mountRequestsRouter("/requests?buat=tukar")
    await screen.findByRole("option", { name: "Rekan B" })
    fireEvent.change(screen.getByLabelText("Rekan"), {
      target: { value: "2" },
    })
    fireEvent.change(screen.getByLabelText("Shift rekan"), {
      target: { value: "20" },
    })
    fireEvent.change(screen.getByLabelText("Alasan"), {
      target: { value: "Tukar jadwal" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Kirim permintaan" }))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toEqual({
      path: "/management/scheduling/me/changes",
      options: expect.objectContaining({
        method: "POST",
        body: {
          kind: "swap",
          source_entry_id: 10,
          recipient_id: 2,
          target_entry_id: 20,
          reason: "Tukar jadwal",
        },
        headers: { "Idempotency-Key": expect.any(String) },
      }),
    })
    third.unmount()
    third.history.destroy()
  })
})
