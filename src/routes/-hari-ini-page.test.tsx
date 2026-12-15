// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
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

import { resetBackofficeCache } from "@/components/backoffice/backoffice-session-state"
import type { AttendanceBoardResponse } from "@/lib/backoffice/hari-ini-api"
import { HariIniPage } from "@/routes/hari-ini/-page"

const originalLocation = window.location

function session(roles: Array<"owner" | "supervisor">) {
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

const BOARD: AttendanceBoardResponse = {
  date: "2026-11-28",
  outlets: [
    {
      id: 3,
      name: "Outlet Utama",
      address: "Jl. Contoh 1",
      latitude: -6.2,
      longitude: 106.816666,
      radius_meters: 100,
    },
    {
      id: 4,
      name: "Outlet Kedua",
      address: null,
      latitude: null,
      longitude: null,
      radius_meters: 100,
    },
  ],
  employees: [
    {
      employee_id: 11,
      name: "Karyawan Satu",
      outlet_id: 3,
      photo_url: null,
      state: "bekerja",
      session: {
        id: 250,
        check_in_at: "2026-11-28T01:00:00+00:00",
        check_out_at: null,
        status: "open",
        review_indicators: ["missing_checkout"],
        check_in: {
          event_id: 901,
          recorded_at: "2026-11-28T01:00:00+00:00",
          photo_available: true,
          expires_at: "2027-02-26T01:00:00+00:00",
          accuracy_meters: 10,
          distance_meters: 55.6,
        },
        check_out: null,
      },
    },
    {
      employee_id: 12,
      name: "Karyawan Dua",
      outlet_id: 3,
      photo_url: null,
      state: "belum",
      session: null,
    },
    {
      employee_id: 13,
      name: "Karyawan Tiga",
      outlet_id: 4,
      photo_url: null,
      state: "pulang",
      session: {
        id: 251,
        check_in_at: "2026-11-28T01:00:00+00:00",
        check_out_at: "2026-11-28T09:00:00+00:00",
        status: "closed",
        review_indicators: [],
        check_in: {
          event_id: 903,
          recorded_at: "2026-11-28T01:00:00+00:00",
          photo_available: false,
          expires_at: null,
          accuracy_meters: 12,
          distance_meters: 140,
        },
        check_out: null,
      },
    },
  ],
}

const EMPTY: AttendanceBoardResponse = {
  date: "2026-11-28",
  outlets: [
    {
      id: 3,
      name: "Outlet Utama",
      address: null,
      latitude: null,
      longitude: null,
      radius_meters: 100,
    },
  ],
  employees: [],
}

type ApiErrorCtor = typeof import("@/lib/api").ApiError

function setUp(options: {
  roles?: Array<"owner" | "supervisor">
  board?: AttendanceBoardResponse | (() => Promise<AttendanceBoardResponse>)
}) {
  const roles = options.roles ?? ["owner"]
  apiRequest.mockReset()
  apiRequest.mockImplementation(async (path: string): Promise<unknown> => {
    if (path === "/auth/me") return session(roles)
    if (path.startsWith("/management/attendance/board")) {
      return typeof options.board === "function"
        ? options.board()
        : (options.board ?? BOARD)
    }
    throw new Error(`unexpected path ${path}`)
  })
}

function boardCalls() {
  return apiRequest.mock.calls.filter(([path]) =>
    String(path).startsWith("/management/attendance/board")
  )
}

function tab(name: RegExp) {
  return screen.getByRole("tab", { name })
}

/** Names also appear in the activity feed, so board reads stay scoped. */
function boardRowName(name: string) {
  return within(document.getElementById("papan-kehadiran") as HTMLElement)
    .getAllByText(name)
    .at(0)
}

beforeEach(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...originalLocation, assign: vi.fn() },
  })
  Object.defineProperty(document, "hidden", {
    configurable: true,
    value: false,
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  Object.defineProperty(window, "location", {
    configurable: true,
    value: originalLocation,
  })
})

describe("Hari ini production page", () => {
  it("loads one board call for today and renders the KPI counts", async () => {
    setUp({})
    render(<HariIniPage />)

    expect(
      await screen.findByRole("tab", { name: /^Sedang bekerja 1\/3$/ })
    ).toBeTruthy()
    expect(tab(/^Sudah pulang 1$/)).toBeTruthy()
    expect(tab(/^Belum absen 1$/)).toBeTruthy()
    expect(tab(/^Perlu dicek 1$/)).toBeTruthy()
    expect(boardCalls()).toHaveLength(1)
    expect(String(boardCalls()[0][0])).toMatch(
      /^\/management\/attendance\/board\?date=\d{4}-\d{2}-\d{2}$/
    )
    expect(boardRowName("Karyawan Satu")).toBeTruthy()
  })

  it("shows the empty board without inventing rows", async () => {
    setUp({ board: EMPTY })
    render(<HariIniPage />)
    expect(await screen.findByText("Tidak ada karyawan aktif")).toBeTruthy()
    expect(
      screen.getByText("Belum ada absen masuk atau keluar hari ini.")
    ).toBeTruthy()
  })

  it("shows an inline retry on a failed load", async () => {
    let attempts = 0
    setUp({
      board: () => {
        attempts += 1
        return attempts === 1
          ? Promise.reject(new Error("jaringan putus"))
          : Promise.resolve(BOARD)
      },
    })
    render(<HariIniPage />)
    expect(await screen.findByText("Kehadiran gagal dimuat")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }))
    expect(
      await screen.findByText("Karyawan Satu", {
        selector: "#papan-kehadiran *",
      })
    ).toBeTruthy()
    expect(boardCalls()).toHaveLength(2)
  })

  it("shows the inline no-access message on 403, no redirect", async () => {
    const { ApiError } = await import("@/lib/api")
    const error = new (ApiError as ApiErrorCtor)("Ditolak", 403)
    setUp({ board: () => Promise.reject(error) })
    render(<HariIniPage />)
    expect(
      await screen.findByText("Anda tidak punya akses ke bagian ini.")
    ).toBeTruthy()
    expect(window.location.assign).not.toHaveBeenCalled()
  })

  it("wires the Perlu dicek tab to Perlu ditindak", async () => {
    setUp({})
    render(<HariIniPage />)
    fireEvent.click(await screen.findByRole("tab", { name: /^Perlu dicek/ }))
    const link = screen.getByRole("link", {
      name: /Tindak lanjuti di Perlu ditindak/,
    })
    expect(link.getAttribute("href")).toBe("/perlu-ditindak")
  })

  it("filters the board by outlet selection, client-side", async () => {
    setUp({})
    render(<HariIniPage />)
    await screen.findByText("Karyawan Satu", { selector: "#papan-kehadiran *" })
    expect(boardRowName("Karyawan Tiga")).toBeTruthy()
    fireEvent.change(screen.getByLabelText("Outlet"), {
      target: { value: "4" },
    })
    expect(
      within(
        document.getElementById("papan-kehadiran") as HTMLElement
      ).queryByText("Karyawan Satu")
    ).toBeNull()
    expect(boardRowName("Karyawan Tiga")).toBeTruthy()
    // Still one board read: the filter is applied to the fetched data.
    expect(boardCalls()).toHaveLength(1)
  })

  it("shows the review indicator, location chip and photo placeholder", async () => {
    setUp({})
    render(<HariIniPage />)
    await screen.findByText("Karyawan Satu", { selector: "#papan-kehadiran *" })
    const row = document.querySelector('[data-employee="11"]')
    expect(row?.textContent).toContain("Lupa absen keluar")
    expect(row?.textContent).toContain("Dalam radius · 55.6 m")
    // photo_available true → fetched through the evidence endpoint.
    const photo = document.querySelector('[data-employee="11"] [data-photo]')
    expect(photo?.querySelector("img")?.getAttribute("src")).toContain(
      "/management/attendance/events/901/evidence"
    )
    const noPhoto = document.querySelector('[data-employee="13"] img')
    expect(noPhoto).toBeNull()
  })

  it("opens the detail with the outlet-only map and GPS accuracy", async () => {
    setUp({})
    render(<HariIniPage />)
    fireEvent.click(
      await screen.findByRole("button", {
        name: /Karyawan Satu, Sedang bekerja/,
      })
    )
    const sheet = screen.getByRole("dialog")
    expect(within(sheet).getByText("Akurasi GPS ±10 m")).toBeTruthy()
    expect(within(sheet).getByText(/Outlet Utama · radius 100 m/)).toBeTruthy()
    // The outlet/radius caption sits below the map, outside the role="img" box,
    // so it never overlaps the drawn radius circle.
    const map = within(sheet).getByRole("img", { name: /Peta Outlet Utama/ })
    const caption = within(sheet).getByText(/Outlet Utama · radius 100 m/)
    expect(map.contains(caption)).toBe(false)
    // No employee marker in the mini map: only the outlet point is drawn.
    expect(within(sheet).queryByText(/posisi karyawan/i)).toBeNull()
  })

  it("gives owners and supervisors the Ubah jam entry point", async () => {
    setUp({ roles: ["owner"] })
    render(<HariIniPage />)
    fireEvent.click(
      await screen.findByRole("button", { name: /Karyawan Satu,/ })
    )
    const ownerSheet = screen.getByRole("dialog")
    expect(
      within(ownerSheet)
        .getByRole("link", { name: "Ubah jam" })
        .getAttribute("href")
    ).toBe(`/rekap?employee=11&date=${BOARD.date}`)
    cleanup()
    // A role switch is a new login: drop the cached session so the second
    // mount re-reads /auth/me as the supervisor.
    resetBackofficeCache()

    setUp({ roles: ["supervisor"] })
    render(<HariIniPage />)
    fireEvent.click(
      await screen.findByRole("button", { name: /Karyawan Satu,/ })
    )
    const supervisorSheet = screen.getByRole("dialog")
    expect(
      within(supervisorSheet)
        .getByRole("link", { name: "Ubah jam" })
        .getAttribute("href")
    ).toBe(`/rekap?employee=11&date=${BOARD.date}`)
    expect(
      within(supervisorSheet).getByRole("link", { name: "Lihat rekap" })
    ).toBeTruthy()
    expect(
      screen.getByText("Anda melihat outlet yang Anda pegang")
    ).toBeTruthy()
  })

  it("refreshes the board on demand", async () => {
    setUp({})
    render(<HariIniPage />)
    await screen.findByText("Karyawan Satu", { selector: "#papan-kehadiran *" })
    expect(boardCalls()).toHaveLength(1)
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }))
    expect(
      await screen.findByText("Karyawan Satu", {
        selector: "#papan-kehadiran *",
      })
    ).toBeTruthy()
    expect(boardCalls()).toHaveLength(2)
  })

  it("refreshes every minute while the tab is visible", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    setUp({})
    render(<HariIniPage />)
    expect(
      await screen.findByText("Karyawan Satu", {
        selector: "#papan-kehadiran *",
      })
    ).toBeTruthy()
    expect(boardCalls()).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(60_000)
    expect(boardCalls()).toHaveLength(2)

    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(boardCalls()).toHaveLength(2)
  })

  it("displays cross-outlet employees under the target outlet and counts them in Perlu dicek", async () => {
    const crossBoard: AttendanceBoardResponse = {
      ...BOARD,
      employees: [
        ...BOARD.employees,
        {
          employee_id: 14,
          name: "Karyawan Bantu",
          outlet_id: 4,
          photo_url: null,
          state: "bekerja",
          session: {
            id: 252,
            check_in_at: "2026-11-28T02:00:00+00:00",
            check_out_at: null,
            status: "active",
            home_outlet: { id: 3, name: "Outlet Utama" },
            cross_outlet_reason: "bantu_outlet",
            cross_outlet_note: null,
            review_indicators: ["cross_outlet_checkin"],
            check_in: {
              event_id: 904,
              recorded_at: "2026-11-28T02:00:00+00:00",
              photo_available: false,
              expires_at: null,
              accuracy_meters: 10,
              distance_meters: 12,
            },
            check_out: null,
          },
        },
      ],
    }
    setUp({ board: crossBoard })
    render(<HariIniPage />)

    expect(
      await screen.findByRole("tab", { name: /^Perlu dicek 2$/ })
    ).toBeTruthy()
    const row = document.querySelector('[data-employee="14"]')
    expect(row?.textContent).toContain("Beda outlet · dari Outlet Utama")
    expect(row?.textContent).toContain("Bantu outlet")

    fireEvent.click(
      screen.getByRole("button", { name: /Karyawan Bantu, Sedang bekerja/ })
    )
    const sheet = screen.getByRole("dialog")
    expect(
      within(sheet).getByText("Beda outlet · dari Outlet Utama")
    ).toBeTruthy()
    expect(within(sheet).getByText("Alasan: Bantu outlet")).toBeTruthy()
  })
})
