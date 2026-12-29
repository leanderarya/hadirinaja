// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import type { ComponentType } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { apiRequest, toast, storedPhotos, storedMetadata } = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
  storedPhotos: new Map<string, unknown>(),
  storedMetadata: new Map<string, unknown>(),
}))

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { component: () => React.ReactNode }) => ({
    options,
  }),
}))
vi.mock("@/components/employee/employee-shell-bridge", () => ({
  // The layout-owned shell renders the published Outlet context in its
  // topbar; approximate that here so tests can read the outlet header.
  EmployeeChromePublisher: ({
    outletContext,
  }: {
    outletContext?: {
      outlets: Array<{ id: number; name: string }>
      selectedOutletName?: string | null
    }
  }) => (
    <p data-testid="outlet-header">
      {outletContext?.selectedOutletName ??
        (outletContext?.outlets.length === 1
          ? outletContext.outlets[0].name
          : null)}
    </p>
  ),
}))
vi.mock("@/components/employee-attendance-history", () => ({
  EmployeeAttendanceHistory: ({
    days,
    summary,
  }: {
    days?: Array<{ work_date: string }>
    summary?: { workedDays: number; totalMinutes: number | null } | null
  }) => (
    <section aria-label="Minggu ini">
      <h2>Minggu ini</h2>
      {summary ? (
        <p>
          {summary.workedDays} hari ·{" "}
          {summary.totalMinutes ?? "total belum tersedia"}
        </p>
      ) : null}
      {days?.length ? (
        <ol aria-label="Riwayat minggu ini, terbaru lebih dulu">
          {days.map((day) => (
            <li key={day.work_date}>
              <time dateTime={day.work_date}>{day.work_date}</time>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  ),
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
  apiRequest,
}))
vi.mock("@/lib/attendance-photo-recovery", () => ({
  loadPendingAttendancePhoto: vi.fn(
    async (
      key: string,
      identity: { userId: number; tenantId: number; employeeId: number }
    ) => {
      const stored = storedPhotos.get(key) as
        | Record<string, unknown>
        | undefined
      return stored &&
        stored.userId === identity.userId &&
        stored.tenantId === identity.tenantId &&
        stored.employeeId === identity.employeeId
        ? stored
        : null
    }
  ),
  removePendingAttendancePhoto: vi.fn(async (key: string) => {
    storedPhotos.delete(key)
  }),
  loadPendingAttendanceMetadata: vi.fn(
    (identity: { userId: number; tenantId: number; employeeId: number }) =>
      storedMetadata.get(
        `${identity.userId}.${identity.tenantId}.${identity.employeeId}`
      ) ?? null
  ),
  savePendingAttendanceMetadata: vi.fn(
    (record: { userId: number; tenantId: number; employeeId: number }) => {
      storedMetadata.set(
        `${record.userId}.${record.tenantId}.${record.employeeId}`,
        record
      )
    }
  ),
  removePendingAttendanceMetadata: vi.fn(
    (identity: { userId: number; tenantId: number; employeeId: number }) => {
      storedMetadata.delete(
        `${identity.userId}.${identity.tenantId}.${identity.employeeId}`
      )
    }
  ),
  removePhotosOutsideIdentity: vi.fn(
    async (
      identity: { userId: number; tenantId: number; employeeId: number } | null,
      protectedKey: string | null = null
    ) => {
      for (const [key, record] of storedPhotos) {
        const photo = record as {
          userId?: number
          tenantId?: number
          employeeId?: number
        }
        if (
          !identity ||
          photo.userId !== identity.userId ||
          photo.tenantId !== identity.tenantId ||
          photo.employeeId !== identity.employeeId ||
          key !== protectedKey
        ) {
          storedPhotos.delete(key)
        }
      }
    }
  ),
  clearAllPendingAttendancePhotos: vi.fn(async () => storedPhotos.clear()),
  captureLegacyPendingMetadata: vi.fn(),
  attendanceIdentityChangeEventName: vi.fn(
    () => "hadirinaja:attendance-identity-changing"
  ),
  attendanceIdentityChangeSignalKey: vi.fn(
    () => "hadirinaja.attendance.identity-change"
  ),
  prepareAttendanceIdentityChange: vi.fn(async () => {
    storedPhotos.clear()
    window.dispatchEvent(new Event("hadirinaja:attendance-identity-changing"))
  }),
  removeStaleAttendancePhotos: vi.fn(async () => undefined),
  savePendingAttendancePhoto: vi.fn(async (record: { key: string }) => {
    storedPhotos.set(record.key, record)
  }),
}))
vi.mock("@/lib/notifications", () => ({ notifications: toast }))

import { ApiError } from "@/lib/api"
import { prepareAttendanceIdentityChange } from "@/lib/attendance-photo-recovery"
import { Route } from "./_employee.attendance"

const AttendancePage = Route.options.component as ComponentType
function focusView(action = "Absen masuk") {
  const heading = screen.getByRole("heading", { name: action })
  const view = heading.closest<HTMLElement>('[data-verification-mode="focus"]')
  if (!view) throw new Error("Verification focus view was not rendered")
  return view
}

const employee = { id: 17, name: "Rani" }
const readyAttendance = {
  eligibility: { status: "eligible" },
  server_time: "2026-10-25T08:00:00Z",
  employee,
  outlets: [{ id: 3, name: "Outlet Pusat" }],
  selected_outlet_id: 3,
  schedule: {
    work_date: "2026-10-25",
    status: "scheduled",
    outlet: { id: 3, name: "Outlet Pusat" },
    timezone: "Asia/Jakarta",
    shift: { name: "Pagi", start_time: "08:00", end_time: "17:00" },
    scheduled_start: "2026-10-25T08:00:00+07:00",
    scheduled_end: "2026-10-25T17:00:00+07:00",
    outlet_operating: true,
    conflicts: [],
  },
  active_session: null,
  allowed_next_operation: "check_in",
  personal_location: {
    required: false,
    radius_meters: null,
    geofence_configured: false,
  },
  effective_attendance: [],
  recent_history: [],
}

const checkoutSession = {
  id: 51,
  status: "active",
  work_date: "2026-10-25",
  timezone: "Asia/Jakarta",
  check_in_at: "2026-10-25T08:05:00Z",
  check_out_at: null,
  outlet: readyAttendance.outlets[0],
  review_indicators: [],
}

const checkoutDestination = {
  id: 6,
  name: "Outlet Makassar",
  timezone: "Asia/Makassar",
  mode_allowed: true,
  personal_location: {
    required: true,
    radius_meters: 80,
    geofence_configured: true,
    latitude: -5.15,
    longitude: 119.43,
  },
}

const ineligibleCheckoutDestination = {
  id: 3,
  name: "Outlet Pusat",
  timezone: "Asia/Jakarta",
  mode_allowed: false,
  personal_location: {
    required: true,
    radius_meters: null,
    geofence_configured: false,
  },
}

const activeCheckout = {
  ...readyAttendance,
  outlets: [...readyAttendance.outlets, checkoutDestination],
  active_session: checkoutSession,
  allowed_next_operation: null,
  checkout_destination: null,
}

const track = { stop: vi.fn() }
const stream = { getTracks: () => [track] } as unknown as MediaStream
let videoReadyState: number = HTMLMediaElement.HAVE_ENOUGH_DATA

function setViewport(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: width,
  })
}

function installCamera() {
  videoReadyState = HTMLMediaElement.HAVE_ENOUGH_DATA
  Object.defineProperty(window, "isSecureContext", {
    configurable: true,
    value: true,
  })
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => stream) },
  })
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", {
    configurable: true,
    get: () => 640,
  })
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", {
    configurable: true,
    get: () => 480,
  })
  Object.defineProperty(HTMLVideoElement.prototype, "readyState", {
    configurable: true,
    get: () => videoReadyState,
  })
  vi.spyOn(HTMLVideoElement.prototype, "play").mockResolvedValue(undefined)
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
    (callback) => {
      callback(new Blob(["synthetic-camera-frame"], { type: "image/jpeg" }))
    }
  )
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:attendance-preview")
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined)
}

beforeEach(() => {
  vi.clearAllMocks()
  storedPhotos.clear()
  storedMetadata.clear()
  window.sessionStorage.clear()
  window.localStorage.clear()
  setViewport(390)
  videoReadyState = HTMLMediaElement.HAVE_ENOUGH_DATA
  apiRequest.mockImplementation(async (path: string) => {
    if (path === "/auth/me") {
      return {
        user: { id: 7, name: "Rani", email: "rani@example.test" },
        active_membership: {
          id: 19,
          tenant: { id: 2, name: "Tenant Uji" },
          roles: ["employee"],
        },
      }
    }
    if (path === "/attendance/me") return readyAttendance
    if (path.startsWith("/attendance/me?checkout_outlet_id=")) {
      const outletId = Number(path.split("=").at(-1))
      return {
        ...activeCheckout,
        checkout_destination:
          outletId === checkoutDestination.id
            ? checkoutDestination
            : ineligibleCheckoutDestination,
      }
    }
    return {
      operation: { key: "server-key", type: "check_in", state: "completed" },
      event: { id: 44, type: "check_in", recorded_at: "2026-10-25T08:05:00Z" },
      session: {
        id: 51,
        status: "active",
        work_date: "2026-10-25",
        timezone: "Asia/Jakarta",
        check_in_at: "2026-10-25T08:05:00Z",
        check_out_at: null,
        outlet: { id: 3, name: "Outlet Pusat" },
        review_indicators: [],
      },
    }
  })
})

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(navigator, "geolocation")
  vi.restoreAllMocks()
})

async function enabledButton(name: string) {
  return waitFor(() => {
    const button = screen.getByRole<HTMLButtonElement>("button", { name })
    expect(button.disabled).toBe(false)
    return button
  })
}

// The capture button only exists once the camera dialog reaches its photo
// stage, and stays disabled until the mocked video reports readiness.
async function captureButton() {
  const capture = await screen.findByRole<HTMLButtonElement>("button", {
    name: "Ambil foto",
  })
  fireEvent.loadedData(screen.getByLabelText("Pratinjau kamera karyawan"))
  await waitFor(() => expect(capture.disabled).toBe(false))
  return capture
}

// Closing the dialog only stops a camera whose stream has already been
// attached, so wait for readiness before asserting cleanup.
async function cameraReady() {
  await waitFor(() => {
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalled()
    expect(
      screen.getByLabelText<HTMLVideoElement>("Pratinjau kamera karyawan")
        .srcObject
    ).not.toBeNull()
  })
}

describe("Employee attendance camera", () => {
  it("keeps attendance actions unavailable when an Outlet eligibility read fails", async () => {
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/attendance/me") {
        return {
          ...readyAttendance,
          outlets: [...readyAttendance.outlets, checkoutDestination],
        }
      }
      if (path === "/attendance/me?outlet_id=6")
        throw new ApiError("Unavailable", 503)
      return defaultRequest?.(path)
    })
    render(<AttendancePage />)
    await screen.findByRole("button", { name: "Muat ulang status" })
    expect(screen.queryByRole("button", { name: "Absen masuk" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Absen keluar" })).toBeNull()
    expect(
      apiRequest.mock.calls.some(([, options]) => options?.method === "POST")
    ).toBe(false)
  })

  it("uses the active-session response if another session appears during Outlet checks", async () => {
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/attendance/me") {
        return {
          ...readyAttendance,
          outlets: [...readyAttendance.outlets, checkoutDestination],
        }
      }
      if (path === "/attendance/me?outlet_id=6") return activeCheckout
      return defaultRequest?.(path)
    })
    render(<AttendancePage />)
    await screen.findByText("Sedang bekerja")
    expect(screen.queryByRole("button", { name: "Absen masuk" })).toBeNull()
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Absen keluar" })
        .disabled
    ).toBe(true)
    expect(
      screen.queryByRole("combobox", { name: "Outlet tujuan keluar" })
    ).toBeNull()
  })

  it("selects the sole backend-eligible Outlet among several assignments", async () => {
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/attendance/me") {
        return {
          ...readyAttendance,
          outlets: [...readyAttendance.outlets, checkoutDestination],
          allowed_next_operation: null,
          eligibility: { status: "kiosk_only" },
        }
      }
      if (path === "/attendance/me?outlet_id=6") {
        return {
          ...readyAttendance,
          outlets: [...readyAttendance.outlets, checkoutDestination],
          selected_outlet_id: 6,
          schedule: {
            ...readyAttendance.schedule,
            status: "unscheduled",
            outlet: checkoutDestination,
          },
        }
      }
      return defaultRequest?.(path)
    })
    render(<AttendancePage />)
    await enabledButton("Absen masuk")
    expect(screen.getByTestId("outlet-header").textContent).toBe(
      "Outlet Makassar"
    )
    expect(screen.queryByText(/Outlet aktif ·/)).toBeNull()
    expect(
      screen.queryByRole("combobox", { name: "Outlet absen" })
    ).toBeNull()
  })

  it("disables both actions when every assigned Outlet is ineligible", async () => {
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string) => {
      if (
        path.startsWith("/attendance/me") &&
        path !== "/attendance/me/requests"
      ) {
        return {
          ...readyAttendance,
          outlets: [...readyAttendance.outlets, checkoutDestination],
          selected_outlet_id: path.includes("outlet_id=6") ? 6 : 3,
          allowed_next_operation: null,
          eligibility: { status: "kiosk_only" },
        }
      }
      return defaultRequest?.(path)
    })
    render(<AttendancePage />)
    await screen.findByRole("region", { name: "Hari ini" })
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Absen masuk" })
        .disabled
    ).toBe(true)
    expect(screen.queryByRole("button", { name: "Absen keluar" })).toBeNull()
    expect(
      screen.queryByRole("combobox", { name: "Outlet absen" })
    ).toBeNull()
    expect(
      screen.queryByText(
        "Kebijakan Outlet tujuan tidak mengizinkan presensi personal."
      )
    ).toBeNull()
  })

  it("requires an explicit Outlet when the server default has no decisive schedule", async () => {
    const fallback = {
      ...readyAttendance,
      outlets: [...readyAttendance.outlets, checkoutDestination],
      schedule: { ...readyAttendance.schedule, status: "unscheduled" },
    }
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/attendance/me") return fallback
      if (path === "/attendance/me?outlet_id=6") {
        return { ...fallback, selected_outlet_id: 6 }
      }
      if (path === "/attendance/me?outlet_id=3") return fallback
      return defaultRequest?.(path)
    })
    render(<AttendancePage />)
    expect(screen.queryByRole("button", { name: "Absen masuk" })).toBeNull()
    const select = await screen.findByRole<HTMLSelectElement>("combobox", {
      name: "Outlet absen",
    })
    expect(select.value).toBe("")
    expect(screen.queryByRole("button", { name: "Absen keluar" })).toBeNull()
    fireEvent.change(select, { target: { value: "6" } })
    await enabledButton("Absen masuk")
    expect(screen.getByTestId("outlet-header").textContent).toBe(
      "Outlet Makassar"
    )
    expect(screen.queryByText(/Outlet aktif ·/)).toBeNull()
  })

  it("keeps a prior Work Date open while its correction is pending", async () => {
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/attendance/me") {
        return {
          ...activeCheckout,
          active_session: { ...checkoutSession, work_date: "2026-10-24" },
        }
      }
      if (path === "/attendance/me/requests") {
        return {
          requests: [
            {
              id: 27,
              type: "attendance_correction",
              status: "pending",
              details: { attendance_session_id: checkoutSession.id },
            },
          ],
        }
      }
      return defaultRequest?.(path)
    })
    render(<AttendancePage />)
    const link = await screen.findByRole("link", {
      name: "Lihat koreksi yang menunggu",
    })
    expect(link.getAttribute("href")).toBe("/requests#request-27")
    expect(screen.getByText("Sesi sebelumnya masih terbuka")).toBeTruthy()
    expect(
      screen.getByText("Koreksi menunggu keputusan. Sesi tetap terbuka.")
    ).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Absen masuk" })).toBeNull()
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Absen keluar" })
        .disabled
    ).toBe(false)
    expect(apiRequest.mock.calls.map(([path]) => path)).toEqual(
      expect.arrayContaining([
        "/auth/me",
        "/attendance/me",
        "/attendance/me/requests",
        "/attendance/me?checkout_outlet_id=6",
      ])
    )
  })

  it("shows the effective result and both attendance buttons", async () => {
    const days = [
      ["2026-10-19", "present"],
      ["2026-10-20", "leave"],
      ["2026-10-21", "sick"],
      ["2026-10-22", "present"],
      ["2026-10-23", "permission"],
      ["2026-10-24", "absence"],
      ["2026-10-25", "sick"],
    ].map(([work_date, outcome]) => ({
      work_date,
      outcome,
      sessions: [],
      review: { status: "none", indicators: [] },
      unresolved_conflicts: [],
      is_finalized: false,
    }))
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") {
        return {
          user: { id: 7, name: "Rani", email: "rani@example.test" },
          active_membership: {
            id: 19,
            tenant: { id: 2, name: "Tenant Uji" },
            roles: ["employee"],
          },
        }
      }
      if (path === "/attendance/me") {
        return { ...readyAttendance, effective_attendance: days }
      }
      return readyAttendance
    })

    render(<AttendancePage />)
    expect(await screen.findByRole("region", { name: "Hari ini" })).toBeTruthy()
    expect(screen.getAllByText(/Outlet Pusat/).length).toBeGreaterThan(0)
    expect(screen.getByRole("button", { name: "Absen masuk" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Absen keluar" })).toBeNull()
  })

  it("renders a compact minute-precision date and time", async () => {
    render(<AttendancePage />)

    expect(await screen.findByRole("region", { name: "Hari ini" })).toBeTruthy()
    expect(screen.getByText(/· \d{2}\.\d{2}$/)).toBeTruthy()
    expect(screen.queryByRole("timer")).toBeNull()
    expect(screen.getByRole("button", { name: "Absen masuk" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Absen keluar" })).toBeNull()
  })

  it("places this week's history immediately after the today card", async () => {
    render(<AttendancePage />)

    const card = await screen.findByRole("region", { name: "Hari ini" })
    expect(
      screen.queryByRole("combobox", { name: "Outlet tujuan keluar" })
    ).toBeNull()
    expect(screen.getByRole("button", { name: "Absen masuk" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Absen keluar" })).toBeNull()

    const history = screen.getByRole("region", { name: "Minggu ini" })
    expect(
      card.compareDocumentPosition(history) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it("renders current-week attendance history newest first on Home", async () => {
    const days = [
      { work_date: "2026-10-19", outcome: "present" },
      { work_date: "2026-10-24", outcome: "present" },
      { work_date: "2026-10-25", outcome: "present" },
    ].map((day) => ({
      ...day,
      sessions: [],
      review: { status: "none", indicators: [] },
      unresolved_conflicts: [],
      is_finalized: false,
    }))
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") {
        return {
          user: { id: 7, name: "Rani", email: "rani@example.test" },
          active_membership: {
            id: 19,
            tenant: { id: 2, name: "Tenant Uji" },
            roles: ["employee"],
          },
        }
      }
      if (path === "/attendance/me")
        return { ...readyAttendance, effective_attendance: days }
      return readyAttendance
    })

    render(<AttendancePage />)

    const history = await screen.findByRole("list", {
      name: "Riwayat minggu ini, terbaru lebih dulu",
    })
    expect(
      within(history)
        .getAllByRole("listitem")
        .map((item) => item.textContent)
    ).toEqual(["2026-10-25", "2026-10-24", "2026-10-19"])
  })

  it.each([
    320, 390, 768, 1440,
  ])("opens an accessible Focus Mode with the sticky verification bar at %i CSS px", async (width) => {
    setViewport(width)
    installCamera()
    render(<AttendancePage />)

    expect(await screen.findByRole("region", { name: "Hari ini" })).toBeTruthy()
    fireEvent.click(await enabledButton("Absen masuk"))
    const view = await screen.findByRole("heading", { name: "Absen masuk" })
    expect(view.tagName).toBe("H1")
    expect(screen.getByText(/Tanggal kerja/).parentElement?.textContent).toContain(
      "Minggu, 25 Oktober"
    )
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.queryByRole("region", { name: "Hari ini" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Absen keluar" })).toBeNull()
    expect(view.closest("[data-verification-mode='focus']")).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(view))
    expect(
      view
        .closest("[data-verification-mode='focus']")
        ?.querySelector('time[datetime="2026-10-25"]')
    ).toBeTruthy()
    expect(screen.getByLabelText("Pratinjau kamera karyawan")).toBeTruthy()
    expect(screen.getAllByRole("button", { name: "Ambil foto" })).toHaveLength(
      1
    )
    expect(
      screen.getByRole("button", { name: "Kembali ke halaman absen" })
    ).toBeTruthy()
    expect(
      await screen.findByRole("region", {
        name: "Peta batas lokasi Outlet Pusat",
      })
    ).toBeTruthy()
    expect(screen.queryByRole("region", { name: "Outlet absen" })).toBeNull()
    const locationSection = screen.getByRole("region", { name: "Lokasi" })
    const photoSection = screen.getByRole("region", { name: "Foto" })
    expect(
      photoSection.compareDocumentPosition(locationSection) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(
      within(photoSection).queryByRole("button", { name: "Ambil foto" })
    ).toBeNull()
    expect(screen.getAllByRole("button", { name: "Ambil foto" })).toHaveLength(
      1
    )
    expect(
      within(locationSection).queryByRole("button", {
        name: "Perbarui lokasi",
      })
    ).toBeNull()
    expect(
      within(locationSection).getByText(
        "Lingkaran ungu: area absen · titik biru: lokasi Anda."
      )
    ).toBeTruthy()
    expect(
      within(view.parentElement as HTMLElement).queryByText("Kembali")
    ).toBeNull()
    expect(screen.queryByRole("link", { name: "Jadwal" })).toBeNull()
    const focusRoot = view.closest("[data-verification-mode='focus']")
    expect(focusRoot?.querySelector("main")).toBeTruthy()
    expect(focusRoot?.querySelector("footer")).toBe(focusRoot?.lastElementChild)
  })

  it("submits the captured Blob as multipart and shows only server-confirmed success", async () => {
    installCamera()
    render(<AttendancePage />)

    fireEvent.click(await enabledButton("Absen masuk"))
    const capture = await screen.findByRole("button", { name: "Ambil foto" })
    fireEvent.loadedData(screen.getByLabelText("Pratinjau kamera karyawan"))
    await waitFor(() =>
      expect((capture as HTMLButtonElement).disabled).toBe(false)
    )
    fireEvent.click(capture)
    expect(
      await screen.findByRole("img", { name: "Pratinjau foto bukti absen" })
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Kirim absen masuk" }))

    await waitFor(() =>
      expect(
        screen.getByText(/Absen masuk dikonfirmasi oleh server/)
      ).toBeTruthy()
    )
    const mutation = apiRequest.mock.calls.find(
      ([path]) => path === "/attendance/me/check-in"
    )
    expect(mutation?.[1].body).toBeInstanceOf(FormData)
    expect((mutation?.[1].body as FormData).get("photo")).toBeInstanceOf(Blob)
    expect((mutation?.[1].body as FormData).get("outlet_id")).toBe("3")
    expect(mutation?.[1].headers["Idempotency-Key"]).toMatch(/^[0-9a-f-]{36}$/i)
    expect(storedPhotos.size).toBe(0)
    expect(toast.success).toHaveBeenCalledOnce()
    expect(toast.success).toHaveBeenCalledWith(
      "Absen tercatat",
      expect.objectContaining({
        id: expect.stringMatching(/^attendance:.*:completed$/),
      })
    )
    expect(track.stop).toHaveBeenCalled()
  })

  it("retries preparation GETs without POSTing and preserves the photo and idempotency key", async () => {
    installCamera()
    const normal = apiRequest.getMockImplementation()
    let authFailures = 0
    let failPreparation = false
    apiRequest.mockImplementation(async (path: string, options?: unknown) => {
      if (failPreparation && path === "/auth/me" && authFailures < 3) {
        authFailures += 1
        throw new TypeError("offline")
      }
      return normal?.(path, options)
    })
    render(<AttendancePage />)
    fireEvent.click(await enabledButton("Absen masuk"))
    fireEvent.click(await captureButton())
    failPreparation = true
    fireEvent.click(
      await screen.findByRole("button", { name: "Kirim absen masuk" })
    )

    await waitFor(
      () =>
        expect(
          document
            .querySelector(".employee-operation-pending")
            ?.getAttribute("data-failure-class")
        ).toBe("network"),
      { timeout: 10000 }
    )
    const status = document.querySelector(
      ".employee-operation-pending"
    ) as HTMLElement
    expect(
      within(status).getByText(
        "Koneksi terputus. Absen belum terkirim."
      )
    ).toBeTruthy()
    expect(
      screen.getAllByText("Koneksi terputus. Absen belum terkirim.")
    ).toHaveLength(1)
    expect(screen.queryByRole("heading", { name: "Absen masuk" })).toBeNull()
    expect(screen.getByRole("button", { name: "Absen masuk" })).toBeTruthy()
    expect(authFailures).toBe(3)
    expect(
      apiRequest.mock.calls.filter(
        ([path]) => path === "/attendance/me/check-in"
      )
    ).toHaveLength(0)
    expect(storedPhotos.size).toBe(1)
    const key = [...storedPhotos.keys()][0]
    const photo = storedPhotos.get(key) as { photo: Blob }
    expect(await photo.photo.text()).toBe("synthetic-camera-frame")

    fireEvent.click(within(status).getByRole("button", { name: "Coba lagi" }))
    await screen.findByText(/Absen masuk dikonfirmasi oleh server/)
    const mutation = apiRequest.mock.calls.find(
      ([path]) => path === "/attendance/me/check-in"
    )
    expect(mutation?.[1].headers["Idempotency-Key"]).toBe(key)
    expect(
      apiRequest.mock.calls.filter(
        ([path]) => path === "/attendance/me/check-in"
      )
    ).toHaveLength(1)
    expect(storedPhotos.size).toBe(0)
  })

  it("classifies a preparation 403 as unknown after storage succeeds", async () => {
    installCamera()
    const normal = apiRequest.getMockImplementation()
    let denyPreparation = false
    apiRequest.mockImplementation(async (path: string, options?: unknown) => {
      if (denyPreparation && path === "/auth/me")
        throw new ApiError("Forbidden", 403)
      return normal?.(path, options)
    })
    render(<AttendancePage />)
    fireEvent.click(await enabledButton("Absen masuk"))
    fireEvent.click(await captureButton())
    denyPreparation = true
    fireEvent.click(
      await screen.findByRole("button", { name: "Kirim absen masuk" })
    )

    await waitFor(() =>
      expect(
        document
          .querySelector(".employee-operation-pending")
          ?.getAttribute("data-failure-class")
      ).toBe("unknown")
    )
    const status = document.querySelector(
      ".employee-operation-pending"
    ) as HTMLElement
    expect(
      within(status).getByText(
        "Absen belum terkirim karena terjadi kendala. Coba lagi; bila berulang, hubungi Owner."
      )
    ).toBeTruthy()
    expect(
      within(status).queryByText(/Buka aplikasi di Safari\/Chrome biasa/)
    ).toBeNull()
    expect(storedPhotos.size).toBe(1)
    expect(
      apiRequest.mock.calls.some(([path]) => path === "/attendance/me/check-in")
    ).toBe(false)
    expect(
      within(status).getByRole("button", { name: "Coba lagi" })
    ).toBeTruthy()
  })

  it("closes verification and shows a single status-card message when photo storage fails", async () => {
    installCamera()
    const { savePendingAttendancePhoto } = await import(
      "@/lib/attendance-photo-recovery"
    )
    vi.mocked(savePendingAttendancePhoto).mockRejectedValueOnce(
      new DOMException("Storage unavailable", "QuotaExceededError")
    )
    render(<AttendancePage />)
    fireEvent.click(await enabledButton("Absen masuk"))
    fireEvent.click(await captureButton())
    fireEvent.click(
      await screen.findByRole("button", { name: "Kirim absen masuk" })
    )

    const status = await waitFor(() => {
      const card = document.querySelector(
        ".employee-operation-pending"
      ) as HTMLElement | null
      expect(card?.getAttribute("data-failure-class")).toBe("storage")
      return card as HTMLElement
    })
    expect(
      within(status).getByText(
        "HP tidak dapat menyimpan foto absen sementara. Buka aplikasi di Safari/Chrome biasa (bukan mode Private atau dari WhatsApp) dan pastikan memori HP cukup."
      )
    ).toBeTruthy()
    expect(
      screen.getAllByText(
        "HP tidak dapat menyimpan foto absen sementara. Buka aplikasi di Safari/Chrome biasa (bukan mode Private atau dari WhatsApp) dan pastikan memori HP cukup."
      )
    ).toHaveLength(1)
    expect(status.getAttribute("data-failure-class")).toBe("storage")
    expect(screen.queryByRole("heading", { name: "Absen masuk" })).toBeNull()
    expect(screen.getByRole("button", { name: "Absen masuk" })).toBeTruthy()
    expect(storedPhotos.size).toBe(0)
    expect(
      apiRequest.mock.calls.some(([path]) => path === "/attendance/me/check-in")
    ).toBe(false)
  })

  it("keeps confirmed success when Home refresh fails and reload never resubmits", async () => {
    installCamera()
    const normal = apiRequest.getMockImplementation()
    let confirmed = false
    apiRequest.mockImplementation(async (path: string, options?: unknown) => {
      if (path === "/attendance/me" && confirmed)
        throw new Error("Home unavailable")
      const result = await normal?.(path, options)
      if (path === "/attendance/me/check-in") confirmed = true
      return result
    })
    render(<AttendancePage />)
    fireEvent.click(await enabledButton("Absen masuk"))
    fireEvent.click(await captureButton())
    const submit = await screen.findByRole("button", {
      name: "Kirim absen masuk",
    })
    fireEvent.click(submit)
    fireEvent.click(submit)
    await screen.findByRole("heading", { name: /Absen masuk tercatat/ })
    fireEvent.click(screen.getByRole("button", { name: "Kembali ke beranda" }))
    await screen.findByText(
      "Status terbaru belum dapat dimuat. Muat ulang status sebelum mencatat lagi."
    )
    expect(toast.success).toHaveBeenCalledOnce()
    expect(toast.success).toHaveBeenCalledWith(
      "Absen tercatat",
      expect.objectContaining({
        id: expect.stringMatching(/^attendance:.*:completed$/),
      })
    )
    expect(storedPhotos.size).toBe(0)
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang status" }))
    await waitFor(() =>
      expect(
        apiRequest.mock.calls.filter(([path]) => path === "/attendance/me")
          .length
      ).toBeGreaterThan(3)
    )
    expect(
      apiRequest.mock.calls.filter(
        ([path]) => path === "/attendance/me/check-in"
      )
    ).toHaveLength(1)
  })

  it("skips a failed optional camera and reconciles a lost response without another POST", async () => {
    installCamera()
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValue(
      new DOMException("Denied", "NotAllowedError")
    )
    const normal = apiRequest.getMockImplementation()
    let key = ""
    apiRequest.mockImplementation(
      async (path: string, options?: { headers?: Record<string, string> }) => {
        if (path === "/attendance/me")
          return { ...readyAttendance, require_personal_photo: false }
        if (path === "/attendance/me/check-in") {
          key = options?.headers?.["Idempotency-Key"] ?? ""
          throw new TypeError("Response lost")
        }
        if (path.startsWith("/attendance/me/operations/check_in/")) {
          expect(path.endsWith(key)).toBe(true)
          return {
            state: "completed",
            result: await normal?.("/attendance/me/check-in"),
          }
        }
        return normal?.(path, options)
      }
    )
    render(<AttendancePage />)
    fireEvent.click(await enabledButton("Absen masuk"))
    await screen.findByText(/Izin kamera ditolak/)
    fireEvent.click(screen.getByRole("button", { name: "Kirim absen masuk" }))
    await screen.findByText(/Absen masuk dikonfirmasi oleh server/)
    expect(toast.success).toHaveBeenCalledWith(
      "Absen tercatat",
      expect.objectContaining({
        id: expect.stringMatching(/^attendance:.*:completed$/),
      })
    )
    const posts = apiRequest.mock.calls.filter(
      ([path]) => path === "/attendance/me/check-in"
    )
    expect(posts).toHaveLength(1)
    expect(posts[0][1].body.get("photo")).toBeNull()
    expect(storedPhotos.size).toBe(0)
  })

  it("shows camera preparation and blocks capture until a usable frame is ready", async () => {
    installCamera()
    videoReadyState = HTMLMediaElement.HAVE_NOTHING
    render(<AttendancePage />)
    fireEvent.click(await enabledButton("Absen masuk"))

    expect(await screen.findByText("Menyiapkan kamera…")).toBeTruthy()
    const capture = await screen.findByRole("button", { name: "Ambil foto" })
    expect((capture as HTMLButtonElement).disabled).toBe(true)

    videoReadyState = HTMLMediaElement.HAVE_CURRENT_DATA
    fireEvent.loadedData(screen.getByLabelText("Pratinjau kamera karyawan"))
    await waitFor(() =>
      expect((capture as HTMLButtonElement).disabled).toBe(false)
    )
    expect(screen.queryByText("Menyiapkan kamera…")).toBeNull()
  })

  it("does not present a device clock as the confirmed attendance timestamp", async () => {
    render(<AttendancePage />)
    expect(await screen.findByRole("region", { name: "Hari ini" })).toBeTruthy()
    expect(screen.queryByText(/Jam perangkat/)).toBeNull()
  })

  it("supports retake and releases camera tracks when verification is cancelled", async () => {
    installCamera()
    render(<AttendancePage />)
    fireEvent.click(await enabledButton("Absen masuk"))
    const capture = await screen.findByRole("button", { name: "Ambil foto" })
    fireEvent.loadedData(screen.getByLabelText("Pratinjau kamera karyawan"))
    await waitFor(() =>
      expect((capture as HTMLButtonElement).disabled).toBe(false)
    )
    fireEvent.click(capture)
    fireEvent.click(await screen.findByRole("button", { name: "Ulangi" }))
    expect(
      await screen.findByLabelText("Pratinjau kamera karyawan")
    ).toBeTruthy()
    fireEvent.click(
      screen.getByRole("button", { name: "Kembali ke halaman absen" })
    )
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Absen masuk" })).toBeNull()
    )
    expect(track.stop).toHaveBeenCalled()
    expect(
      apiRequest.mock.calls.some(([path]) => path === "/attendance/me/check-in")
    ).toBe(false)
  })

  it("keeps background navigation hidden and restores focus on Escape", async () => {
    installCamera()
    render(<AttendancePage />)
    const trigger = await enabledButton("Absen masuk")
    trigger.focus()
    fireEvent.click(trigger)

    await screen.findByRole("heading", { name: "Absen masuk" })
    const view = focusView()
    await waitFor(() =>
      expect(view.contains(document.activeElement)).toBe(true)
    )
    await cameraReady()
    expect(screen.queryByRole("link", { name: "Jadwal" })).toBeNull()

    fireEvent.keyDown(document.activeElement ?? view, { key: "Escape" })
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Absen masuk" })).toBeNull()
    )
    await waitFor(() => expect(document.activeElement).toBe(trigger))
    expect(track.stop).toHaveBeenCalled()
  })

  it("keeps an interrupted request uncertain and retries only after status says not found", async () => {
    installCamera()
    const keyPattern = /\/attendance\/me\/operations\/check_in\/(.+)$/
    apiRequest.mockImplementation(
      async (path: string, options?: { body?: unknown }) => {
        if (path === "/auth/me")
          return {
            user: { id: 7, name: "Rani", email: "rani@example.test" },
            active_membership: {
              id: 19,
              tenant: { id: 2, name: "Tenant Uji" },
              roles: ["employee"],
            },
          }
        if (path === "/attendance/me") return readyAttendance
        if (path === "/attendance/me/check-in") {
          if (
            apiRequest.mock.calls.filter(([callPath]) => callPath === path)
              .length === 1
          ) {
            throw new TypeError("network interrupted")
          }
          expect(options?.body).toBeInstanceOf(FormData)
          return {
            operation: {
              key: "retry-key",
              type: "check_in",
              state: "completed",
            },
            event: {
              id: 44,
              type: "check_in",
              recorded_at: "2026-10-25T08:05:00Z",
            },
            session: {
              id: 51,
              status: "active",
              work_date: "2026-10-25",
              timezone: "Asia/Jakarta",
              check_in_at: "2026-10-25T08:05:00Z",
              check_out_at: null,
              outlet: { id: 3, name: "Outlet Pusat" },
              review_indicators: [],
            },
          }
        }
        if (keyPattern.test(path)) return { state: "not_found" }
        return readyAttendance
      }
    )
    render(<AttendancePage />)
    fireEvent.click(await enabledButton("Absen masuk"))
    fireEvent.click(await captureButton())
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Kirim absen masuk",
      })
    )

    await screen.findByText(/Catatan absen belum masuk ke sistem/)
    // Only the pending panel explains the state; the generic alert stays hidden.
    const pendingTitles = screen.getAllByText(/Hasil absen belum pasti/)
    expect(pendingTitles).toHaveLength(1)
    const pendingPanel = pendingTitles[0].closest(".employee-operation-pending")
    const homeCard = screen.getByRole("region", { name: "Hari ini" })
    expect(
      Boolean(
        pendingPanel &&
          pendingPanel.compareDocumentPosition(homeCard) &
            Node.DOCUMENT_POSITION_FOLLOWING
      )
    ).toBe(true)
    expect(screen.queryByRole("combobox", { name: "Outlet absen" })).toBeNull()
    expect(toast.success).not.toHaveBeenCalled()
    const retry = await screen.findByRole("button", {
      name: "Periksa lalu kirim ulang",
    })
    fireEvent.click(retry)
    await waitFor(() => expect(toast.success).toHaveBeenCalledOnce())

    const mutations = apiRequest.mock.calls.filter(
      ([path]) => path === "/attendance/me/check-in"
    )
    const statuses = apiRequest.mock.calls.filter(
      ([path]) => typeof path === "string" && keyPattern.test(path)
    )
    expect(statuses.length).toBeGreaterThanOrEqual(2)
    expect(mutations).toHaveLength(2)
    expect(mutations[0][1].headers["Idempotency-Key"]).toBe(
      mutations[1][1].headers["Idempotency-Key"]
    )
    const originalPhoto = (mutations[0][1].body as FormData).get(
      "photo"
    ) as Blob
    const retriedPhoto = (mutations[1][1].body as FormData).get("photo") as Blob
    expect(await originalPhoto.text()).toBe(await retriedPhoto.text())
  })

  it("selects the destination, handles denied GPS, and retries the original checkout after a reload", async () => {
    installCamera()
    const getCurrentPosition = vi.fn()
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition },
    })
    getCurrentPosition.mockImplementationOnce((_, deny) =>
      deny({ code: 1, PERMISSION_DENIED: 1 })
    )
    getCurrentPosition.mockImplementation((allow) =>
      allow({ coords: { latitude: -5.15, longitude: 119.43, accuracy: 10 } })
    )
    const defaultRequest = apiRequest.getMockImplementation()
    const posts: Array<{ body: FormData; headers: Record<string, string> }> = []
    apiRequest.mockImplementation(async (path: string, options) => {
      if (path === "/attendance/me") return activeCheckout
      if (path === "/attendance/me?checkout_outlet_id=6") {
        return { ...activeCheckout, checkout_destination: checkoutDestination }
      }
      if (path.startsWith("/attendance/me/operations/check_out/")) {
        return { state: "not_found" }
      }
      if (path === "/attendance/me/check-out") {
        posts.push(options)
        if (posts.length === 1) throw new TypeError("network interrupted")
        return {
          operation: {
            key: options.headers["Idempotency-Key"],
            type: "check_out",
            state: "completed",
          },
          event: {
            id: 52,
            type: "check_out",
            recorded_at: "2026-10-25T09:00:00Z",
          },
          session: {
            ...checkoutSession,
            status: "closed",
            check_out_at: "2026-10-25T09:00:00Z",
          },
        }
      }
      return defaultRequest?.(path)
    })
    const rendered = render(<AttendancePage />)
    expect(
      screen.queryByRole("combobox", { name: "Outlet tujuan keluar" })
    ).toBeNull()
    const checkout = await enabledButton("Absen keluar")
    fireEvent.click(checkout)
    await screen.findByRole("heading", { name: "Absen keluar" })
    const view = focusView("Absen keluar")
    const select = within(view).getByRole<HTMLSelectElement>("combobox", {
      name: "Outlet tujuan keluar",
    })
    fireEvent.change(select, { target: { value: "6" } })
    expect(
      (await screen.findAllByText(/Izin lokasi ditolak/)).length
    ).toBeGreaterThan(0)
    expect(screen.queryByLabelText("Pratinjau kamera karyawan")).toBeNull()
    expect(posts).toHaveLength(0)

    fireEvent.click(
      screen.getByRole("button", { name: "Kembali ke halaman absen" })
    )
    fireEvent.click(await enabledButton("Absen keluar"))
    await screen.findByRole("heading", { name: "Absen keluar" })
    const retrySelect = screen.getByRole<HTMLSelectElement>("combobox", {
      name: "Outlet tujuan keluar",
    })
    fireEvent.change(retrySelect, { target: { value: "6" } })
    expect(
      await screen.findByLabelText("Pratinjau kamera karyawan")
    ).toBeTruthy()
    const origin = screen.getByRole("region", { name: "Sesi asal keluar" })
    expect(within(origin).getByRole("time").getAttribute("datetime")).toBe(
      "2026-10-25"
    )
    expect(within(origin).getByText("Outlet Pusat")).toBeTruthy()
    const destination = screen.getByRole("region", {
      name: "Outlet tujuan keluar",
    })
    expect(within(destination).getByText("Outlet Makassar")).toBeTruthy()
    fireEvent.click(await captureButton())
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Kirim absen keluar",
      })
    )
    await screen.findByRole("button", { name: "Periksa lalu kirim ulang" })
    expect(storedMetadata.get("7.2.17")).toMatchObject({
      outletId: 6,
      checkoutSessionId: 51,
    })
    rendered.unmount()

    render(<AttendancePage />)
    const retry = await screen.findByRole("button", {
      name: "Periksa lalu kirim ulang",
    })
    expect(
      screen.queryByRole("combobox", { name: "Outlet tujuan keluar" })
    ).toBeNull()
    expect(
      (
        screen.getByRole("button", {
          name: "Absen keluar",
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
    fireEvent.click(retry)
    await waitFor(() => expect(toast.success).toHaveBeenCalledOnce())
    expect(posts).toHaveLength(2)
    expect(posts[0].headers["Idempotency-Key"]).toBe(
      posts[1].headers["Idempotency-Key"]
    )
    for (const { body } of posts) {
      expect(body.get("checkout_outlet_id")).toBe("6")
      expect(body.get("checkout_session_id")).toBe("51")
      expect(body.get("location[longitude]")).toBe("119.43")
    }
    expect(getCurrentPosition).toHaveBeenCalledTimes(2)
    expect(storedMetadata.size).toBe(0)
  })

  it.each([
    "eligible",
    "mode revoked",
    "geofence missing",
    "wrong destination",
    "new session",
    "forbidden",
    "offline",
  ])("revalidates the selected checkout destination after rejection (%s)", async (outcome) => {
    installCamera()
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (allow: PositionCallback) =>
          allow({
            coords: { latitude: -5.15, longitude: 119.43, accuracy: 10 },
          } as GeolocationPosition),
      },
    })
    const origin = { ...checkoutDestination, ...checkoutSession.outlet }
    const home = {
      ...activeCheckout,
      require_personal_photo: false,
      checkout_destination: origin,
    }
    const target = { ...home, checkout_destination: checkoutDestination }
    const defaultRequest = apiRequest.getMockImplementation()
    let rejected = false
    let restored = false
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/attendance/me/check-out") {
        rejected = true
        throw new ApiError("Checkout ditolak.", 422)
      }
      if (path === "/attendance/me") {
        if (rejected && !restored && outcome === "offline")
          throw new TypeError("Offline")
        return home
      }
      if (path === "/attendance/me?checkout_outlet_id=6") {
        if (
          !rejected ||
          outcome === "eligible" ||
          (restored && outcome !== "new session")
        )
          return target
        if (outcome === "mode revoked")
          return {
            ...target,
            checkout_destination: {
              ...checkoutDestination,
              mode_allowed: false,
            },
          }
        if (outcome === "geofence missing")
          return {
            ...target,
            checkout_destination: {
              ...checkoutDestination,
              personal_location: {
                ...checkoutDestination.personal_location,
                geofence_configured: false,
              },
            },
          }
        if (outcome === "wrong destination") return home
        if (outcome === "new session")
          return { ...target, active_session: { ...checkoutSession, id: 52 } }
        if (outcome === "offline") throw new TypeError("Offline")
        throw new ApiError("Outlet unavailable", 403)
      }
      return defaultRequest?.(path)
    })

    render(<AttendancePage />)
    const checkoutAction = await enabledButton("Absen keluar")
    fireEvent.click(checkoutAction)
    await screen.findByRole("heading", { name: "Absen keluar" })
    const view = focusView("Absen keluar")
    const select = within(view).getByRole<HTMLSelectElement>("combobox", {
      name: "Outlet tujuan keluar",
    })
    fireEvent.change(select, { target: { value: "6" } })
    const destination = await screen.findByRole("region", {
      name: "Outlet tujuan keluar",
    })
    expect(within(destination).getByText("Outlet Makassar")).toBeTruthy()
    const originRegion = screen.getByRole("region", {
      name: "Sesi asal keluar",
    })
    expect(within(originRegion).getByText("Outlet Pusat")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Lewati foto" }))
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledOnce()
    })
    expect(
      apiRequest.mock.calls.filter(
        ([path]) => path === "/attendance/me?checkout_outlet_id=6"
      ).length
    ).toBeGreaterThanOrEqual(3)
    const checkout = screen.getByRole<HTMLButtonElement>("button", {
      name: "Absen keluar",
    })
    expect(
      screen.queryByRole("combobox", { name: "Outlet tujuan keluar" })
    ).toBeNull()
    await waitFor(() =>
      expect(checkout.disabled).toBe(
        outcome === "new session" || outcome === "offline"
      )
    )

    if (outcome === "offline") {
      expect(screen.getByText(/Status terbaru belum dapat dimuat/)).toBeTruthy()
      restored = true
      fireEvent.click(screen.getByRole("button", { name: "Muat ulang status" }))
      await waitFor(() => expect(checkout.disabled).toBe(false))
    }
    if (outcome === "eligible" || outcome === "offline") {
      const retryCheckout = await enabledButton("Absen keluar")
      fireEvent.click(retryCheckout)
      await screen.findByRole("heading", { name: "Absen keluar" })
      const retryView = focusView("Absen keluar")
      const retrySelect = within(retryView).getByRole<HTMLSelectElement>(
        "combobox",
        { name: "Outlet tujuan keluar" }
      )
      expect(retrySelect.disabled).toBe(false)
      if (outcome === "eligible") {
        expect(retrySelect.value).toBe("6")
      } else {
        expect(retrySelect.value).toBe("")
        expect(
          within(retryView).getByRole("option", { name: "Outlet Makassar" })
        ).toBeTruthy()
      }
    } else if (outcome !== "new session") {
      restored = true
      const retryCheckout = await enabledButton("Absen keluar")
      fireEvent.click(retryCheckout)
      await screen.findByRole("heading", { name: "Absen keluar" })
      const retryView = focusView("Absen keluar")
      const retrySelect = within(retryView).getByRole<HTMLSelectElement>(
        "combobox",
        { name: "Outlet tujuan keluar" }
      )
      expect(retrySelect.disabled).toBe(false)
      expect(retrySelect.value).toBe("")
      expect(
        within(retryView).getByRole("option", { name: "Outlet Pusat" })
      ).toBeTruthy()
      expect(
        within(retryView).queryByRole("option", { name: "Outlet Makassar" })
      ).toBeNull()
    }
    expect(
      apiRequest.mock.calls.filter(
        ([path]) => path === "/attendance/me/check-out"
      )
    ).toHaveLength(1)
  })

  it.each([
    true,
    false,
  ])("requires a session binding to restore a recovered checkout destination (%s)", async (bound) => {
    const key = "e7b4e8f7-9c4b-4a2a-9ca4-0cb0cd4d8263"
    storedMetadata.set("7.2.17", {
      key,
      operation: "check_out",
      userId: 7,
      tenantId: 2,
      employeeId: 17,
      outletId: 6,
      checkoutSessionId: bound ? 51 : undefined,
      savedAt: Date.now(),
    })
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/attendance/me") {
        return {
          ...activeCheckout,
          checkout_destination: {
            ...checkoutDestination,
            ...checkoutSession.outlet,
          },
        }
      }
      if (path === "/attendance/me?checkout_outlet_id=6") {
        return { ...activeCheckout, checkout_destination: checkoutDestination }
      }
      if (path === `/attendance/me/operations/check_out/${key}`) {
        return {
          state: "rejected",
          contract_version: 3,
          checkout_outlet_id: 6,
          checkout_session_id: 51,
          result: { message: "Checkout ditolak." },
        }
      }
      return defaultRequest?.(path)
    })
    render(<AttendancePage />)
    if (bound) {
      await enabledButton("Absen keluar")
    } else {
      await screen.findByText("Checkout ditolak.")
      await waitFor(() => expect(storedMetadata.size).toBe(0))
    }
    expect(
      screen.queryByRole("combobox", { name: "Outlet tujuan keluar" })
    ).toBeNull()
    const checkout = screen.getByRole<HTMLButtonElement>("button", {
      name: "Absen keluar",
    })
    expect(checkout.disabled).toBe(!bound)
    expect(toast.error).toHaveBeenCalledOnce()
    expect(
      apiRequest.mock.calls.some(
        ([path]) => path === "/attendance/me/check-out"
      )
    ).toBe(false)
    if (bound) {
      fireEvent.click(checkout)
      await screen.findByRole("heading", { name: "Absen keluar" })
      expect(
        within(focusView("Absen keluar")).getByRole<HTMLSelectElement>(
          "combobox",
          { name: "Outlet tujuan keluar" }
        ).value
      ).toBe("6")
    }
  })

  it("blocks capture when a destination disappears before the preview loads", async () => {
    const defaultRequest = apiRequest.getMockImplementation()
    let destinationChecks = 0
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/attendance/me") return activeCheckout
      if (path === "/attendance/me?checkout_outlet_id=6") {
        destinationChecks += 1
        if (destinationChecks === 1) {
          return {
            ...activeCheckout,
            checkout_destination: checkoutDestination,
          }
        }
        throw new ApiError("Outlet unavailable", 403)
      }
      return defaultRequest?.(path)
    })
    render(<AttendancePage />)
    const checkout = await enabledButton("Absen keluar")
    fireEvent.click(checkout)
    await screen.findByRole("heading", { name: "Absen keluar" })
    const view = focusView("Absen keluar")
    fireEvent.change(
      within(view).getByRole("combobox", {
        name: "Outlet tujuan keluar",
      }),
      {
        target: { value: "6" },
      }
    )
    expect(
      await screen.findByText(/Outlet tujuan keluar tidak lagi tersedia/)
    ).toBeTruthy()
    expect(view).toBeTruthy()
    expect(
      within(view).getByRole<HTMLSelectElement>("combobox", {
        name: "Outlet tujuan keluar",
      }).value
    ).toBe("")
    expect(
      within(view).queryByRole("option", { name: "Outlet Makassar" })
    ).toBeNull()
    expect(screen.queryByLabelText("Pratinjau kamera karyawan")).toBeNull()
    fireEvent.click(
      within(view).getByRole("button", { name: "Kembali ke halaman absen" })
    )
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Absen keluar" })).toBeNull()
    )
    expect(
      (
        screen.getByRole("button", {
          name: "Absen keluar",
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
    expect(
      apiRequest.mock.calls.some(
        ([path]) => path === "/attendance/me/check-out"
      )
    ).toBe(false)
  })

  it.each([
    true,
    false,
  ])("reconciles a recovered checkout only when its destination matches (%s)", async (matches) => {
    const key = "e7b4e8f7-9c4b-4a2a-9ca4-0cb0cd4d8263"
    storedMetadata.set("7.2.17", {
      key,
      operation: "check_out",
      userId: 7,
      tenantId: 2,
      employeeId: 17,
      outletId: 6,
      checkoutSessionId: 51,
      savedAt: Date.now(),
    })
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/attendance/me") return activeCheckout
      if (path === `/attendance/me/operations/check_out/${key}`) {
        return {
          state: "completed",
          operation: "check_out",
          contract_version: 3,
          checkout_session_id: 51,
          checkout_outlet_id: matches ? 6 : 3,
          result: {
            operation: { key, type: "check_out", state: "completed" },
            event: {
              id: 52,
              type: "check_out",
              recorded_at: "2026-10-25T09:00:00Z",
            },
            session: { ...checkoutSession, status: "closed" },
          },
        }
      }
      return defaultRequest?.(path)
    })
    render(<AttendancePage />)
    if (matches) {
      await waitFor(() => expect(storedMetadata.size).toBe(0))
      expect(toast.success).toHaveBeenCalledOnce()
    } else {
      expect(
        await screen.findByText(/Tujuan atau sesi dari sistem berbeda/)
      ).toBeTruthy()
      expect(storedMetadata.size).toBe(1)
      expect(toast.success).not.toHaveBeenCalled()
    }
    expect(
      apiRequest.mock.calls.some(
        ([path]) => path === "/attendance/me/check-out"
      )
    ).toBe(false)
  })

  it("explains a denied camera and never sends attendance without captured evidence", async () => {
    Object.defineProperty(window, "isSecureContext", {
      configurable: true,
      value: true,
    })
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => {
          throw new DOMException("Permission denied", "NotAllowedError")
        }),
      },
    })
    render(<AttendancePage />)
    fireEvent.click(await enabledButton("Absen masuk"))
    expect(await screen.findByText(/Izin kamera ditolak/)).toBeTruthy()
    expect(
      apiRequest.mock.calls.some(([path]) => path === "/attendance/me/check-in")
    ).toBe(false)
  })

  it("blocks a new mutation when reauthentication finds an uncertain operation without its photo", async () => {
    const key = "e7b4e8f7-9c4b-4a2a-9ca4-0cb0cd4d8263"
    storedMetadata.set("7.2.17", {
      key,
      operation: "check_in",
      userId: 7,
      tenantId: 2,
      employeeId: 17,
      outletId: 3,
      savedAt: Date.now(),
    })
    apiRequest.mockImplementation(async (path: string) => {
      if (path === "/auth/me") {
        return {
          user: { id: 7, name: "Rani", email: "rani@example.test" },
          active_membership: {
            id: 19,
            tenant: { id: 2, name: "Tenant Uji" },
            roles: ["employee"],
          },
        }
      }
      if (path === "/attendance/me") return readyAttendance
      if (path === `/attendance/me/operations/check_in/${key}`)
        return { state: "not_found" }
      return readyAttendance
    })
    render(<AttendancePage />)

    expect(
      await screen.findByRole("button", { name: "Periksa status lagi" })
    ).toBeTruthy()
    expect(
      (
        await screen.findAllByText(
          "Belum ada catatan di sistem. Tunggu sebentar lalu periksa status lagi."
        )
      ).length
    ).toBeGreaterThan(0)
    expect(
      screen.queryByRole("button", { name: "Periksa lalu kirim ulang" })
    ).toBeNull()
    expect(
      (
        screen.getByRole("button", {
          name: /^Absen masuk/,
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
    expect(
      apiRequest.mock.calls.some(([path]) => path === "/attendance/me/check-in")
    ).toBe(false)
  })

  it("stops the camera and clears local photos when identity change begins", async () => {
    installCamera()
    storedPhotos.set("old-key", {
      key: "old-key",
      userId: 8,
      tenantId: 4,
      employeeId: 21,
      photo: new Blob(["private-image"], { type: "image/jpeg" }),
    })
    render(<AttendancePage />)
    fireEvent.click(await enabledButton("Absen masuk"))
    expect(
      await screen.findByRole("heading", { name: "Absen masuk" })
    ).toBeTruthy()
    await waitFor(() =>
      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce()
    )
    await cameraReady()

    await prepareAttendanceIdentityChange()

    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Absen masuk" })).toBeNull()
    )
    expect(track.stop).toHaveBeenCalled()
    expect(storedPhotos.size).toBe(0)
  })

  it("does not load a cached photo belonging to another account", async () => {
    const otherPhoto = new Blob(["other-account-photo"], {
      type: "image/jpeg",
    })
    storedPhotos.set("other-account-key", {
      key: "other-account-key",
      userId: 8,
      tenantId: 4,
      employeeId: 21,
      operation: "check_in",
      outletId: 3,
      location: { status: "unavailable" },
      photo: otherPhoto,
      savedAt: Date.now(),
    })
    render(<AttendancePage />)

    expect(await enabledButton("Absen masuk")).toBeTruthy()
    expect(storedPhotos.size).toBe(0)
    expect(
      screen.queryByRole("img", { name: "Pratinjau foto bukti absen" })
    ).toBeNull()
  })
})

describe("Employee attendance stuck pending discard", () => {
  const stuckKey = "e7b4e8f7-9c4b-4a2a-9ca4-0cb0cd4d8263"
  const discardNotice =
    "Absen sebelumnya tidak sampai ke sistem, jadi tidak tercatat. Silakan absen lagi bila perlu."
  const youngNotFoundCopy =
    "Belum ada catatan di sistem. Tunggu sebentar lalu periksa status lagi."

  function seedStuckMetadata(
    savedAt: number,
    overrides: Record<string, unknown> = {}
  ) {
    storedMetadata.set("7.2.17", {
      key: stuckKey,
      operation: "check_in",
      userId: 7,
      tenantId: 2,
      employeeId: 17,
      outletId: 3,
      savedAt,
      ...overrides,
    })
  }

  function mockStatusNotFound() {
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string) => {
      if (path === `/attendance/me/operations/check_in/${stuckKey}`)
        return { state: "not_found" }
      if (path === `/attendance/me/operations/check_out/${stuckKey}`)
        return { state: "not_found" }
      return defaultRequest?.(path)
    })
  }

  it("discards an old photo-less pending operation the server never stored", async () => {
    seedStuckMetadata(Date.now() - 25 * 60 * 60 * 1000)
    mockStatusNotFound()
    render(<AttendancePage />)

    expect(await screen.findByText(discardNotice)).toBeTruthy()
    await waitFor(() => expect(storedMetadata.size).toBe(0))
    expect(screen.queryByText(/administratif/i)).toBeNull()
    await enabledButton("Absen masuk")
    expect(
      apiRequest.mock.calls.some(([path]) => path === "/attendance/me/check-in")
    ).toBe(false)
  })

  it("discards an old recovered checkout whose session is no longer active", async () => {
    seedStuckMetadata(Date.now() - 25 * 60 * 60 * 1000, {
      operation: "check_out",
      outletId: 6,
      checkoutSessionId: 51,
    })
    mockStatusNotFound()
    render(<AttendancePage />)

    expect(await screen.findByText(discardNotice)).toBeTruthy()
    await waitFor(() => expect(storedMetadata.size).toBe(0))
    expect(screen.queryByText(/administratif/i)).toBeNull()
    await enabledButton("Absen masuk")
    expect(
      apiRequest.mock.calls.some(
        ([path]) => path === "/attendance/me/check-out"
      )
    ).toBe(false)
  })

  it("keeps a young photo-less pending operation and shows the waiting copy", async () => {
    seedStuckMetadata(Date.now() - 30_000)
    mockStatusNotFound()
    render(<AttendancePage />)

    expect(
      (await screen.findAllByText(youngNotFoundCopy)).length
    ).toBeGreaterThan(0)
    expect(storedMetadata.size).toBe(1)
    expect(screen.queryByText(/administratif/i)).toBeNull()
    expect(
      (
        screen.getByRole("button", {
          name: /^Absen masuk/,
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
  })

  it("keeps an old pending with a photo for resend and discards it via Batalkan absen ini", async () => {
    seedStuckMetadata(Date.now() - 25 * 60 * 60 * 1000)
    storedPhotos.set(stuckKey, {
      key: stuckKey,
      operation: "check_in",
      userId: 7,
      tenantId: 2,
      employeeId: 17,
      outletId: 3,
      location: { status: "unavailable" },
      photo: new Blob(["old-photo"], { type: "image/jpeg" }),
      photoSkipped: undefined,
      savedAt: Date.now() - 25 * 60 * 60 * 1000,
    })
    mockStatusNotFound()
    render(<AttendancePage />)

    await screen.findByRole("button", { name: "Periksa lalu kirim ulang" })
    expect(storedMetadata.size).toBe(1)
    fireEvent.click(
      await screen.findByRole("button", { name: "Batalkan absen ini" })
    )
    expect(await screen.findByText(discardNotice)).toBeTruthy()
    await waitFor(() => expect(storedMetadata.size).toBe(0))
    await enabledButton("Absen masuk")
    expect(
      apiRequest.mock.calls.some(([path]) => path === "/attendance/me/check-in")
    ).toBe(false)
  })

  it("never discards when the status request itself fails", async () => {
    seedStuckMetadata(Date.now() - 25 * 60 * 60 * 1000)
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string) => {
      if (path === `/attendance/me/operations/check_in/${stuckKey}`)
        throw new TypeError("offline")
      return defaultRequest?.(path)
    })
    render(<AttendancePage />)

    expect(
      await screen.findByText(
        "Status absen belum dapat diperiksa. Hasil tetap belum pasti; periksa kembali sebelum mengirim ulang."
      )
    ).toBeTruthy()
    expect(storedMetadata.size).toBe(1)
    expect(screen.queryByText(discardNotice)).toBeNull()
    expect(
      (
        screen.getByRole("button", {
          name: /^Absen masuk/,
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true)
  })

  it("shows sampling progress, opens camera for verified_low_accuracy with review badge and required photo, and clears watch on close", async () => {
    installCamera()
    let successCb: PositionCallback | undefined
    const clearWatch = vi.fn()
    const watchPosition = vi.fn((success: PositionCallback) => {
      successCb = success
      return 77
    })
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { watchPosition, clearWatch },
    })

    const weakAttendance = {
      ...readyAttendance,
      require_personal_photo: false,
      personal_location: {
        required: true,
        radius_meters: 25,
        geofence_configured: true,
        latitude: 0,
        longitude: 0,
        max_accuracy_meters: 30,
      },
    }
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string, options?: unknown) => {
      if (path === "/attendance/me") return weakAttendance
      return defaultRequest?.(path, options)
    })

    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      render(<AttendancePage />)
      fireEvent.click(await enabledButton("Absen masuk"))
      await screen.findByRole("heading", { name: "Absen masuk" })

      // First sample: r=25, d=28, a=39 with target A=30 -> keeps sampling and shows progress.
      await waitFor(() => expect(watchPosition).toHaveBeenCalledTimes(1))
      if (!successCb) throw new Error("watchPosition callback was not set")
      const lat28 = ((28 / 6371000) * 180) / Math.PI
      successCb({
        coords: { latitude: lat28, longitude: 0, accuracy: 39 },
      } as GeolocationPosition)

      expect(
        await within(focusView("Absen masuk")).findByText(
          "Mencari lokasi terbaik… ±39 m"
        )
      ).toBeTruthy()
      expect(screen.queryByLabelText("Pratinjau kamera karyawan")).toBeNull()

      // Finish 15s sampling window without tighter sample -> verified_low_accuracy opens camera.
      await vi.advanceTimersByTimeAsync(15000)

      expect(clearWatch).toHaveBeenCalledWith(77)
      expect(
        await screen.findByLabelText("Pratinjau kamera karyawan")
      ).toBeTruthy()
      expect(screen.getByText("Sinyal lemah · akan ditinjau")).toBeTruthy()
      // Photo cannot be skipped when verified_low_accuracy.
      expect(screen.queryByRole("button", { name: "Lewati foto" })).toBeNull()
      expect(
        document.documentElement.scrollWidth <=
          document.documentElement.clientWidth
      ).toBe(true)

      fireEvent.click(await captureButton())
      const submit = await screen.findByRole<HTMLButtonElement>("button", {
        name: "Kirim absen masuk",
      })
      expect(submit.disabled).toBe(false)
      fireEvent.click(submit)
      await waitFor(() => expect(toast.success).toHaveBeenCalledOnce())
    } finally {
      vi.useRealTimers()
    }
  })

  it("clears geolocation watch when closing verification during sampling and rejects a > 150", async () => {
    installCamera()
    let successCb: PositionCallback | undefined
    const clearWatch = vi.fn()
    const watchPosition = vi.fn((success: PositionCallback) => {
      successCb = success
      return 88
    })
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { watchPosition, clearWatch },
    })

    const geofencedAttendance = {
      ...readyAttendance,
      personal_location: {
        required: true,
        radius_meters: 25,
        geofence_configured: true,
        latitude: 0,
        longitude: 0,
        max_accuracy_meters: 50,
      },
    }
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string, options?: unknown) => {
      if (path === "/attendance/me") return geofencedAttendance
      return defaultRequest?.(path, options)
    })

    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      render(<AttendancePage />)
      fireEvent.click(await enabledButton("Absen masuk"))
      await screen.findByRole("heading", { name: "Absen masuk" })

      fireEvent.click(
        screen.getByRole("button", { name: "Kembali ke halaman absen" })
      )
      expect(clearWatch).toHaveBeenCalledWith(88)

      // Retry with a = 151 (> 150 hard cap) -> rejected, camera stays closed.
      clearWatch.mockClear()
      fireEvent.click(await enabledButton("Absen masuk"))
      await screen.findByRole("heading", { name: "Absen masuk" })
      await waitFor(() => expect(watchPosition).toHaveBeenCalledTimes(2))
      if (!successCb) throw new Error("watchPosition callback was not set")
      successCb({
        coords: { latitude: 0, longitude: 0, accuracy: 151 },
      } as GeolocationPosition)
      await vi.advanceTimersByTimeAsync(15000)

      expect(
        await screen.findByText(/Sinyal lokasi terlalu lemah/)
      ).toBeTruthy()
      expect(screen.queryByLabelText("Pratinjau kamera karyawan")).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe("Employee cross-outlet check-in", () => {
  const targetOutlet = { id: 8, name: "Outlet Kemang" }
  const targetPreview = {
    id: 8,
    name: "Outlet Kemang",
    timezone: "Asia/Jakarta",
    mode_allowed: true,
    require_personal_photo: true,
    personal_location: {
      required: true,
      radius_meters: 25,
      geofence_configured: true,
      latitude: 0,
      longitude: 0,
      max_accuracy_meters: 50,
    },
  }
  const crossReadyAttendance = {
    ...readyAttendance,
    require_personal_photo: false,
    cross_outlet_targets: [targetOutlet],
  }

  function mockGeo(coords: {
    latitude: number
    longitude: number
    accuracy: number
  }) {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (allow: PositionCallback) =>
          allow({ coords } as GeolocationPosition),
      },
    })
  }

  it("hides Masuk di outlet lain when no targets exist and lets kiosk-only home employees check in at a target outlet with reason and note", async () => {
    installCamera()
    mockGeo({ latitude: 0, longitude: 0, accuracy: 10 })

    // No targets -> link hidden.
    render(<AttendancePage />)
    await enabledButton("Absen masuk")
    expect(
      screen.queryByRole("button", { name: "Masuk di outlet lain" })
    ).toBeNull()
    cleanup()

    // Kiosk-only home outlet still exposes Masuk di outlet lain when targets exist.
    const posts: Array<{ body: FormData; headers: Record<string, string> }> = []
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string, options) => {
      if (path === "/attendance/me") {
        return {
          ...crossReadyAttendance,
          eligibility: { status: "kiosk_only" },
          allowed_next_operation: null,
        }
      }
      if (path === `/attendance/me?cross_outlet_id=${targetOutlet.id}`) {
        return {
          ...crossReadyAttendance,
          cross_outlet_target: targetPreview,
        }
      }
      if (path === "/attendance/me/check-in") {
        posts.push(
          options as { body: FormData; headers: Record<string, string> }
        )
        return {
          operation: {
            key: options?.headers?.["Idempotency-Key"] ?? "cross-key",
            type: "check_in",
            state: "completed",
          },
          event: {
            id: 91,
            type: "check_in",
            recorded_at: "2026-10-25T08:05:00Z",
          },
          session: {
            ...checkoutSession,
            outlet: targetOutlet,
            home_outlet: readyAttendance.outlets[0],
            cross_outlet_reason: "lainnya",
            cross_outlet_note: "Ganti shift barista sakit",
            review_indicators: ["cross_outlet_checkin"],
          },
        }
      }
      return defaultRequest?.(path, options)
    })

    render(<AttendancePage />)
    const trigger = await enabledButton("Masuk di outlet lain")
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Absen masuk" })
        .disabled
    ).toBe(true)

    fireEvent.click(trigger)
    await screen.findByRole("heading", { name: "Masuk di outlet lain" })
    const view = focusView("Masuk di outlet lain")
    expect(
      within(
        within(view).getByRole("region", { name: "Outlet asal" })
      ).getByText("Outlet Pusat")
    ).toBeTruthy()

    const select = within(view).getByRole<HTMLSelectElement>("combobox", {
      name: "Outlet tujuan",
    })
    fireEvent.change(select, { target: { value: String(targetOutlet.id) } })

    expect(
      await within(view).findByLabelText("Pratinjau kamera karyawan")
    ).toBeTruthy()
    // Photo is mandatory for cross-outlet check-in even when tenant photo is optional.
    expect(
      within(view).queryByRole("button", { name: "Lewati foto" })
    ).toBeNull()
    expect(
      document.documentElement.scrollWidth <=
        document.documentElement.clientWidth
    ).toBe(true)

    fireEvent.click(await captureButton())

    // Submit stays blocked until reason is picked.
    const selectReasonBtn = await within(view).findByRole<HTMLButtonElement>(
      "button",
      { name: "Pilih alasan" }
    )
    expect(selectReasonBtn.disabled).toBe(true)

    fireEvent.click(within(view).getByRole("button", { name: "Lainnya" }))
    const needNoteBtn = await within(view).findByRole<HTMLButtonElement>(
      "button",
      { name: "Isi catatan alasan" }
    )
    expect(needNoteBtn.disabled).toBe(true)
    expect(
      within(view).getByText("Wajib diisi jika memilih alasan Lainnya.")
    ).toBeTruthy()

    const noteInput = within(view).getByLabelText("Catatan alasan")
    fireEvent.change(noteInput, {
      target: { value: "  Ganti shift barista sakit  " },
    })

    const submit = await within(view).findByRole<HTMLButtonElement>("button", {
      name: "Kirim absen masuk",
    })
    expect(submit.disabled).toBe(false)
    expect(
      document.documentElement.scrollWidth <=
        document.documentElement.clientWidth
    ).toBe(true)

    fireEvent.click(submit)
    await waitFor(() => expect(toast.success).toHaveBeenCalledOnce())
    expect(posts).toHaveLength(1)
    expect(posts[0].body.get("outlet_id")).toBe(String(targetOutlet.id))
    expect(posts[0].body.get("cross_outlet_reason")).toBe("lainnya")
    expect(posts[0].body.get("cross_outlet_note")).toBe(
      "Ganti shift barista sakit"
    )
    expect(posts[0].body.get("photo")).toBeTruthy()
  })

  it("omits cross_outlet_note when switching reason from Lainnya to Bantu outlet", async () => {
    installCamera()
    mockGeo({ latitude: 0, longitude: 0, accuracy: 10 })
    const posts: FormData[] = []
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string, options) => {
      if (path === "/attendance/me") return crossReadyAttendance
      if (path === `/attendance/me?cross_outlet_id=${targetOutlet.id}`) {
        return {
          ...crossReadyAttendance,
          cross_outlet_target: targetPreview,
        }
      }
      if (path === "/attendance/me/check-in") {
        posts.push(options?.body as FormData)
        return {
          operation: {
            key: "cross-bantu",
            type: "check_in",
            state: "completed",
          },
          event: {
            id: 92,
            type: "check_in",
            recorded_at: "2026-10-25T08:05:00Z",
          },
          session: {
            ...checkoutSession,
            outlet: targetOutlet,
            home_outlet: readyAttendance.outlets[0],
            cross_outlet_reason: "bantu_outlet",
            cross_outlet_note: null,
            review_indicators: ["cross_outlet_checkin"],
          },
        }
      }
      return defaultRequest?.(path, options)
    })

    render(<AttendancePage />)
    fireEvent.click(await enabledButton("Masuk di outlet lain"))
    const view = focusView("Masuk di outlet lain")
    fireEvent.change(
      within(view).getByRole("combobox", { name: "Outlet tujuan" }),
      { target: { value: String(targetOutlet.id) } }
    )
    await within(view).findByLabelText("Pratinjau kamera karyawan")
    fireEvent.click(within(view).getByRole("button", { name: "Lainnya" }))
    fireEvent.change(within(view).getByLabelText("Catatan alasan"), {
      target: { value: "Catatan sementara" },
    })
    fireEvent.click(within(view).getByRole("button", { name: "Bantu outlet" }))
    expect(within(view).queryByLabelText("Catatan alasan")).toBeNull()

    fireEvent.click(await captureButton())
    fireEvent.click(
      await within(view).findByRole("button", { name: "Kirim absen masuk" })
    )
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0].get("cross_outlet_reason")).toBe("bantu_outlet")
    expect(posts[0].get("cross_outlet_note")).toBeNull()
  })

  it("rejects weak-signal and outside-range GPS in cross-outlet mode without opening camera", async () => {
    installCamera()
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string, options) => {
      if (path === "/attendance/me") return crossReadyAttendance
      if (path === `/attendance/me?cross_outlet_id=${targetOutlet.id}`) {
        return {
          ...crossReadyAttendance,
          cross_outlet_target: targetPreview,
        }
      }
      return defaultRequest?.(path, options)
    })

    // 1. Weak signal (r=25, d=28, a=39 -> verified_low_accuracy in normal mode, rejected here).
    mockGeo({
      latitude: ((28 / 6371000) * 180) / Math.PI,
      longitude: 0,
      accuracy: 39,
    })
    render(<AttendancePage />)
    fireEvent.click(await enabledButton("Masuk di outlet lain"))
    let view = focusView("Masuk di outlet lain")
    fireEvent.change(
      within(view).getByRole("combobox", { name: "Outlet tujuan" }),
      { target: { value: String(targetOutlet.id) } }
    )
    expect(
      await within(view).findByText(/Sinyal lokasi terlalu lemah/)
    ).toBeTruthy()
    expect(screen.queryByLabelText("Pratinjau kamera karyawan")).toBeNull()
    cleanup()

    // 2. Outside range (d=80, a=10).
    mockGeo({
      latitude: ((80 / 6371000) * 180) / Math.PI,
      longitude: 0,
      accuracy: 10,
    })
    render(<AttendancePage />)
    fireEvent.click(await enabledButton("Masuk di outlet lain"))
    view = focusView("Masuk di outlet lain")
    fireEvent.change(
      within(view).getByRole("combobox", { name: "Outlet tujuan" }),
      { target: { value: String(targetOutlet.id) } }
    )
    expect(
      await within(view).findByText(
        /Lokasi Anda belum berada di radius Outlet tujuan/
      )
    ).toBeTruthy()
    expect(screen.queryByLabelText("Pratinjau kamera karyawan")).toBeNull()
  })

  it("removes target and shows inline error when preview returns 403, and defaults checkout to cross-outlet session outlet", async () => {
    installCamera()
    mockGeo({ latitude: 0, longitude: 0, accuracy: 10 })
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string, options) => {
      if (path === "/attendance/me") return crossReadyAttendance
      if (path === `/attendance/me?cross_outlet_id=${targetOutlet.id}`) {
        throw new ApiError("Unavailable", 403)
      }
      return defaultRequest?.(path, options)
    })

    render(<AttendancePage />)
    fireEvent.click(await enabledButton("Masuk di outlet lain"))
    const view = focusView("Masuk di outlet lain")
    fireEvent.change(
      within(view).getByRole("combobox", { name: "Outlet tujuan" }),
      { target: { value: String(targetOutlet.id) } }
    )
    expect(
      await within(view).findByText(
        /Outlet tujuan tidak lagi tersedia untuk absen di outlet lain/
      )
    ).toBeTruthy()
    expect(
      within(view).queryByRole("option", { name: targetOutlet.name })
    ).toBeNull()
    cleanup()

    // Active cross-outlet session defaults checkout destination to the target outlet.
    const crossSession = {
      ...checkoutSession,
      outlet: { id: 6, name: "Outlet Makassar" },
      home_outlet: readyAttendance.outlets[0],
      cross_outlet_reason: "bantu_outlet",
      review_indicators: ["cross_outlet_checkin"],
    }
    apiRequest.mockImplementation(async (path: string, options) => {
      if (path === "/attendance/me") {
        return {
          ...readyAttendance,
          active_session: crossSession,
          checkout_destination: checkoutDestination,
          allowed_next_operation: "check_out",
        }
      }
      if (path === "/attendance/me?checkout_outlet_id=3") {
        throw new ApiError("Forbidden", 403)
      }
      if (path === "/attendance/me?checkout_outlet_id=6") {
        return {
          ...readyAttendance,
          active_session: crossSession,
          checkout_destination: checkoutDestination,
          allowed_next_operation: "check_out",
        }
      }
      return defaultRequest?.(path, options)
    })

    render(<AttendancePage />)
    fireEvent.click(await enabledButton("Absen keluar"))
    const checkoutView = focusView("Absen keluar")
    await waitFor(() =>
      expect(
        within(checkoutView).getByRole<HTMLSelectElement>("combobox", {
          name: "Outlet tujuan keluar",
        }).value
      ).toBe("6")
    )
  })

  it("preserves crossOutletReason and crossOutletNote across pending recovery retry", async () => {
    installCamera()
    const key = "e7b4e8f7-9c4b-4a2a-9ca4-0cb0cd4d8263"
    storedMetadata.set("7.2.17", {
      key,
      operation: "check_in",
      userId: 7,
      tenantId: 2,
      employeeId: 17,
      outletId: targetOutlet.id,
      crossOutletReason: "lainnya",
      crossOutletNote: "Bantu stok opname",
      savedAt: Date.now(),
    })
    storedPhotos.set(key, {
      key,
      operation: "check_in",
      userId: 7,
      tenantId: 2,
      employeeId: 17,
      outletId: targetOutlet.id,
      crossOutletReason: "lainnya",
      crossOutletNote: "Bantu stok opname",
      location: {
        status: "provided",
        latitude: 0,
        longitude: 0,
        accuracy_meters: 10,
      },
      photo: new Blob(["recovered-cross"], { type: "image/jpeg" }),
      savedAt: Date.now(),
    })

    const retriedBodies: FormData[] = []
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string, options) => {
      if (path === "/attendance/me") return crossReadyAttendance
      if (path === `/attendance/me/operations/check_in/${key}`) {
        return { state: "not_found" }
      }
      if (path === "/attendance/me/check-in") {
        retriedBodies.push(options?.body as FormData)
        return {
          operation: { key, type: "check_in", state: "completed" },
          event: {
            id: 93,
            type: "check_in",
            recorded_at: "2026-10-25T08:05:00Z",
          },
          session: {
            ...checkoutSession,
            outlet: targetOutlet,
            home_outlet: readyAttendance.outlets[0],
            cross_outlet_reason: "lainnya",
            cross_outlet_note: "Bantu stok opname",
            review_indicators: ["cross_outlet_checkin"],
          },
        }
      }
      return defaultRequest?.(path, options)
    })

    render(<AttendancePage />)
    expect(await screen.findByText(/Outlet tujuan: Outlet Kemang/)).toBeTruthy()
    fireEvent.click(
      await screen.findByRole("button", { name: "Periksa lalu kirim ulang" })
    )
    await waitFor(() => expect(retriedBodies).toHaveLength(1))
    expect(retriedBodies[0].get("outlet_id")).toBe(String(targetOutlet.id))
    expect(retriedBodies[0].get("cross_outlet_reason")).toBe("lainnya")
    expect(retriedBodies[0].get("cross_outlet_note")).toBe("Bantu stok opname")
    expect(storedMetadata.size).toBe(0)
  })
})

describe("Employee attendance early tap", () => {
  it("explains a denied camera when tapped in the same commit that enables Absen masuk", async () => {
    installCamera()
    const getUserMedia = vi.fn(async () => {
      throw new DOMException("Permission denied", "NotAllowedError")
    })
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    })

    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    const hadActEnv = "IS_REACT_ACT_ENVIRONMENT" in env
    const prevActEnv = env.IS_REACT_ACT_ENVIRONMENT
    env.IS_REACT_ACT_ENVIRONMENT = false

    const { createRoot } = await import("react-dom/client")
    const host = document.body.appendChild(document.createElement("div"))
    const root = createRoot(host)
    let observer: MutationObserver | undefined
    const clicked = new Promise<void>((resolve) => {
      observer = new MutationObserver(() => {
        const button = Array.from(host.querySelectorAll("button")).find(
          (item) => item.textContent === "Absen masuk" && !item.disabled
        )
        if (button) {
          observer?.disconnect()
          button.click()
          resolve()
        }
      })
      observer.observe(host, {
        subtree: true,
        childList: true,
        attributes: true,
      })
    })

    try {
      root.render(<AttendancePage />)
      await clicked
      expect(await screen.findByText(/Izin kamera ditolak/)).toBeTruthy()
    } finally {
      observer?.disconnect()
      root.unmount()
      host.remove()
      if (hadActEnv) env.IS_REACT_ACT_ENVIRONMENT = prevActEnv
      else delete env.IS_REACT_ACT_ENVIRONMENT
    }
  })

  it("shows a ±39 m GPS sample when tapped in the same commit that enables Absen masuk", async () => {
    installCamera()
    let successCb: PositionCallback | undefined
    const watchPosition = vi.fn((success: PositionCallback) => {
      successCb = success
      return 1
    })
    const clearWatch = vi.fn()
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { watchPosition, clearWatch },
    })

    const geofencedAttendance = {
      ...readyAttendance,
      personal_location: {
        required: true,
        radius_meters: 25,
        geofence_configured: true,
        latitude: 0,
        longitude: 0,
        max_accuracy_meters: 30,
      },
    }
    const defaultRequest = apiRequest.getMockImplementation()
    apiRequest.mockImplementation(async (path: string, options?: unknown) => {
      if (path === "/attendance/me") return geofencedAttendance
      return defaultRequest?.(path, options)
    })

    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    const hadActEnv = "IS_REACT_ACT_ENVIRONMENT" in env
    const prevActEnv = env.IS_REACT_ACT_ENVIRONMENT
    env.IS_REACT_ACT_ENVIRONMENT = false

    const { createRoot } = await import("react-dom/client")
    const host = document.body.appendChild(document.createElement("div"))
    const root = createRoot(host)
    let observer: MutationObserver | undefined
    const clicked = new Promise<void>((resolve) => {
      observer = new MutationObserver(() => {
        const button = Array.from(host.querySelectorAll("button")).find(
          (item) => item.textContent === "Absen masuk" && !item.disabled
        )
        if (button) {
          observer?.disconnect()
          button.click()
          resolve()
        }
      })
      observer.observe(host, {
        subtree: true,
        childList: true,
        attributes: true,
      })
    })

    try {
      root.render(<AttendancePage />)
      await clicked
      await waitFor(() => expect(watchPosition).toHaveBeenCalledTimes(1))
      if (!successCb) throw new Error("watchPosition callback was not set")
      successCb({
        coords: { latitude: 0, longitude: 0, accuracy: 39 },
      } as GeolocationPosition)
      expect(
        (await screen.findAllByText("Mencari lokasi terbaik… ±39 m")).length
      ).toBeGreaterThan(0)
    } finally {
      observer?.disconnect()
      root.unmount()
      host.remove()
      if (hadActEnv) env.IS_REACT_ACT_ENVIRONMENT = prevActEnv
      else delete env.IS_REACT_ACT_ENVIRONMENT
    }
  })
})
