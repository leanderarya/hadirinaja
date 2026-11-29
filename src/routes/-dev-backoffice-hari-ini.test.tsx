// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import type { ComponentType } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  PREVIEW_EMPLOYEES,
  PREVIEW_TODAY,
} from "@/components/backoffice/preview-fixtures"
import {
  previewCorrectionId,
  removePreviewCorrection,
  upsertPreviewCorrection,
} from "@/components/backoffice/preview-store"
import { PERLU_DITINDAK_HREF } from "./dev-backoffice-hari-ini/-preview"
import { Route } from "./dev-backoffice-hari-ini"
import {
  EMPLOYEES,
  OUTLETS,
  SUPERVISOR_OUTLET_IDS,
} from "./dev-backoffice-hari-ini/-fixture"
import {
  boardRows,
  CLOCK_TICK_MS,
  filterCounts,
  formatDuration,
  formatTime,
} from "./dev-backoffice-hari-ini/-model"
import { INITIAL_EMPLOYEES as PROFILE_EMPLOYEES } from "./dev-backoffice-karyawan/-fixture"
import { Route as QueueRoute } from "./dev-backoffice-perlu-ditindak"
import {
  employeeTotals,
  evidenceDistance,
  outletOf,
  INITIAL_EMPLOYEES as REKAP_EMPLOYEES,
} from "./dev-backoffice-rekap/-data"

const Page = Route.options.component as ComponentType
const QueuePage = QueueRoute.options.component as ComponentType
const TEST_OWNER_CORRECTION_ID = previewCorrectionId("e03", "2026-11-26")

beforeEach(() => {
  window.history.replaceState({}, "", "/dev-backoffice-hari-ini")
  removePreviewCorrection(TEST_OWNER_CORRECTION_ID)
})
afterEach(() => {
  cleanup()
  removePreviewCorrection(TEST_OWNER_CORRECTION_ID)
  vi.useRealTimers()
  Object.defineProperty(document, "hidden", {
    configurable: true,
    value: false,
  })
})

const tab = (name: RegExp) => screen.getByRole("tab", { name })
const boardRowNames = () =>
  Array.from(
    document.querySelectorAll<HTMLElement>("#papan-kehadiran [data-employee]")
  ).map((row) => row.dataset.employee)
const durationOf = (id: string) =>
  document.querySelector(`[data-employee="${id}"] [data-duration]`)?.textContent

function setState(value: string) {
  if (!screen.queryByLabelText("Keadaan pratinjau"))
    fireEvent.click(
      screen.getByRole("button", { name: "Pratinjau DEV, atur keadaan" })
    )
  fireEvent.change(screen.getByLabelText("Keadaan pratinjau"), {
    target: { value },
  })
}

describe("Hari ini KPI filters", () => {
  it("shows the fixture counts on the four cards", () => {
    render(<Page />)
    expect(tab(/^Sedang bekerja 6\/9$/)).toBeTruthy()
    expect(tab(/^Sudah pulang 2$/)).toBeTruthy()
    expect(tab(/^Belum absen 1$/)).toBeTruthy()
    expect(tab(/^Perlu dicek 2$/)).toBeTruthy()
  })

  it.each([
    ["Sedang bekerja", ["k01", "k02", "k05", "k06", "k08", "k09"]],
    ["Sudah pulang", ["k03", "k07"]],
    ["Belum absen", ["k04"]],
    ["Perlu dicek", ["k01", "k05"]],
  ])("filters the board to %s", (label, expected) => {
    render(<Page />)
    expect(boardRowNames()).toHaveLength(EMPLOYEES.length)
    fireEvent.click(tab(new RegExp(`^${label}`)))
    expect(tab(new RegExp(`^${label}`)).getAttribute("aria-selected")).toBe(
      "true"
    )
    expect(boardRowNames()).toEqual(expected)
    // Clicking the selected card again clears the filter.
    fireEvent.click(tab(new RegExp(`^${label}`)))
    expect(boardRowNames()).toHaveLength(EMPLOYEES.length)
  })

  it("answers who has not checked in at Outlet Utara", () => {
    render(<Page />)
    fireEvent.change(screen.getByLabelText("Outlet"), {
      target: { value: "utara" },
    })
    fireEvent.click(tab(/^Belum absen/))
    expect(boardRowNames()).toEqual(["k04"])
    const group = screen.getByRole("region", { name: "Outlet Utara" })
    expect(group.textContent).toContain("3 dari 4 hadir")
  })

  it("links Perlu dicek to Perlu ditindak", () => {
    render(<Page />)
    fireEvent.click(tab(/^Perlu dicek/))
    const link = screen.getByRole("link", {
      name: /Tindak lanjuti di Perlu ditindak/,
    })
    expect(link.getAttribute("href")).toBe(PERLU_DITINDAK_HREF)
    expect(PERLU_DITINDAK_HREF).toBe("/dev-backoffice-perlu-ditindak")
  })

  it("counts match the model", () => {
    const counts = filterCounts(boardRows(["utara", "selatan", "timur"]))
    expect(counts).toEqual({
      total: 9,
      bekerja: 6,
      pulang: 2,
      belum: 1,
      dicek: 2,
    })
  })
})

describe("preview fixture consistency", () => {
  it("shares today's employee sessions and monthly attendance totals", () => {
    const rows = boardRows(OUTLETS.map(({ id }) => id))
    const profileEmployees = new Map(
      PROFILE_EMPLOYEES.map((employee) => [employee.id, employee])
    )
    const rekapEmployees = new Map(
      REKAP_EMPLOYEES.map((employee) => [employee.id, employee])
    )
    const monthStart = `${PREVIEW_TODAY.slice(0, 7)}-01`

    expect(rows).toHaveLength(PREVIEW_EMPLOYEES.length)

    for (const shared of PREVIEW_EMPLOYEES) {
      const boardRow = rows.find(
        ({ employee }) => employee.id === shared.hariIniId
      )
      const profile = profileEmployees.get(shared.profileId)
      const rekapEmployee = rekapEmployees.get(shared.rekapId)

      expect(boardRow?.employee.name).toBe(shared.name)
      expect(boardRow?.employee.outlet_id).toBe(shared.outletId)
      expect(profile?.name).toBe(shared.name)
      expect(profile?.outletId).toBe(shared.outletId)
      expect(rekapEmployee?.name).toBe(shared.name)
      expect(rekapEmployee?.outletId).toBe(shared.outletId)

      const boardSession = boardRow?.session
        ? {
            date: PREVIEW_TODAY,
            checkIn: formatTime(boardRow.session.check_in_at),
            checkOut: boardRow.session.check_out_at
              ? formatTime(boardRow.session.check_out_at)
              : null,
          }
        : null
      const rekapSession = rekapEmployee?.sessions.find(
        ({ date }) => date === PREVIEW_TODAY
      )
      expect(boardSession).toEqual(
        rekapSession
          ? {
              date: rekapSession.date,
              checkIn: rekapSession.checkIn,
              checkOut: rekapSession.checkOut,
            }
          : null
      )
      if (boardRow?.session?.check_in && rekapSession) {
        expect(
          evidenceDistance(rekapSession.evidence[0], outletOf(shared.outletId))
        ).toBe(boardRow.session.check_in.distance_meters)
        expect(rekapSession.evidence[0].accuracy_meters).toBe(
          boardRow.session.check_in.accuracy_meters
        )
        expect(rekapSession.evidence[0].available).toBe(
          boardRow.session.check_in.photo_available
        )
      }

      const totals = rekapEmployee
        ? employeeTotals(rekapEmployee, monthStart, PREVIEW_TODAY)
        : null
      expect({
        days: profile?.monthDays,
        minutes: profile?.monthMinutes,
      }).toEqual(totals ? { days: totals.days, minutes: totals.minutes } : null)
    }
  })

  it("matches the sidebar badge to Perlu keputusan including Supervisor items", () => {
    upsertPreviewCorrection({
      id: TEST_OWNER_CORRECTION_ID,
      employee: "Karyawan Contoh 03",
      employeeId: "e03",
      outletId: "utara",
      outlet: "Outlet Utara",
      date: "2026-11-26",
      sessionDate: "2026-11-26",
      correctionKind: "adjust",
      recordedIn: "06.02",
      recordedOut: "08.05",
      recordedEvidence: ["check_in", "check_out"],
      proposedIn: "06.02",
      proposedOut: "08.15",
      reason: "Waktu keluar perlu dikoreksi.",
      requestedBy: "supervisor",
      status: "pending",
      finalized: false,
    })

    render(<Page />)
    expect(screen.getByRole("link", { name: /Perlu ditindak 10/ })).toBeTruthy()

    cleanup()
    window.history.replaceState({}, "", "/dev-backoffice-perlu-ditindak")
    render(<QueuePage />)
    expect(screen.getByRole("tab", { name: /Perlu keputusan 10/ })).toBeTruthy()
  })
})

describe("Hari ini live clock", () => {
  it("advances running durations each minute and pauses when hidden", () => {
    vi.useFakeTimers()
    render(<Page />)
    expect(durationOf("k01")).toBe("1j 46m")
    expect(screen.getByText(/Diperbarui 08\.41/)).toBeTruthy()

    act(() => {
      vi.advanceTimersByTime(CLOCK_TICK_MS)
    })
    expect(durationOf("k01")).toBe("1j 47m")
    expect(screen.getByText(/Diperbarui 08\.42/)).toBeTruthy()

    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    })
    act(() => {
      vi.advanceTimersByTime(CLOCK_TICK_MS * 3)
    })
    expect(durationOf("k01")).toBe("1j 47m")

    // A closed session shows its Keluar time, not a running duration.
    expect(
      document.querySelector('[data-employee="k03"] [data-duration]')
    ).toBeNull()
  })

  it("formats durations", () => {
    expect(
      formatDuration("2026-11-26T08:00:00+07:00", "2026-11-26T08:46:00+07:00")
    ).toBe("46m")
    expect(
      formatDuration("2026-11-26T03:29:00+07:00", "2026-11-26T08:41:00+07:00")
    ).toBe("5j 12m")
  })
})

describe("Hari ini copy", () => {
  it.each([
    "berisi",
    "sebagian",
    "kosong",
    "tidak-berwenang",
  ])("never uses late/absent wording (%s)", (state) => {
    window.history.replaceState(
      {},
      "",
      `/dev-backoffice-hari-ini?state=${state}`
    )
    render(<Page />)
    fireEvent.click(
      screen.getAllByRole("button", { name: /Karyawan Contoh/ })[0]
    )
    const text = document.body.textContent?.toLowerCase() ?? ""
    for (const word of ["terlambat", "mangkir", "tidak hadir"])
      expect(text).not.toContain(word)
  })
})

describe("Hari ini detail sheet", () => {
  it("opens with both photos and links to Rekap", () => {
    render(<Page />)
    fireEvent.click(screen.getByRole("button", { name: /Karyawan Contoh 03,/ }))
    const sheet = screen.getByRole("dialog")
    expect(
      within(sheet).getByRole("img", { name: "Foto masuk 06.02" })
    ).toBeTruthy()
    expect(
      within(sheet).getByRole("img", { name: "Foto keluar 08.05" })
    ).toBeTruthy()
    expect(within(sheet).getAllByText("Akurasi GPS ±12 m")).toHaveLength(2)
    expect(
      within(sheet).getByRole("link", { name: "Ubah jam" }).getAttribute("href")
    ).toBe("/dev-backoffice-rekap?employee=e03&date=2026-11-26")
    expect(
      within(sheet)
        .getByRole("link", { name: "Lihat rekap" })
        .getAttribute("href")
    ).toBe("/dev-backoffice-rekap?employee=e03")
  })

  it("selects the employee from the activity feed", () => {
    render(<Page />)
    const feed = screen.getByRole("region", { name: "Aktivitas terbaru" })
    const events = within(feed).getAllByRole("button")
    expect(events).toHaveLength(8)
    fireEvent.click(events[0])
    expect(
      within(screen.getByRole("dialog")).getByText("Karyawan Contoh 07")
    ).toBeTruthy()
  })

  it("flags the outside-radius check-in", () => {
    render(<Page />)
    const row = document.querySelector('[data-employee="k01"]')
    expect(row?.textContent).toContain("Di luar radius · 140 m")
  })
})

describe("Hari ini Supervisor", () => {
  it("is scoped to own outlets and read-only", () => {
    window.history.replaceState(
      {},
      "",
      "/dev-backoffice-hari-ini?state=tidak-berwenang"
    )
    render(<Page />)
    const own = EMPLOYEES.filter((employee) =>
      SUPERVISOR_OUTLET_IDS.includes(employee.outlet_id)
    ).map((employee) => employee.id)
    expect(boardRowNames()).toEqual(own)
    expect(tab(/^Sedang bekerja 2\/4$/)).toBeTruthy()
    expect(screen.queryByRole("region", { name: "Outlet Selatan" })).toBeNull()
    const options = Array.from(
      (screen.getByLabelText("Outlet") as HTMLSelectElement).options
    ).map((option) => option.value)
    expect(options).toEqual(["all", ...SUPERVISOR_OUTLET_IDS])

    fireEvent.click(screen.getByRole("button", { name: /Karyawan Contoh 01,/ }))
    const sheet = screen.getByRole("dialog")
    expect(within(sheet).queryByRole("link", { name: "Ubah jam" })).toBeNull()
    expect(
      within(sheet).getByRole("link", { name: "Lihat rekap" })
    ).toBeTruthy()
  })
})

describe("Hari ini states", () => {
  it("renders loading, empty, partial and error", () => {
    render(<Page />)
    setState("memuat")
    expect(screen.getByText("Memuat papan kehadiran.")).toBeTruthy()
    setState("kosong")
    expect(tab(/^Belum absen 9$/)).toBeTruthy()
    expect(
      screen.getByText("Belum ada absen masuk atau keluar hari ini.")
    ).toBeTruthy()
    expect(
      screen.getByText("Belum ada karyawan aktif di outlet ini.")
    ).toBeTruthy()
    setState("sebagian")
    expect(screen.getByText("Outlet Timur belum dimuat")).toBeTruthy()
    setState("gagal")
    expect(screen.getByText("Kehadiran gagal dimuat")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }))
    expect(tab(/^Sedang bekerja 6\/9$/)).toBeTruthy()
  })
})

describe("Hari ini review fixes", () => {
  it("uses the synthetic tenant name only", () => {
    render(<Page />)
    expect(screen.getAllByText("Organisasi Contoh").length).toBeGreaterThan(0)
    expect(document.body.textContent).not.toMatch(/kopi/i)
  })

  it("stacks the open sheet above the feedback toolbar", () => {
    render(<Page />)
    fireEvent.click(screen.getByRole("button", { name: /Karyawan Contoh 01,/ }))
    expect(
      screen.getByRole("dialog").classList.contains("sheet-above-review-fab")
    ).toBe(true)
  })

  it("draws every photo through AttendancePhoto", () => {
    render(<Page />)
    const photos = document.querySelectorAll("#papan-kehadiran [data-photo]")
    expect(photos).toHaveLength(8)
    expect(photos[0].getAttribute("aria-label")).toBe("Foto masuk 06.55")
  })
})
