// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import type { ComponentType, ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { resetEmployeeCache } from "@/components/employee/employee-session-store"
import {
  correctionHref,
  correctionSearch,
  type PersonalCorrectionOptions,
} from "@/lib/attendance-correction-navigation"

const state = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  request: vi.fn(),
  navigate: vi.fn(async (next: { search?: Record<string, unknown> }) => {
    state.search = next.search ?? {}
  }),
  requestRecords: [] as Array<Record<string, unknown>>,
  wide: false,
  postError: null as Error | null,
  postResponse: {} as Record<string, unknown>,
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
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...props }: { to: string; children?: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useBlocker: () => ({ status: "idle" }),
  useCanGoBack: () => false,
  useRouter: () => ({ history: { back: vi.fn() } }),
  createFileRoute: () => (options: { component: ComponentType }) => ({
    options,
    useSearch: () => state.search,
    useNavigate: () => state.navigate,
  }),
}))
vi.mock("@/components/employee-shell", () => ({
  EmployeeShell: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}))
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiRequest: state.request,
}))

import { Route } from "./_employee.requests"

const RequestsPage = Route.options.component as ComponentType

let options: PersonalCorrectionOptions
beforeEach(() => {
  resetEmployeeCache()
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: state.wide,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  })) as typeof window.matchMedia
  state.request.mockReset()
  state.navigate.mockClear()
  state.requestRecords = []
  state.wide = false
  state.postError = null
  state.postResponse = {}
  state.success.mockClear()
  state.error.mockClear()
  state.search = {}
  window.history.replaceState(null, "", "/requests")
  options = {
    tenant_id: 2,
    employee_id: 17,
    evaluated_at: "2026-11-06T01:00:00Z",
    sessions: [
      {
        session_id: 55,
        work_date: "2026-11-05",
        outlet: { id: 3, name: "Outlet asal" },
        correction_type: "missing_checkout",
        can_start: true,
        deadline: {
          exclusive_at: "2026-11-10T17:00:00Z",
          historical_timezone: "Asia/Jakarta",
          owner_required: false,
        },
      },
    ],
    reconstructions: [],
  }
  state.request.mockImplementation(
    async (path: string, requestOptions?: { method?: string }) => {
      if (requestOptions?.method === "POST") {
        if (state.postError) throw state.postError
        return state.postResponse
      }
      if (path === "/auth/me")
        return {
          user: { id: 7, name: "Karyawan QA", email: "fixture@example.test" },
          active_membership: {
            id: 19,
            tenant: { id: 2, name: "Organisasi QA" },
            roles: ["employee"],
          },
          memberships: [],
        }
      if (path === "/attendance/me/requests")
        return {
          requests: state.requestRecords,
          request_access: {
            status: "available",
            linked: true,
            can_submit: true,
          },
          reconstruction_outlets: [{ id: 3, name: "Outlet asal" }],
        }
      if (path === "/management/scheduling/me/changes")
        return {
          requests: [],
          server_now: "2026-11-06T01:00:00Z",
        }
      if (path.startsWith("/attendance/me/effective?"))
        return {
          correction_options: options,
          attendance: [
            {
              work_date: "2026-11-05",
              outcome: "present",
              sessions: [
                {
                  id: 55,
                  original: {
                    check_in_at: "2026-11-05T01:00:00Z",
                    check_out_at: null,
                    work_date: "2026-11-05",
                    outlet: { id: 3, name: "Outlet asal" },
                    events: [],
                  },
                  outlet: { id: 3, name: "Outlet asal" },
                  effective: {
                    work_date: "2026-11-05",
                    check_in_at: "2026-11-05T01:00:00Z",
                    check_out_at: null,
                    duration_seconds: null,
                    outlet_id: 3,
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
      throw new Error(`Unexpected fixture request ${path}`)
    }
  )
})
afterEach(cleanup)

function openContext() {
  state.search = correctionSearch(
    Object.fromEntries(
      new URL(correctionHref(options, options.sessions[0]), "http://localhost")
        .searchParams
    )
  )
  return render(<RequestsPage />)
}

describe("Requests correction context", () => {
  it("opens a reviewable owned draft and submits only the user-entered checkout correction", async () => {
    openContext()
    await screen.findByRole("heading", { name: "Ajukan koreksi absen" })
    expect(await screen.findByText("Kam 5 Nov")).toBeTruthy()
    expect(
      screen.getByText(
        "Tercatat masuk 08.00, keluar belum tercatat. Outlet asal"
      )
    ).toBeTruthy()
    expect(screen.queryByText("Sesi absen")).toBeNull()
    expect(screen.queryByText(/#55/)).toBeNull()
    expect(screen.queryByText("Jenis koreksi")).toBeNull()
    const deadlineLine = screen.getByText(/^Batas pengajuan /)
    expect(deadlineLine.textContent?.match(/Asia\/Jakarta/g)).toHaveLength(1)
    const checkout = screen.getByLabelText<HTMLInputElement>("Jam keluar")
    expect(checkout.value).toBe("")
    expect(screen.queryByLabelText("Jam masuk")).toBeNull()
    expect(
      state.request.mock.calls.some(([, request]) => request?.method === "POST")
    ).toBe(false)
    fireEvent.change(checkout, { target: { value: "2026-11-05T17:00" } })
    fireEvent.change(screen.getByLabelText("Alasan"), {
      target: { value: "Absen keluar terlewat." },
    })
    const form = document.getElementById("employee-request-form")
    if (!form) throw new Error("Correction form is missing")
    fireEvent.submit(form)
    await waitFor(() =>
      expect(
        state.request.mock.calls.some(
          ([, request]) => request?.method === "POST"
        )
      ).toBe(true)
    )
    const submitted = state.request.mock.calls.find(
      ([, request]) => request?.method === "POST"
    )
    expect(state.success).toHaveBeenCalledOnce()
    expect(submitted?.[1].body).toEqual({
      type: "attendance_correction",
      attendance_session_id: 55,
      effective_check_out_at: new Date("2026-11-05T17:00").toISOString(),
      reason: "Absen keluar terlewat.",
    })
  })

  it.each([
    "foreign",
    "expired",
    "invalid",
  ])("rejects a %s context using freshly loaded personal metadata", async (kind) => {
    state.search = correctionSearch(
      Object.fromEntries(
        new URL(
          correctionHref(options, options.sessions[0]),
          "http://localhost"
        ).searchParams
      )
    )
    if (kind === "foreign") state.search = { ...state.search, tenantId: 99 }
    if (kind === "expired") options.sessions[0].can_start = false
    if (kind === "invalid") state.search = { correction: "invalid" }
    render(<RequestsPage />)
    expect(
      await screen.findByText(/Konteks koreksi tidak tersedia/)
    ).toBeTruthy()
    expect(
      screen.queryByRole("heading", { name: "Ajukan koreksi absen" })
    ).toBeNull()
    expect(
      state.request.mock.calls.some(([, request]) => request?.method === "POST")
    ).toBe(false)
  })

  it("prefills reconstruction Work Date and Outlet without creating an attendance session", async () => {
    const reconstruction = {
      ...options.sessions[0],
      session_id: undefined,
      correction_type: "reconstruction" as const,
    }
    options.reconstructions = [reconstruction]
    state.search = correctionSearch(
      Object.fromEntries(
        new URL(correctionHref(options, reconstruction), "http://localhost")
          .searchParams
      )
    )
    render(<RequestsPage />)
    await screen.findByRole("heading", { name: "Ajukan koreksi absen" })
    expect(await screen.findByText("Kam 5 Nov", { exact: true })).toBeTruthy()
    expect(
      screen.getByText("Belum ada absen tercatat. Outlet asal", { exact: true })
    ).toBeTruthy()
    expect(
      state.request.mock.calls.some(([, request]) => request?.method === "POST")
    ).toBe(false)
  })

  it("groups request rows by status and restores focus after detail dismissal", async () => {
    state.requestRecords = [
      {
        id: 81,
        type: "attendance_correction",
        status: "pending",
        work_date: "2026-11-05",
        starts_on: null,
        ends_on: null,
        reason: "Absen keluar terlewat.",
        outlet: { id: 3, name: "Outlet asal" },
        details: { attendance_session_id: 55 },
        classification: "sensitive",
        correction: {
          original_values: {
            recorded: {
              check_in_at: "2026-11-05T01:00:00Z",
              check_out_at: null,
            },
          },
          proposed_values: {
            check_in_at: "2026-11-05T01:00:00Z",
            check_out_at: "2026-11-05T10:00:00Z",
          },
        },
        decision_history: [],
      },
      {
        id: 82,
        type: "leave",
        status: "pending",
        work_date: null,
        starts_on: "2026-11-10",
        ends_on: "2026-11-10",
        reason: "Cuti keluarga.",
        outlet: null,
        details: { category: "annual" },
        classification: null,
        decision_history: [],
      },
      {
        id: 83,
        type: "overtime",
        status: "approved",
        work_date: "2026-11-04",
        starts_on: null,
        ends_on: null,
        reason: "Penutupan outlet.",
        outlet: null,
        details: {},
        classification: null,
        decision_history: [],
      },
      {
        id: 84,
        type: "leave",
        status: "rejected",
        work_date: null,
        starts_on: "2026-11-01",
        ends_on: "2026-11-01",
        reason: "Jadwal tidak sesuai.",
        outlet: null,
        details: { category: "permission" },
        classification: null,
        decision_history: [],
      },
    ]
    render(<RequestsPage />)
    await screen.findByRole("heading", { name: "Permintaan" })
    const pendingHeading = await screen.findByRole("heading", {
      name: "Menunggu",
    })
    const completedHeading = screen.getByRole("heading", { name: "Selesai" })
    const pendingList = pendingHeading.parentElement?.querySelector("ol")
    const completedList = completedHeading.parentElement?.querySelector("ol")
    if (!pendingList || !completedList) throw new Error("Grouped lists missing")

    expect(within(pendingList).getAllByRole("button")).toHaveLength(2)
    expect(within(completedList).getAllByRole("button")).toHaveLength(2)
    expect(within(pendingList).getByText("Cuti")).toBeTruthy()
    expect(within(completedList).getByText("Disetujui")).toBeTruthy()
    expect(within(completedList).getByText("Ditolak")).toBeTruthy()

    const row = within(pendingList).getByRole("button", {
      name: /Koreksi absen\. Kam 5 Nov\. Menunggu persetujuan/,
    })
    const outside = screen.getByRole("button", { name: "Ajukan" })
    fireEvent.click(row)
    const detail = await screen.findByRole("dialog")
    expect(detail.getAttribute("aria-modal")).toBe("true")
    expect(detail.contains(document.activeElement)).toBe(true)
    expect(within(detail).getByText("Outlet asal")).toBeTruthy()
    expect(within(detail).queryByText("#55")).toBeNull()
    expect(
      within(detail).getByRole("table", { name: "Nilai asli dan usulan" })
    ).toBeTruthy()
    expect(
      detail.querySelector("[data-request-detail-scroll='true']")
    ).toBeTruthy()
    expect(
      state.request.mock.calls.some(([, request]) => request?.method === "POST")
    ).toBe(false)

    outside.focus()
    await waitFor(() =>
      expect(detail.contains(document.activeElement)).toBe(true)
    )
    fireEvent.keyDown(detail, { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(row))
  })

  it("uses the right-side detail panel at wider viewports", async () => {
    state.wide = true
    state.requestRecords = [
      {
        id: 85,
        type: "leave",
        status: "pending",
        work_date: null,
        starts_on: "2026-11-10",
        ends_on: "2026-11-10",
        reason: "Izin keluarga.",
        outlet: null,
        details: { category: "permission" },
        classification: null,
        decision_history: [],
      },
    ]
    render(<RequestsPage />)
    await screen.findByRole("heading", { name: "Menunggu" })
    const row = screen.getByRole("button", {
      name: /Izin\. Sel 10 Nov\. Menunggu persetujuan/,
    })
    fireEvent.click(row)
    const detail = await screen.findByRole("dialog")
    const panel = document.querySelector('[data-slot="sheet-content"]')
    expect(panel?.getAttribute("data-side")).toBe("right")
    expect(detail.hasAttribute("aria-modal")).toBe(false)
    const pageHeading = screen.getByRole("heading", { name: "Permintaan" })
    expect(pageHeading.closest("[aria-hidden='true']")).toBeNull()
    fireEvent.keyDown(detail, { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(row))
  })

  it("picks the backend-evaluated correction type when choosing a date without showing session ids", async () => {
    const view = render(<RequestsPage />)
    await screen.findByRole("heading", { name: "Permintaan" })
    fireEvent.click(await screen.findByRole("button", { name: "Ajukan" }))
    view.rerender(<RequestsPage />)
    fireEvent.click(
      await screen.findByRole("button", { name: "Koreksi absen" })
    )
    view.rerender(<RequestsPage />)
    expect(
      await screen.findByRole("heading", { name: "Ajukan koreksi absen" })
    ).toBeTruthy()

    const dateSelect = await screen.findByLabelText("Tanggal")
    fireEvent.change(dateSelect, { target: { value: "2026-11-05" } })

    expect(
      await screen.findByText(
        "Tercatat masuk 08.00, keluar belum tercatat. Outlet asal"
      )
    ).toBeTruthy()
    expect(screen.getByText(/^Batas pengajuan /)).toBeTruthy()
    expect(screen.getByLabelText("Jam keluar")).toBeTruthy()
    expect(screen.queryByText(/sesi #/i)).toBeNull()
    expect(
      state.request.mock.calls.some(([, request]) => request?.method === "POST")
    ).toBe(false)
  })

  it("shows an expired date as unselectable with reason and validates on submit", async () => {
    options.evaluated_at = "2026-11-10T17:00:00Z"
    options.sessions[0].deadline.exclusive_at = "2026-11-10T17:00:00Z"
    options.sessions[0].can_start = false
    const view = render(<RequestsPage />)
    await screen.findByRole("heading", { name: "Permintaan" })
    fireEvent.click(await screen.findByRole("button", { name: "Ajukan" }))
    view.rerender(<RequestsPage />)
    fireEvent.click(
      await screen.findByRole("button", { name: "Koreksi absen" })
    )
    view.rerender(<RequestsPage />)

    const expiredOption = await screen.findByRole<HTMLOptionElement>("option", {
      name: /Kam 5 Nov \(Batas waktu terlewati\)/,
    })
    expect(expiredOption.disabled).toBe(true)

    fireEvent.click(screen.getByRole("button", { name: "Kirim permintaan" }))
    expect(await screen.findByText("Pilih tanggal koreksi.")).toBeTruthy()
    expect(
      state.request.mock.calls.some(([, request]) => request?.method === "POST")
    ).toBe(false)
  })

  it("replays an uncertain attempt with the same idempotency key and payload", async () => {
    state.postError = new Error("response lost")
    const existingRequest = {
      id: 91,
      type: "attendance_correction",
      status: "pending",
      work_date: "2026-11-05",
      starts_on: null,
      ends_on: null,
      reason: "Absen keluar terlewat.",
      outlet: { id: 3, name: "Outlet asal" },
      details: { attendance_session_id: 55 },
      classification: "sensitive",
      correction: null,
      decision_history: [],
    }
    state.postResponse = { request: existingRequest }
    openContext()
    await screen.findByRole("heading", { name: "Ajukan koreksi absen" })
    fireEvent.change(await screen.findByLabelText("Jam keluar"), {
      target: { value: "2026-11-05T17:00" },
    })
    fireEvent.change(screen.getByLabelText("Alasan"), {
      target: { value: "Absen keluar terlewat." },
    })
    const form = document.getElementById("employee-request-form")
    if (!form) throw new Error("Correction form is missing")
    fireEvent.submit(form)
    const recoveryTitle = await screen.findByText("Pengajuan belum dipastikan")
    const recovery = recoveryTitle.closest('[role="alert"]') as HTMLElement
    expect(
      within(recovery).getByText("Pengajuan belum dipastikan")
    ).toBeTruthy()
    expect(within(recovery).getByText(/tidak diulang otomatis/i)).toBeTruthy()
    expect(
      state.request.mock.calls.filter(
        ([, request]) => request?.method === "POST"
      )
    ).toHaveLength(1)

    state.postError = null
    fireEvent.click(
      within(recovery).getByRole("button", {
        name: "Periksa status",
      })
    )
    await waitFor(() => expect(state.success).toHaveBeenCalledOnce())
    const posts = state.request.mock.calls.filter(
      ([, request]) => request?.method === "POST"
    )
    expect(posts).toHaveLength(2)
    expect(posts[0][1].headers["Idempotency-Key"]).toBe(
      posts[1][1].headers["Idempotency-Key"]
    )
    expect(posts[0][1].body).toEqual(posts[1][1].body)
  })
})
