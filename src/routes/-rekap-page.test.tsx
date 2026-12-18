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

const { apiRequest, downloadApiFile, logout } = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  downloadApiFile: vi.fn().mockResolvedValue(undefined),
  logout: vi.fn().mockResolvedValue(undefined),
}))

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiRequest,
  downloadApiFile,
}))
vi.mock("@/components/management-sidebar", () => ({
  useLogout: () => ({ busy: false, error: "", logout }),
}))
vi.mock("@/routes/rekap/-data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/routes/rekap/-data")>()),
  wibToday: () => "2026-11-30",
}))

import { resetBackofficeCache } from "@/components/backoffice/backoffice-session-state"
import { ApiError } from "@/lib/api"
import { resetSwrCache } from "@/lib/backoffice/swr-cache"
import {
  CORRECTION_PENDING,
  CSV_DOWNLOADED,
  OWNER_UPDATED,
  RekapPage,
  SUPERVISOR_UPDATED,
} from "@/routes/rekap/-page"

const originalLocation = window.location

function session(roles: string[]) {
  return {
    user: { id: 1, name: "Sari Pemilik", email: "sari@example.test" },
    features: { kiosk_enabled: false },
    memberships: [],
    active_membership: {
      id: 3,
      tenant: { id: 2, name: "Kopi Contoh" },
      roles,
    },
  }
}

const OWNER = session(["owner"])
const SUPERVISOR = session(["supervisor"])

/** One report row shaped like `AttendanceReportingService::shapeRows`. */
function row(overrides: Record<string, unknown> = {}) {
  return {
    work_date: "2026-11-24",
    employee: { id: 11, name: "Karyawan Satu" },
    outlets: [{ id: 3, name: "Outlet Utama" }],
    sessions: [
      {
        id: 250,
        timezone: "Asia/Jakarta",
        recording_status: "closed",
        effective: {
          check_in_at: "2026-11-24T01:00:00+00:00",
          check_out_at: "2026-11-24T10:00:00+00:00",
          duration_seconds: 32_400,
        },
        events: [
          {
            id: 901,
            type: "check_in",
            origin: "personal",
            recorded_at: "2026-11-24T01:00:00+00:00",
            available: true,
            expires_at: "2027-02-26T01:00:00+00:00",
            accuracy_meters: 10,
            distance_meters: 55.6,
          },
        ],
        correction: null,
      },
    ],
    effective_duration_seconds: 32_400,
    review: { status: "none", indicators: [], unreviewed_indicators: [] },
    ...overrides,
  }
}

/** A recorded day with no checkout: the "Tutup absen keluar" case. */
function openRowFixture() {
  return row({
    sessions: [
      {
        ...row().sessions[0],
        effective: {
          check_in_at: "2026-11-24T01:00:00+00:00",
          check_out_at: null,
          duration_seconds: null,
        },
        events: [row().sessions[0].events[0]],
      },
    ],
    effective_duration_seconds: null,
    review: {
      status: "pending",
      indicators: ["missing_checkout"],
      unreviewed_indicators: ["missing_checkout"],
    },
  })
}

function reportPage(rows: unknown[]) {
  return {
    data: rows,
    pagination: { current_page: 1, last_page: 1, has_more: false },
  }
}

/** Routes apiRequest by path; each test overrides what it needs. */
function routeApi(
  rows: unknown[],
  sessionPayload: unknown,
  healthOutlets: Array<{
    outlet_id: number
    name: string
    active: boolean
  }> = []
) {
  apiRequest.mockImplementation(async (path: string) => {
    if (path === "/auth/me") return sessionPayload
    if (path.startsWith("/management/reports/attendance"))
      return reportPage(rows)
    if (path === "/management/scheduling/health") {
      return {
        generated_at: "2026-11-24T02:00:00Z",
        timezone: "Asia/Jakarta",
        outlets: healthOutlets.map((outlet) => ({
          ...outlet,
          planner_start_on: outlet.active ? "2026-11-16" : null,
          this_week: { week_start: "2026-11-23", status: "published" },
          next_week: {
            week_start: "2026-11-30",
            status: "published",
            deficits: [],
          },
          unscheduled_employees: [],
          unscheduled_sessions_this_week: 0,
        })),
      }
    }
    throw new Error(`unexpected request ${path}`)
  })
}

beforeEach(() => {
  resetBackofficeCache()
  resetSwrCache()
  apiRequest.mockReset()
  downloadApiFile.mockClear()
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...originalLocation, assign: vi.fn() },
  })
})
afterEach(() => {
  cleanup()
  Object.defineProperty(window, "location", {
    configurable: true,
    value: originalLocation,
  })
})

async function openRow() {
  const button = await screen.findByRole("button", {
    name: "Karyawan Satu, lihat rincian harian",
  })
  fireEvent.click(button)
  return screen.getByRole("region", { name: /Karyawan Satu/ })
}

describe("production Rekap page", () => {
  it("loads every page of the report and renders the grouped rows", async () => {
    const pages = [
      {
        ...reportPage([row()]),
        pagination: { current_page: 1, last_page: 2, has_more: true },
      },
      {
        data: [
          row({
            work_date: "2026-11-25",
            sessions: [
              {
                ...row().sessions[0],
                id: 251,
                effective: {
                  check_in_at: "2026-11-25T01:00:00+00:00",
                  check_out_at: null,
                  duration_seconds: 0,
                },
                events: [],
              },
            ],
            effective_duration_seconds: 0,
            review: {
              status: "pending",
              indicators: ["missing_checkout"],
              unreviewed_indicators: ["missing_checkout"],
            },
          }),
        ],
        pagination: { current_page: 2, last_page: 2, has_more: false },
      },
    ]
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return OWNER
      if (path.startsWith("/management/reports/attendance")) {
        const page = Number(new URLSearchParams(path.split("?")[1]).get("page"))
        return pages[Math.min(page, pages.length) - 1]
      }
      throw new Error(`unexpected request ${path}`)
    })

    render(<RekapPage />)
    expect(
      await screen.findByRole("button", {
        name: "Karyawan Satu, lihat rincian harian",
      })
    ).toBeTruthy()
    // per_page 500; page 1 reveals the page count, the rest follow in parallel.
    const reportCalls = apiRequest.mock.calls.filter(([path]) =>
      String(path).startsWith("/management/reports/attendance")
    )
    expect(reportCalls).toHaveLength(2)
    expect(String(reportCalls[0][0])).toContain("per_page=500")
    expect(String(reportCalls[1][0])).toContain("page=2")
    // Two days for one employee: the KPI counts both, one needs a look.
    const kpis = screen.getByRole("region", { name: "Ringkasan periode" })
    expect(kpis.textContent).toContain("Hari masuk2")
    expect(kpis.textContent).toContain("Perlu dicek1")
  })

  it("groups weeks, toggles empty days and expands only one evidence row", async () => {
    routeApi(
      [
        row(),
        row({
          work_date: "2026-11-25",
          sessions: [
            {
              ...row().sessions[0],
              id: 251,
              effective: {
                check_in_at: "2026-11-25T01:00:00+00:00",
                check_out_at: "2026-11-25T10:00:00+00:00",
                duration_seconds: 32_400,
              },
              events: [],
            },
          ],
        }),
      ],
      OWNER
    )
    render(<RekapPage />)
    const detail = await openRow()
    expect(detail.querySelector('[data-date="2026-11-24"]')).not.toBeNull()
    expect(detail.querySelector('[data-date="2026-11-01"]')).toBeNull()
    expect(
      within(detail).getByText(/Minggu 23–29 Nov · 2 hari · 18j 00m/)
    ).toBeTruthy()
    const toggle = within(detail).getByRole("switch", {
      name: /Tampilkan hari tanpa absen/,
    })
    expect(toggle.getAttribute("aria-checked")).toBe("false")
    fireEvent.click(toggle)
    expect(detail.querySelector('[data-date="2026-11-01"]')).not.toBeNull()
    const first = within(detail).getByRole("button", {
      name: /Buka bukti Sel 24 Nov/,
    })
    fireEvent.click(first)
    expect(first.getAttribute("aria-expanded")).toBe("true")
    expect(within(detail).getByText(/Jarak ke outlet 56 m/)).toBeTruthy()
    expect(within(detail).getByText(/Akurasi GPS ±10 m/)).toBeTruthy()
    const second = within(detail).getByRole("button", {
      name: /Buka bukti Rab 25 Nov/,
    })
    fireEvent.click(second)
    expect(second.getAttribute("aria-expanded")).toBe("true")
    expect(first.getAttribute("aria-expanded")).toBe("false")
    expect(detail.querySelectorAll('[id^="evidence-"]')).toHaveLength(1)
    expect(
      within(detail).getByRole("button", { name: "Tutup rincian" })
    ).toBeTruthy()
    expect(within(detail).getByRole("button", { name: "Kembali" })).toBeTruthy()
    expect(detail.parentElement?.className).toContain("fixed inset-0")
  })

  it("shows the empty state when the range has no rows", async () => {
    routeApi([], OWNER)
    render(<RekapPage />)
    expect(
      await screen.findByText("Belum ada absen di periode ini")
    ).toBeTruthy()
  })

  it("shows an error with Coba lagi, then recovers", async () => {
    let attempts = 0
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return OWNER
      if (path.startsWith("/management/reports/attendance")) {
        attempts += 1
        if (attempts === 1) throw new ApiError("Laporan sedang sibuk.", 500)
        return reportPage([row()])
      }
      throw new Error(`unexpected request ${path}`)
    })
    render(<RekapPage />)
    expect(await screen.findByText("Laporan sedang sibuk.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }))
    expect(
      await screen.findByRole("button", {
        name: "Karyawan Satu, lihat rincian harian",
      })
    ).toBeTruthy()
  })

  it("renders 403 as the inline no-access message, not a redirect", async () => {
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return SUPERVISOR
      if (path.startsWith("/management/reports/attendance"))
        throw new ApiError("Terlarang", 403)
      throw new Error(`unexpected request ${path}`)
    })
    render(<RekapPage />)
    expect(
      await screen.findByText("Anda tidak punya akses ke bagian ini.")
    ).toBeTruthy()
    expect(window.location.assign).not.toHaveBeenCalled()
  })

  it("hides the CSV action from a Supervisor and keeps it for the Owner", async () => {
    routeApi([row()], SUPERVISOR)
    const { unmount } = render(<RekapPage />)
    await screen.findByRole("button", {
      name: "Karyawan Satu, lihat rincian harian",
    })
    expect(screen.queryByRole("button", { name: "Unduh CSV" })).toBeNull()
    unmount()

    // A role switch is a new login: drop the cached session and page data so
    // the Owner mount re-reads them.
    resetBackofficeCache()
    routeApi([row()], OWNER)
    render(<RekapPage />)
    const download = await screen.findByRole("button", { name: "Unduh CSV" })
    // The button renders while the report loads but is disabled until then.
    await waitFor(() =>
      expect((download as HTMLButtonElement).disabled).toBe(false)
    )
    fireEvent.click(download)
    await waitFor(() => expect(downloadApiFile).toHaveBeenCalledTimes(1), {
      timeout: 4000,
    })
    expect(String(downloadApiFile.mock.calls[0][0])).toContain(
      "/management/reports/attendance.csv"
    )
  })

  it("never shows the preview fixture outlet names", async () => {
    // The API answers with real (synthetic) outlet names only.
    const reportRow = row({
      outlets: [{ id: 3, name: "Pusat" }],
    })
    routeApi([reportRow], OWNER)
    render(<RekapPage />)
    // Wait until the outlet select is populated with the loaded dataset.
    const select = (await screen.findByLabelText(
      "Filter outlet"
    )) as HTMLSelectElement
    await waitFor(() =>
      expect(
        Array.from(select.options).map((option) => option.textContent)
      ).toContain("Pusat")
    )
    const optionNames = Array.from(select.options).map(
      (option) => option.textContent
    )
    for (const fixture of ["Outlet Utara", "Outlet Selatan", "Outlet Timur"]) {
      expect(optionNames).not.toContain(fixture)
    }
  })

  it("disables the outlet filter and lists only Semua outlet while loading", async () => {
    let release: (value: unknown) => void = () => undefined
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return OWNER
      if (path.startsWith("/management/reports/attendance"))
        return new Promise((resolve) => {
          release = resolve
        })
      throw new Error(`unexpected request ${path}`)
    })
    render(<RekapPage />)
    const select = (await screen.findByLabelText(
      "Filter outlet"
    )) as HTMLSelectElement
    // While the first report page is in flight the filter is inert.
    expect(select.disabled).toBe(true)
    expect(
      Array.from(select.options).map((option) => option.textContent)
    ).toEqual(["Semua outlet"])
    release(reportPage([row({ outlets: [{ id: 3, name: "Pusat" }] })]))
    await waitFor(() => expect(select.disabled).toBe(false))
    await waitFor(() =>
      expect(
        Array.from(select.options).map((option) => option.textContent)
      ).toContain("Pusat")
    )
  })

  it("confirms a successful CSV export with the shared backoffice toast", async () => {
    routeApi([row()], OWNER)
    render(<RekapPage />)
    const download = await screen.findByRole("button", { name: "Unduh CSV" })
    await waitFor(() =>
      expect((download as HTMLButtonElement).disabled).toBe(false)
    )

    fireEvent.click(download)
    await waitFor(() => expect(downloadApiFile).toHaveBeenCalledTimes(1), {
      timeout: 4000,
    })

    // The toast region is always mounted; the message appears only on success.
    const toast = document.querySelector(
      "[data-backoffice-toast]"
    ) as HTMLElement | null
    expect(toast).not.toBeNull()
    expect(toast?.textContent).toContain(CSV_DOWNLOADED)
    expect(CSV_DOWNLOADED).toBe("CSV rekap diunduh")
  })

  it("keeps the toast away when the CSV export fails", async () => {
    routeApi([row()], OWNER)
    downloadApiFile.mockRejectedValueOnce(
      new ApiError("Gagal menyiapkan CSV.", 500)
    )
    render(<RekapPage />)
    const download = await screen.findByRole("button", { name: "Unduh CSV" })
    await waitFor(() =>
      expect((download as HTMLButtonElement).disabled).toBe(false)
    )

    fireEvent.click(download)
    await waitFor(() => expect(downloadApiFile).toHaveBeenCalledTimes(1), {
      timeout: 4000,
    })
    expect(document.querySelector("[data-backoffice-toast]")).toBeNull()
  })

  it("applies an Owner correction immediately, sends the exact body and refetches", async () => {
    let corrected = false
    apiRequest.mockImplementation(async (path: string, options?: unknown) => {
      if (path === "/auth/me") return OWNER
      if (path.startsWith("/management/reports/attendance"))
        return reportPage([
          corrected
            ? row({
                sessions: [
                  {
                    ...row().sessions[0],
                    correction: {
                      request_id: 9,
                      decision_id: 90,
                      actor_user_id: 1,
                      actor: { name: "Sari Pemilik", role: "owner" },
                      decided_at: "2026-11-24T11:00:00+00:00",
                      classification: "sensitive",
                      reason: "Lupa absen keluar",
                    },
                  },
                ],
              })
            : openRowFixture(),
        ])
      if (path === "/management/attendance/sessions/250/corrections") {
        corrected = true
        const body = (
          options as { body: Record<string, string>; headers: HeadersInit }
        ).body
        expect(body).toEqual({
          effective_check_out_at: "2026-11-24T17:00:00+07:00",
          reason: "Lupa absen keluar",
        })
        expect(
          (options as { headers: Record<string, string> }).headers[
            "Idempotency-Key"
          ]
        ).toMatch(/^[0-9a-f-]{36}$/i)
        return { applied: true, request: { id: 9, status: "approved" } }
      }
      throw new Error(`unexpected request ${path}`)
    })

    render(<RekapPage />)
    const detail = await openRow()
    fireEvent.click(
      within(detail).getByRole("button", { name: "Tutup absen keluar" })
    )
    const form = within(detail).getByRole("form", {
      name: /Tutup absen keluar/,
    })
    fireEvent.change(within(form).getByLabelText("Keluar"), {
      target: { value: "17:00" },
    })
    fireEvent.change(within(form).getByLabelText(/Alasan koreksi/), {
      target: { value: "Lupa absen keluar" },
    })
    fireEvent.click(
      within(form).getByRole("button", { name: "Simpan koreksi" })
    )
    expect(await screen.findByText(OWNER_UPDATED)).toBeTruthy()
    // Refetched, and the label comes from the data: the actor is this Owner.
    expect(await screen.findByText("Dikoreksi oleh Sari Pemilik")).toBeTruthy()
  })

  it("reports a routine Supervisor correction as applied by the Supervisor", async () => {
    let corrected = false
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return SUPERVISOR
      if (path.startsWith("/management/reports/attendance"))
        return reportPage([
          row(
            corrected
              ? {
                  sessions: [
                    {
                      ...row().sessions[0],
                      correction: {
                        request_id: 9,
                        decision_id: 90,
                        actor_user_id: 2,
                        actor: { name: "Bayu Supervisor", role: "supervisor" },
                        decided_at: "2026-11-24T11:00:00+00:00",
                        classification: "routine",
                        reason: "Absen keluar terlambat dicatat",
                      },
                    },
                  ],
                }
              : {}
          ),
        ])
      if (path === "/management/attendance/sessions/250/corrections") {
        corrected = true
        return { applied: true, request: { id: 9, status: "approved" } }
      }
      throw new Error(`unexpected request ${path}`)
    })

    render(<RekapPage />)
    const detail = await openRow()
    fireEvent.click(
      within(detail).getByRole("button", { name: "Buka bukti Sel 24 Nov" })
    )
    fireEvent.click(
      within(detail).getByRole("button", { name: "Ubah jam, Sel 24 Nov" })
    )
    const form = within(detail).getByRole("form", { name: /Ubah jam/ })
    fireEvent.change(within(form).getByLabelText("Keluar"), {
      target: { value: "16:00" },
    })
    fireEvent.change(within(form).getByLabelText(/Alasan koreksi/), {
      target: { value: "Absen keluar terlambat dicatat" },
    })
    fireEvent.click(
      within(form).getByRole("button", { name: "Simpan koreksi" })
    )
    expect(await screen.findByText(SUPERVISOR_UPDATED)).toBeTruthy()
    const region = await screen.findByRole("region", { name: /Karyawan Satu/ })
    // A Supervisor correction names the Supervisor the API resolved.
    const badge = within(region).getByText("Dikoreksi oleh Bayu Supervisor")
    expect(badge.getAttribute("title")).toBe("Supervisor")
    expect(within(region).queryByText("Dikoreksi manajemen")).toBeNull()
    expect(within(region).queryByText(/Diperbarui oleh Supervisor/)).toBeNull()
  })

  it("toasts a 202 Supervisor correction as awaiting the Owner, not applied", async () => {
    let pending = false
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return SUPERVISOR
      if (path.startsWith("/management/reports/attendance"))
        return reportPage([
          row(pending ? { pending_correction_request_ids: [9] } : {}),
        ])
      if (path === "/management/attendance/sessions/250/corrections") {
        pending = true
        return {
          applied: false,
          classification: "sensitive",
          request: { id: 9, status: "pending" },
        }
      }
      throw new Error(`unexpected request ${path}`)
    })

    render(<RekapPage />)
    const detail = await openRow()
    fireEvent.click(
      within(detail).getByRole("button", { name: "Buka bukti Sel 24 Nov" })
    )
    fireEvent.click(
      within(detail).getByRole("button", { name: "Ubah jam, Sel 24 Nov" })
    )
    const form = within(detail).getByRole("form", { name: /Ubah jam/ })
    fireEvent.change(within(form).getByLabelText("Keluar"), {
      target: { value: "16:00" },
    })
    fireEvent.change(within(form).getByLabelText(/Alasan koreksi/), {
      target: { value: "Absen keluar terlambat dicatat" },
    })
    fireEvent.click(
      within(form).getByRole("button", { name: "Simpan koreksi" })
    )
    expect(await screen.findByText(CORRECTION_PENDING)).toBeTruthy()
    expect(screen.queryByText(SUPERVISOR_UPDATED)).toBeNull()
    // The day shows the waiting badge, and the new times are not shown as applied.
    const region = await screen.findByRole("region", { name: /Karyawan Satu/ })
    expect(within(region).getByText("Menunggu persetujuan Owner")).toBeTruthy()
  })

  it("offers Urungkan only when the response names the applied decision", async () => {
    let corrected = false
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return OWNER
      if (path.startsWith("/management/reports/attendance"))
        return reportPage([corrected ? row() : openRowFixture()])
      if (path === "/management/attendance/sessions/250/corrections") {
        corrected = true
        return {
          applied: true,
          request: {
            id: 9,
            status: "approved",
            decision_history: [{ id: 90, action: "approved" }],
          },
        }
      }
      if (path === "/management/approvals/9/reversal") {
        corrected = false
        return { request: { id: 9, status: "reversed" } }
      }
      throw new Error(`unexpected request ${path}`)
    })

    render(<RekapPage />)
    const detail = await openRow()
    fireEvent.click(
      within(detail).getByRole("button", { name: "Tutup absen keluar" })
    )
    const form = within(detail).getByRole("form", {
      name: /Tutup absen keluar/,
    })
    fireEvent.change(within(form).getByLabelText("Keluar"), {
      target: { value: "17:00" },
    })
    fireEvent.change(within(form).getByLabelText(/Alasan koreksi/), {
      target: { value: "Lupa absen keluar" },
    })
    fireEvent.click(
      within(form).getByRole("button", { name: "Simpan koreksi" })
    )
    const undo = await screen.findByRole("button", { name: "Batalkan" })
    fireEvent.click(undo)
    await waitFor(() =>
      expect(
        apiRequest.mock.calls.some(
          ([path]) => path === "/management/approvals/9/reversal"
        )
      ).toBe(true)
    )
    const reversal = apiRequest.mock.calls.find(
      ([path]) => path === "/management/approvals/9/reversal"
    )
    expect((reversal?.[1] as { body: unknown }).body).toEqual({
      decision_id: 90,
      reason: "Dibatalkan dari Rekap",
    })
  })

  it("shows the API's 422 message inline next to the correction", async () => {
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return OWNER
      if (path.startsWith("/management/reports/attendance"))
        return reportPage([openRowFixture()])
      if (path === "/management/attendance/sessions/250/corrections")
        throw new ApiError("Data tidak valid.", 422, undefined, {
          effective_check_out_at: ["Waktu checkout harus setelah check-in."],
        })
      throw new Error(`unexpected request ${path}`)
    })

    render(<RekapPage />)
    const detail = await openRow()
    fireEvent.click(
      within(detail).getByRole("button", { name: "Tutup absen keluar" })
    )
    const form = within(detail).getByRole("form", {
      name: /Tutup absen keluar/,
    })
    fireEvent.change(within(form).getByLabelText("Keluar"), {
      target: { value: "17:00" },
    })
    fireEvent.change(within(form).getByLabelText(/Alasan koreksi/), {
      target: { value: "Lupa absen keluar" },
    })
    fireEvent.click(
      within(form).getByRole("button", { name: "Simpan koreksi" })
    )
    const alert = await within(form).findByRole("alert")
    expect(alert.textContent).toContain(
      "Waktu checkout harus setelah check-in."
    )
    // The form stays open so the manager can fix it.
    expect(
      screen.getByRole("form", { name: /Tutup absen keluar/ })
    ).toBeTruthy()
  })

  it("shows a Supervisor's out-of-scope 403 inline", async () => {
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return SUPERVISOR
      if (path.startsWith("/management/reports/attendance"))
        return reportPage([openRowFixture()])
      if (path === "/management/attendance/sessions/250/corrections")
        throw new ApiError(
          "Sesi tidak tersedia dalam cakupan Outlet Anda.",
          403
        )
      throw new Error(`unexpected request ${path}`)
    })

    render(<RekapPage />)
    const detail = await openRow()
    fireEvent.click(
      within(detail).getByRole("button", { name: "Tutup absen keluar" })
    )
    const form = within(detail).getByRole("form", {
      name: /Tutup absen keluar/,
    })
    fireEvent.change(within(form).getByLabelText("Keluar"), {
      target: { value: "17:00" },
    })
    fireEvent.change(within(form).getByLabelText(/Alasan koreksi/), {
      target: { value: "Lupa absen keluar" },
    })
    fireEvent.click(
      within(form).getByRole("button", { name: "Simpan koreksi" })
    )
    expect(
      await within(form).findByText(
        "Sesi tidak tersedia dalam cakupan Outlet Anda."
      )
    ).toBeTruthy()
  })

  it("disables the submit while the write is pending", async () => {
    let release: (value: unknown) => void = () => undefined
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return OWNER
      if (path.startsWith("/management/reports/attendance"))
        return reportPage([openRowFixture()])
      if (path === "/management/attendance/sessions/250/corrections")
        return new Promise((resolve) => {
          release = resolve
        })
      throw new Error(`unexpected request ${path}`)
    })

    render(<RekapPage />)
    const detail = await openRow()
    fireEvent.click(
      within(detail).getByRole("button", { name: "Tutup absen keluar" })
    )
    const form = within(detail).getByRole("form", {
      name: /Tutup absen keluar/,
    })
    fireEvent.change(within(form).getByLabelText("Keluar"), {
      target: { value: "17:00" },
    })
    fireEvent.change(within(form).getByLabelText(/Alasan koreksi/), {
      target: { value: "Lupa absen keluar" },
    })
    fireEvent.click(
      within(form).getByRole("button", { name: "Simpan koreksi" })
    )
    await waitFor(() =>
      expect(
        within(form).getByRole("button", { name: "Menyimpan…" })
      ).toHaveProperty("disabled", true)
    )
    release({ applied: true, request: { id: 9, status: "approved" } })
  })

  it("preselects the employee named by ?employee_id (the Karyawan alias)", async () => {
    routeApi([row(), row({ work_date: "2026-11-23" })], OWNER)
    render(<RekapPage search={{ employee_id: "11" }} />)
    expect(
      await within(
        await screen.findByRole("region", { name: /Karyawan Satu/ })
      ).getByRole("heading", { name: "Karyawan Satu" })
    ).toBeTruthy()
  })

  it("opens the Hari ini `employee` + `date` deep link on that day", async () => {
    routeApi([row()], OWNER)
    render(<RekapPage search={{ employee: "11", date: "2026-11-24" }} />)
    const detail = await screen.findByRole("region", { name: /Karyawan Satu/ })
    expect(
      within(detail).getByRole("heading", { name: "Karyawan Satu" })
    ).toBeTruthy()
    // The requested day is highlighted.
    expect(
      detail
        .querySelector('[data-date="2026-11-24"]')
        ?.getAttribute("data-highlighted")
    ).toBe("true")
    // The range covers the date (a 31-day window ending on it).
    const call = apiRequest.mock.calls.find(([path]) =>
      String(path).startsWith("/management/reports/attendance")
    )
    expect(String(call?.[0])).toContain("from=2026-10-25")
    expect(String(call?.[0])).toContain("to=2026-11-24")
  })

  it("opens the first employee with a session when only `date` is given", async () => {
    routeApi(
      [
        row({ work_date: "2026-11-20" }),
        row({
          work_date: "2026-11-24",
          employee: { id: 12, name: "Karyawan Dua" },
        }),
      ],
      OWNER
    )
    render(<RekapPage search={{ date: "2026-11-24" }} />)
    // Karyawan Satu has no session on 24 Nov; Dua does, so Dua opens.
    const detail = await screen.findByRole("region", { name: /Karyawan Dua/ })
    expect(
      within(detail).getByRole("heading", { name: "Karyawan Dua" })
    ).toBeTruthy()
  })

  it("drops invalid deep-link values silently and falls back", async () => {
    routeApi([row()], OWNER)
    render(
      <RekapPage
        search={{
          employee: "abc",
          date: "2026-11-31",
          from: "2026-10-01",
          to: "2026-11-24",
          status: "mangkir",
        }}
      />
    )
    // Nothing is preselected and the month preset loads.
    expect(
      await screen.findByRole("button", {
        name: "Karyawan Satu, lihat rincian harian",
      })
    ).toBeTruthy()
    expect(screen.queryByRole("region", { name: /Karyawan Satu$/ })).toBeNull()
    const call = apiRequest.mock.calls.find(([path]) =>
      String(path).startsWith("/management/reports/attendance")
    )
    const requested = new URL(String(call?.[0]), "http://x")
    // The over-wide range and unknown status were dropped.
    expect(requested.searchParams.get("status")).toBeNull()
    expect(requested.searchParams.get("from")).not.toBe("2026-10-01")
  })

  it("labels a production correction neutrally when the actor cannot be named", async () => {
    let corrected = false
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") return OWNER
      if (path.startsWith("/management/reports/attendance"))
        return reportPage([
          corrected
            ? row({
                sessions: [
                  {
                    ...row().sessions[0],
                    correction: {
                      request_id: 9,
                      decision_id: 90,
                      // A different user than the signed-in Owner.
                      actor_user_id: 99,
                      actor: null,
                      decided_at: "2026-11-24T11:00:00+00:00",
                      classification: "routine",
                      reason: "Lupa absen keluar",
                    },
                  },
                ],
              })
            : openRowFixture(),
        ])
      if (path === "/management/attendance/sessions/250/corrections") {
        corrected = true
        return { applied: true, request: { id: 9, status: "approved" } }
      }
      throw new Error(`unexpected request ${path}`)
    })

    render(<RekapPage />)
    const detail = await openRow()
    fireEvent.click(
      within(detail).getByRole("button", { name: "Tutup absen keluar" })
    )
    const form = within(detail).getByRole("form", {
      name: /Tutup absen keluar/,
    })
    fireEvent.change(within(form).getByLabelText("Keluar"), {
      target: { value: "17:00" },
    })
    fireEvent.change(within(form).getByLabelText(/Alasan koreksi/), {
      target: { value: "Lupa absen keluar" },
    })
    fireEvent.click(
      within(form).getByRole("button", { name: "Simpan koreksi" })
    )
    expect(await screen.findByText("Dikoreksi manajemen")).toBeTruthy()
    // Neither role is guessed, even though the classification was "routine".
    expect(screen.queryByText(/Diperbarui oleh Supervisor/)).toBeNull()
    expect(screen.queryByText(/Diperbarui oleh Owner/)).toBeNull()
  })

  it("renders Tanpa jadwal as a link to Jadwal when the outlet is active in health, and plain text when inactive", async () => {
    const unscheduledRow = row({
      work_date: "2026-11-25",
      review: { status: "resolved", indicators: ["duration_unscheduled"] },
    })

    // Active outlet -> link
    routeApi([unscheduledRow], OWNER, [
      { outlet_id: 3, name: "Outlet Utama", active: true },
    ])
    const { unmount } = render(<RekapPage />)
    const activeDetail = await openRow()
    const link = await within(activeDetail).findByRole("link", {
      name: "Tanpa jadwal",
    })
    expect(link.getAttribute("href")).toBe("/jadwal?outlet=3&week=2026-11-23")
    unmount()

    // Inactive outlet -> plain text, no link
    resetSwrCache()
    routeApi([unscheduledRow], OWNER, [
      { outlet_id: 3, name: "Outlet Utama", active: false },
    ])
    render(<RekapPage />)
    const inactiveDetail = await openRow()
    expect(await within(inactiveDetail).findByText("Tanpa jadwal")).toBeTruthy()
    expect(
      within(inactiveDetail).queryByRole("link", { name: "Tanpa jadwal" })
    ).toBeNull()
  })
})
