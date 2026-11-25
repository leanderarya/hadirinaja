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
import { TOAST_ACTION_VISIBLE_MS } from "@/components/backoffice/toast"
import { OWNER_UPDATED, Route } from "./dev-backoffice-rekap"
import {
  correctionPayload,
  formatHoursTotal,
  INITIAL_EMPLOYEES,
  PRESET_PERIODS,
  reconstructionPayload,
  teamTotals,
} from "./dev-backoffice-rekap/-data"

const Page = Route.options.component as ComponentType
const scrollIntoView = vi.fn()

beforeEach(() => {
  window.history.replaceState({}, "", "/dev-backoffice-rekap")
  scrollIntoView.mockReset()
  Element.prototype.scrollIntoView = scrollIntoView
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const kpis = () => screen.getByRole("region", { name: "Ringkasan periode" })
const kpiText = () => kpis().textContent ?? ""
const issuesButton = () =>
  within(kpis()).getByRole("button", { name: /Perlu dicek/ })
const detail = () => screen.getByRole("region", { name: /Karyawan Contoh/ })
const rowNames = () =>
  screen
    .getAllByRole("button", { name: /lihat rincian harian/ })
    .map((button) => button.getAttribute("aria-label")?.split(",")[0])
function setState(value: string) {
  if (!screen.queryByLabelText("Keadaan pratinjau")) {
    fireEvent.click(
      screen.getByRole("button", { name: "Pratinjau DEV, atur keadaan" })
    )
  }
  fireEvent.change(screen.getByLabelText("Keadaan pratinjau"), {
    target: { value },
  })
}

function expectTotals(period: keyof typeof PRESET_PERIODS) {
  const { from, to } = PRESET_PERIODS[period]
  const totals = teamTotals(INITIAL_EMPLOYEES, from, to)
  expect(kpiText()).toContain(`Hari masuk${totals.days}`)
  expect(kpiText()).toContain(`Total jam${formatHoursTotal(totals.minutes)}`)
  expect(kpiText()).toContain(`Perlu dicek${totals.issues}`)
  return totals
}

describe("offline Rekap preview", () => {
  it("mirrors the management correction and reconstruction payloads", () => {
    const employee = INITIAL_EMPLOYEES[4]
    expect(
      correctionPayload(
        { id: "s1", date: "2026-11-24", checkIn: "08.03", checkOut: null },
        "17.00",
        " Ditutup "
      )
    ).toEqual({
      effective_check_out_at: "2026-11-24T17:00:00",
      reason: "Ditutup",
    })
    expect(
      reconstructionPayload(employee, "2026-11-24", "13.00", "21.00", "Dicatat")
    ).toEqual({
      employee_id: employee.apiId,
      work_date: "2026-11-24",
      effective_check_in_at: "2026-11-24T13:00:00",
      effective_check_out_at: "2026-11-24T21:00:00",
      effective_outlet_id: 2,
      reason: "Dicatat",
    })
  })

  it("keeps fixture dates on local calendar days (no timezone shift)", () => {
    const dates = INITIAL_EMPLOYEES.flatMap((employee) =>
      employee.sessions.map(({ date }) => date)
    )
    expect(dates.every((date) => date >= "2026-10-01")).toBe(true)
    expect(dates.every((date) => date <= "2026-11-25")).toBe(true)
  })

  it("recomputes KPI totals when switching periods, including last month", () => {
    render(<Page />)
    const month = expectTotals("month")
    fireEvent.click(screen.getByRole("button", { name: "Bulan lalu" }))
    const lastMonth = expectTotals("last-month")
    expect(lastMonth.days).toBeGreaterThan(0)
    expect(lastMonth.days).not.toBe(month.days)
    expect(screen.getByText("1–31 Okt 2026")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Minggu ini" }))
    expectTotals("week")
    expect(screen.getByText("Harian · 7 hari")).toBeTruthy()
  })

  it("narrows KPI totals by outlet", () => {
    render(<Page />)
    fireEvent.change(screen.getByLabelText("Filter outlet"), {
      target: { value: "selatan" },
    })
    const { from, to } = PRESET_PERIODS.month
    const totals = teamTotals(
      INITIAL_EMPLOYEES.filter(({ outletId }) => outletId === "selatan"),
      from,
      to
    )
    expect(kpiText()).toContain(`Hari masuk${totals.days}`)
    expect(rowNames()).toHaveLength(4)
  })

  it("validates the custom date range", () => {
    render(<Page />)
    fireEvent.click(screen.getByRole("button", { name: "Pilih tanggal" }))
    fireEvent.change(screen.getByLabelText("Dari"), {
      target: { value: "2026-11-20" },
    })
    fireEvent.change(screen.getByLabelText("Sampai"), {
      target: { value: "2026-11-10" },
    })
    expect(
      screen.getByText("Tanggal akhir harus sama atau setelah tanggal awal.")
    ).toBeTruthy()
    expect(
      (screen.getByRole("button", { name: "Terapkan" }) as HTMLButtonElement)
        .disabled
    ).toBe(true)
    fireEvent.change(screen.getByLabelText("Sampai"), {
      target: { value: "2026-11-24" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Terapkan" }))
    expect(screen.getByText("Harian · 5 hari")).toBeTruthy()
    expect(screen.getByRole("button", { name: /20–24 Nov 2026/ })).toBeTruthy()
  })

  it("sorts with a truthful aria-sort and toggles direction", () => {
    render(<Page />)
    const nameHeader = screen.getByRole("button", { name: /^Nama/ })
    const daysHeader = screen.getByRole("button", { name: /^Hari masuk/ })
    expect(nameHeader.closest("th")?.getAttribute("aria-sort")).toBe(
      "ascending"
    )
    expect(rowNames()[0]).toBe("Karyawan Contoh 01")
    fireEvent.click(daysHeader)
    expect(daysHeader.closest("th")?.getAttribute("aria-sort")).toBe(
      "descending"
    )
    expect(nameHeader.closest("th")?.getAttribute("aria-sort")).toBe("none")
    const { from, to } = PRESET_PERIODS.month
    const days = (name: string | undefined) => {
      const employee = INITIAL_EMPLOYEES.find((item) => item.name === name)
      return employee?.sessions.filter(({ date }) => date >= from && date <= to)
        .length
    }
    const descending = rowNames().map(days) as number[]
    expect([...descending].sort((a, b) => b - a)).toEqual(descending)
    fireEvent.click(daysHeader)
    expect(daysHeader.closest("th")?.getAttribute("aria-sort")).toBe(
      "ascending"
    )
    const ascending = rowNames().map(days) as number[]
    expect([...ascending].sort((a, b) => a - b)).toEqual(ascending)
  })

  it("filters to Perlu dicek, auto-selects the first employee and scrolls to the incomplete day", () => {
    render(<Page />)
    expect(screen.queryByRole("region", { name: /Karyawan Contoh/ })).toBeNull()
    fireEvent.click(issuesButton())
    expect(issuesButton().getAttribute("aria-pressed")).toBe("true")
    expect(rowNames()).toEqual(["Karyawan Contoh 01", "Karyawan Contoh 06"])
    expect(
      within(detail()).getByRole("heading", { name: "Karyawan Contoh 01" })
    ).toBeTruthy()
    const target = scrollIntoView.mock.contexts.at(-1) as HTMLElement
    expect(target.getAttribute("data-date")).toBe("2026-11-24")
    expect(target.getAttribute("data-highlighted")).toBe("true")
    // Detail open: the strip column is hidden and the issue caption stays whole.
    expect(screen.queryByText(/^Harian ·/)).toBeNull()
    expect(
      screen.queryAllByRole("img", { name: /^Strip harian/ })
    ).toHaveLength(0)
    expect(screen.getAllByText("1 lupa keluar").length).toBeGreaterThan(0)
    fireEvent.click(issuesButton())
    expect(rowNames()).toHaveLength(8)
  })

  it("requires a reason for Tutup absen keluar, recomputes totals and undoes", () => {
    render(<Page />)
    const before = expectTotals("month")
    fireEvent.click(issuesButton())
    fireEvent.click(
      within(detail()).getByRole("button", { name: "Tutup absen keluar" })
    )
    const form = screen.getByRole("form", { name: /Tutup absen keluar/ })
    // Check-in stays as recorded; only checkout is editable.
    expect(within(form).queryByLabelText("Masuk")).toBeNull()
    expect(
      (within(form).getByLabelText("Keluar") as HTMLInputElement).value
    ).toBe("17:00")
    expect(within(form).getByText(/Saran: jam tutup Outlet Utara 17.00/))
    fireEvent.click(
      within(form).getByRole("button", { name: "Simpan koreksi" })
    )
    expect(within(form).getByRole("alert").textContent).toBe(
      "Tulis alasan koreksi."
    )
    const reason = within(form).getByLabelText(/Alasan koreksi/)
    expect(reason.getAttribute("aria-invalid")).toBe("true")
    expect(document.activeElement).toBe(reason)

    fireEvent.change(reason, {
      target: { value: "Lupa absen keluar, dikonfirmasi lewat telepon" },
    })
    fireEvent.click(
      within(form).getByRole("button", { name: "Simpan koreksi" })
    )
    expect(screen.getByRole("status").textContent).toContain(OWNER_UPDATED)
    expect(within(detail()).getByText("Diperbarui oleh Owner")).toBeTruthy()
    expect(kpiText()).toContain(`Perlu dicek${before.issues - 1}`)
    expect(kpiText()).not.toContain(
      `Total jam${formatHoursTotal(before.minutes)}`
    )
    // The corrected employee stays visible inside the issue filter.
    expect(rowNames()).toContain("Karyawan Contoh 01")

    fireEvent.click(screen.getByRole("button", { name: "Batalkan" }))
    expectTotals("month")
    expect(within(detail()).queryByText("Diperbarui oleh Owner")).toBeNull()
    expect(screen.getByRole("status").textContent).toContain(
      "Koreksi dibatalkan"
    )
  })

  it("keeps an undo toast for 6 s", () => {
    vi.useFakeTimers()
    render(<Page />)
    fireEvent.click(issuesButton())
    fireEvent.click(screen.getByRole("button", { name: "Tutup absen keluar" }))
    fireEvent.change(screen.getByLabelText(/Alasan koreksi/), {
      target: { value: "Dikonfirmasi" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Simpan koreksi" }))
    expect(screen.getByText(OWNER_UPDATED)).toBeTruthy()
    act(() => vi.advanceTimersByTime(TOAST_ACTION_VISIBLE_MS - 10))
    expect(screen.getByText(OWNER_UPDATED)).toBeTruthy()
    act(() => vi.advanceTimersByTime(200))
    expect(screen.queryByText(OWNER_UPDATED)).toBeNull()
  })

  it("records attendance on an empty past day with time and reason validation", () => {
    render(<Page />)
    fireEvent.click(screen.getByRole("button", { name: "Bulan lalu" }))
    const before = expectTotals("last-month")
    fireEvent.click(
      screen.getByRole("button", {
        name: "Karyawan Contoh 04, lihat rincian harian",
      })
    )
    const day = detail().querySelector(
      '[data-date="2026-10-01"]'
    ) as HTMLElement
    expect(within(day).getByText("Tidak ada sesi")).toBeTruthy()
    fireEvent.click(within(day).getByRole("button", { name: "Catat presensi" }))
    const form = within(day).getByRole("form", { name: /Catat presensi/ })
    fireEvent.change(within(form).getByLabelText("Masuk"), {
      target: { value: "18:00" },
    })
    fireEvent.change(within(form).getByLabelText(/Alasan koreksi/), {
      target: { value: "Absen manual, HP karyawan rusak" },
    })
    fireEvent.click(
      within(form).getByRole("button", { name: "Simpan koreksi" })
    )
    expect(within(form).getByRole("alert").textContent).toBe(
      "Jam keluar harus setelah jam masuk."
    )
    fireEvent.change(within(form).getByLabelText("Masuk"), {
      target: { value: "08:00" },
    })
    fireEvent.click(
      within(form).getByRole("button", { name: "Simpan koreksi" })
    )
    expect(screen.getByText(OWNER_UPDATED)).toBeTruthy()
    expect(within(day).getByText("08.00–17.00")).toBeTruthy()
    expect(within(day).getByText("Diperbarui oleh Owner")).toBeTruthy()
    expect(kpiText()).toContain(`Hari masuk${before.days + 1}`)
    // Future days are never offered for recording.
    fireEvent.click(screen.getByRole("button", { name: "Bulan ini" }))
    fireEvent.click(
      screen.getByRole("button", {
        name: "Karyawan Contoh 04, lihat rincian harian",
      })
    )
    expect(detail().querySelector('[data-date="2026-11-26"]')).toBeNull()
  })

  it("keeps Supervisor read-only and supports the no-access toggle", () => {
    render(<Page />)
    setState("tidak-berwenang")
    fireEvent.click(issuesButton())
    expect(
      within(detail()).getByText(/Mode Supervisor: hanya melihat/)
    ).toBeTruthy()
    expect(
      screen.queryByRole("button", { name: "Tutup absen keluar" })
    ).toBeNull()
    expect(screen.queryByRole("button", { name: /Catat presensi/ })).toBeNull()
    if (!screen.queryByLabelText("Keadaan pratinjau")) {
      fireEvent.click(
        screen.getByRole("button", { name: "Pratinjau DEV, atur keadaan" })
      )
    }
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Supervisor boleh melihat rekap" })
    )
    expect(screen.getByText("Rekap hanya dapat dibuka Owner")).toBeTruthy()
    expect(issuesButton().getAttribute("aria-pressed")).toBe("false")
  })

  it("renders loading, empty and failed states", () => {
    render(<Page />)
    setState("memuat")
    expect(screen.getByText("Memuat rekap…")).toBeTruthy()
    setState("kosong")
    expect(screen.getByText("Belum ada presensi di periode ini")).toBeTruthy()
    expect(kpiText()).toContain("Hari masuk0")
    expect(
      (screen.getByRole("button", { name: /Unduh CSV/ }) as HTMLButtonElement)
        .disabled
    ).toBe(true)
    setState("gagal")
    expect(
      screen.getByText("Rekap belum dapat dimuat. Coba lagi.")
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }))
    expect(rowNames()).toHaveLength(8)
    expect(window.location.search).toBe("")
  })

  it("never uses schedule-absence language", () => {
    render(<Page />)
    const forbidden = /mangkir|tidak hadir|\balpa\b/i
    const check = () => expect(document.body.textContent).not.toMatch(forbidden)
    check()
    for (const period of ["Bulan lalu", "Minggu ini"]) {
      fireEvent.click(screen.getByRole("button", { name: period }))
      fireEvent.click(
        screen.getAllByRole("button", { name: /lihat rincian harian/ })[3]
      )
      check()
    }
    for (const state of ["kosong", "gagal", "tidak-berwenang"]) {
      setState(state)
      check()
    }
  })
})
