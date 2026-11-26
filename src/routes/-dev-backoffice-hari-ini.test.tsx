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
import { PERLU_DITINDAK_HREF, Route } from "./dev-backoffice-hari-ini"
import {
  EMPLOYEES,
  SUPERVISOR_OUTLET_IDS,
} from "./dev-backoffice-hari-ini/-fixture"
import {
  boardRows,
  CLOCK_TICK_MS,
  filterCounts,
  formatDuration,
} from "./dev-backoffice-hari-ini/-model"

const Page = Route.options.component as ComponentType

beforeEach(() => {
  window.history.replaceState({}, "", "/dev-backoffice-hari-ini")
})
afterEach(() => {
  cleanup()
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
    ).toBe("/dev-backoffice-rekap?employee=k03&date=2026-11-26")
    expect(
      within(sheet)
        .getByRole("link", { name: "Lihat 7 hari terakhir" })
        .getAttribute("href")
    ).toBe("/dev-backoffice-rekap?employee=k03&date=2026-11-26&range=7d")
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
      within(sheet).getByRole("link", { name: "Lihat 7 hari terakhir" })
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
