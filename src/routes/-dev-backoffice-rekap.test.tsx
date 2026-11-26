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
  previewCorrectionId,
  removePreviewCorrection,
} from "@/components/backoffice/preview-store"
import { TOAST_ACTION_VISIBLE_MS } from "@/components/backoffice/toast"
import { Route as QueueRoute } from "./dev-backoffice-perlu-ditindak"
import {
  OWNER_PENDING,
  OWNER_UPDATED,
  Route,
  restoreAppliedCorrection,
} from "./dev-backoffice-rekap"
import {
  correctionDiff,
  correctionPayload,
  employeeTotals,
  evidenceDistance,
  formatDay,
  formatDuration,
  formatHoursTotal,
  fromMinutes,
  INITIAL_EMPLOYEES,
  intervalMinutes,
  isValidCalendarDate,
  OUTLETS,
  PRESET_PERIODS,
  reconstructionPayload,
  teamTotals,
  toMinutes,
} from "./dev-backoffice-rekap/-data"
import {
  evidenceAvailable,
  evidenceOf,
  missingPhotos,
} from "./dev-backoffice-rekap/-photo"

const Page = Route.options.component as ComponentType
const QueuePage = QueueRoute.options.component as ComponentType
const TEST_CORRECTION_IDS = [
  previewCorrectionId("e02", "2026-11-24"),
  previewCorrectionId("e04", "2026-10-01"),
]
const scrollIntoView = vi.fn()

beforeEach(() => {
  window.history.replaceState({}, "", "/dev-backoffice-rekap")
  for (const id of TEST_CORRECTION_IDS) removePreviewCorrection(id)
  scrollIntoView.mockReset()
  Element.prototype.scrollIntoView = scrollIntoView
})
afterEach(() => {
  cleanup()
  for (const id of TEST_CORRECTION_IDS) removePreviewCorrection(id)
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

const OWNER_APPLY_LABEL =
  "Simulasi: koreksi Owner langsung berlaku (butuh perubahan backend)"

function enableOwnerApplies() {
  if (!screen.queryByRole("checkbox", { name: OWNER_APPLY_LABEL }))
    fireEvent.click(
      screen.getAllByRole("button", {
        name: "Pratinjau DEV, atur keadaan",
      })[0]
    )
  fireEvent.click(screen.getByRole("checkbox", { name: OWNER_APPLY_LABEL }))
}

function expectTotals(period: keyof typeof PRESET_PERIODS) {
  const { from, to } = PRESET_PERIODS[period]
  const totals = teamTotals(INITIAL_EMPLOYEES, from, to)
  expect(kpiText()).toContain(`Hari masuk${totals.days}`)
  expect(kpiText()).toContain(`Total jam${formatHoursTotal(totals.minutes)}`)
  expect(kpiText()).toContain(`Perlu dicek${totals.issues}`)
  return totals
}

/** Karyawan Contoh 02 on 24 Nov: a complete session. Opens the detail (and the form). */
function openAdjust(withForm = true) {
  const employee = INITIAL_EMPLOYEES[1]
  const date = "2026-11-24"
  const session = employee.sessions.find((item) => item.date === date)
  if (!session?.checkOut)
    throw new Error("fixture: expected a complete session")
  fireEvent.click(
    screen.getByRole("button", {
      name: "Karyawan Contoh 02, lihat rincian harian",
    })
  )
  const day = detail().querySelector(`[data-date="${date}"]`) as HTMLElement
  if (withForm)
    fireEvent.click(
      within(day).getByRole("button", { name: `Ubah jam, ${formatDay(date)}` })
    )
  return { employee, session, day, date }
}

function submitAdjust(
  day: HTMLElement,
  checkOut: string,
  submit = "Kirim koreksi"
) {
  const form = within(day).getByRole("form", { name: /Ubah jam/ })
  fireEvent.change(within(form).getByLabelText("Keluar"), {
    target: { value: checkOut.replace(".", ":") },
  })
  fireEvent.click(
    within(form).getByRole("button", { name: "Lupa absen keluar" })
  )
  fireEvent.click(within(form).getByRole("button", { name: submit }))
}

describe("offline Rekap preview", () => {
  it("mirrors the management correction and reconstruction payloads", () => {
    const employee = INITIAL_EMPLOYEES[4]
    expect(
      correctionPayload(
        {
          id: "s1",
          apiId: 1,
          date: "2026-11-24",
          checkIn: "08.03",
          checkOut: null,
          evidence: [],
        },
        "08.03",
        "17.00",
        " Ditutup "
      )
    ).toEqual({
      effective_check_out_at: "2026-11-24T17:00:00+07:00",
      reason: "Ditutup",
    })
    // Only changed times are sent.
    expect(
      correctionPayload(
        {
          id: "s2",
          apiId: 2,
          date: "2026-11-23",
          checkIn: "07.55",
          checkOut: "16.43",
          evidence: [],
        },
        "07.50",
        "16.00",
        "Absen keluar terlambat dicatat"
      )
    ).toEqual({
      effective_check_in_at: "2026-11-23T07:50:00+07:00",
      effective_check_out_at: "2026-11-23T16:00:00+07:00",
      reason: "Absen keluar terlambat dicatat",
    })
    expect(
      reconstructionPayload(employee, "2026-11-24", "13.00", "21.00", "Dicatat")
    ).toEqual({
      employee_id: employee.apiId,
      work_date: "2026-11-24",
      effective_check_in_at: "2026-11-24T13:00:00+07:00",
      effective_check_out_at: "2026-11-24T21:00:00+07:00",
      effective_outlet_id: 2,
      reason: "Dicatat",
    })
  })

  it("uses next-day outlet instants only after an explicit overnight choice", () => {
    expect(intervalMinutes("2026-11-24", "23.30", "01.10", true)).toBe(100)
    expect(intervalMinutes("2026-11-24", "23.30", "01.10", false)).toBe(0)

    const session = {
      id: "overnight",
      apiId: 3,
      date: "2026-11-24",
      checkIn: "23.30",
      checkOut: null,
      evidence: [],
    }
    expect(
      correctionPayload(
        session,
        "23.30",
        "01.10",
        "Dikonfirmasi",
        "Asia/Jakarta",
        true
      )
    ).toEqual({
      effective_check_out_at: "2026-11-25T01:10:00+07:00",
      reason: "Dikonfirmasi",
    })
    expect(
      reconstructionPayload(
        INITIAL_EMPLOYEES[0],
        "2026-11-24",
        "23.30",
        "01.10",
        "Dikonfirmasi",
        true
      ).effective_check_out_at
    ).toBe("2026-11-25T01:10:00+07:00")
  })

  it("keeps fixture dates on local calendar days (no timezone shift)", () => {
    const dates = INITIAL_EMPLOYEES.flatMap((employee) =>
      employee.sessions.map(({ date }) => date)
    )
    expect(dates.every((date) => date >= "2026-10-01")).toBe(true)
    expect(dates.every((date) => date <= "2026-11-26")).toBe(true)
  })

  it("validates calendar dates and derives photo availability from expiry", () => {
    expect(isValidCalendarDate("2024-02-29")).toBe(true)
    expect(isValidCalendarDate("2026-02-29")).toBe(false)
    expect(isValidCalendarDate("2026-11-31")).toBe(false)

    const session = INITIAL_EMPLOYEES[0].sessions.find(
      ({ date }) => date === "2026-10-01"
    )
    const photo = evidenceOf(session, "check_in")
    expect(photo?.available).toBe(true)
    expect(photo && evidenceAvailable(photo)).toBe(false)
    expect(missingPhotos(session)).toContain(photo)
    if (photo) {
      expect(
        evidenceAvailable(
          {
            ...photo,
            available: true,
            expires_at: "2026-12-01T00:00:00+07:00",
          },
          Date.parse("2026-11-01T00:00:00+07:00")
        )
      ).toBe(true)
      expect(
        evidenceAvailable(
          {
            ...photo,
            available: false,
            expires_at: "2026-12-01T00:00:00+07:00",
          },
          Date.parse("2026-11-01T00:00:00+07:00")
        )
      ).toBe(false)
    }
  })

  it("undoes an applied correction without replacing unrelated employee state", () => {
    const employee = INITIAL_EMPLOYEES[0]
    const date = "2026-11-24"
    const previous = employee.sessions.find((session) => session.date === date)
    const unrelatedDate = "2026-11-23"
    const changed = {
      ...employee,
      sessions: employee.sessions.map((session) =>
        session.date === date
          ? {
              ...session,
              checkOut: "16.00",
              ownerCorrection: { kind: "adjust" as const, reason: "Updated" },
            }
          : session.date === unrelatedDate
            ? { ...session, flagged: true }
            : session
      ),
    }

    const restored = restoreAppliedCorrection(changed, date, previous)
    expect(
      restored.sessions.find((session) => session.date === date)
    ).toMatchObject({
      checkOut: previous?.checkOut,
      ownerCorrection: previous?.ownerCorrection,
    })
    expect(
      restored.sessions.find((session) => session.date === unrelatedDate)
        ?.flagged
    ).toBe(true)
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
    expect(rowNames()).toHaveLength(3)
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
    expect(rowNames()).toHaveLength(9)
  })

  it("requires a reason for Tutup absen keluar, recomputes totals and undoes", () => {
    render(<Page />)
    enableOwnerApplies()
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
    // Prefilled with the outlet closing time, so the helper is not offered.
    expect(
      within(form).queryByRole("button", { name: /Samakan dengan jam tutup/ })
    ).toBeNull()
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
    enableOwnerApplies()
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
    render(
      <>
        <Page />
        <QueuePage />
      </>
    )
    enableOwnerApplies()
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
    fireEvent.change(within(form).getByLabelText("Keluar"), {
      target: { value: "18:00" },
    })
    fireEvent.change(within(form).getByLabelText(/Alasan koreksi/), {
      target: { value: "Absen manual, HP karyawan rusak" },
    })
    fireEvent.click(within(form).getByRole("button", { name: "Kirim koreksi" }))
    expect(within(form).getByRole("alert").textContent).toBe(
      "Jam keluar harus setelah jam masuk."
    )
    fireEvent.change(within(form).getByLabelText("Masuk"), {
      target: { value: "08:00" },
    })
    fireEvent.change(within(form).getByLabelText("Keluar"), {
      target: { value: "17:00" },
    })
    fireEvent.click(within(form).getByRole("button", { name: "Kirim koreksi" }))
    expect(screen.getByText(OWNER_PENDING)).toBeTruthy()
    expect(within(day).getByTestId("pending-correction").textContent).toContain(
      "Usulan 08.00–17.00 · menunggu ditetapkan"
    )
    expect(within(day).queryByText("Diperbarui oleh Owner")).toBeNull()
    const ownerRow = screen.getByRole("button", {
      name: "Karyawan Contoh 04, Catat presensi, Koreksi oleh Owner, Baru diajukan",
    })
    fireEvent.click(ownerRow)
    const ownerEvidence = screen.getByRole("region", {
      name: "Bukti sesi tercatat",
    })
    expect(
      within(ownerEvidence).getByText("Tidak ada bukti: koreksi administratif")
    ).toBeTruthy()
    expect(kpiText()).toContain(`Hari masuk${before.days}`)
    // Future days are never offered for recording.
    fireEvent.click(screen.getByRole("button", { name: "Bulan ini" }))
    fireEvent.click(
      screen.getByRole("button", {
        name: "Karyawan Contoh 04, lihat rincian harian",
      })
    )
    expect(detail().querySelector('[data-date="2026-11-27"]')).toBeNull()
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
    expect(rowNames()).toHaveLength(9)
    expect(window.location.search).toBe("")
  })

  it("shows a live diff for Ubah jam and requires a reason", () => {
    render(<Page />)
    const { session, day } = openAdjust()
    const form = within(day).getByRole("form", { name: /Ubah jam/ })
    expect(
      (within(form).getByLabelText("Masuk") as HTMLInputElement).value
    ).toBe(session.checkIn.replace(".", ":"))
    expect(within(form).queryByTestId("correction-diff")).toBeNull()
    const out = session.checkOut as string
    const earlier = fromMinutes(toMinutes(out) - 43)
    fireEvent.change(within(form).getByLabelText("Keluar"), {
      target: { value: earlier.replace(".", ":") },
    })
    expect(within(form).getByTestId("correction-diff").textContent).toBe(
      `Keluar ${out} → ${earlier} · durasi −43m`
    )
    fireEvent.click(within(form).getByRole("button", { name: "Kirim koreksi" }))
    expect(within(form).getByRole("alert").textContent).toBe(
      "Tulis alasan koreksi."
    )
    fireEvent.click(
      within(form).getByRole("button", {
        name: "Absen keluar terlambat dicatat",
      })
    )
    expect(
      (within(form).getByLabelText(/Alasan koreksi/) as HTMLTextAreaElement)
        .value
    ).toBe("Absen keluar terlambat dicatat")
    expect(
      correctionDiff(
        {
          date: "2026-11-24",
          checkIn: "08.00",
          checkOut: "16.43",
        },
        "08.00",
        "16.00"
      )
    ).toBe("Keluar 16.43 → 16.00 · durasi −43m")
  })

  it("accepts 1–1000 trimmed reason characters and rejects 1001", () => {
    render(<Page />)
    const { day, session } = openAdjust()
    const form = within(day).getByRole("form", { name: /Ubah jam/ })
    const checkout = fromMinutes(toMinutes(session.checkOut as string) - 1)
    fireEvent.change(within(form).getByLabelText("Keluar"), {
      target: { value: checkout.replace(".", ":") },
    })
    const reason = within(form).getByLabelText(/Alasan koreksi/)
    expect(reason.getAttribute("maxlength")).toBe("1000")
    fireEvent.change(reason, { target: { value: "x".repeat(1001) } })
    fireEvent.click(within(form).getByRole("button", { name: "Kirim koreksi" }))
    expect(
      within(form).getByText("Alasan koreksi maksimal 1.000 karakter.")
    ).toBeTruthy()

    fireEvent.change(reason, { target: { value: "x".repeat(1000) } })
    fireEvent.click(within(form).getByRole("button", { name: "Kirim koreksi" }))
    expect(within(day).getByTestId("pending-correction")).toBeTruthy()
    fireEvent.click(
      within(day).getByRole("button", { name: "Batalkan usulan" })
    )
  })

  it("requires opting in before an earlier checkout can cross midnight", () => {
    render(<Page />)
    const { day } = openAdjust()
    const form = within(day).getByRole("form", { name: /Ubah jam/ })
    expect(
      within(form).queryByRole("checkbox", { name: "Keluar keesokan hari" })
    ).toBeNull()
    fireEvent.change(within(form).getByLabelText("Masuk"), {
      target: { value: "23:30" },
    })
    fireEvent.change(within(form).getByLabelText("Keluar"), {
      target: { value: "01:10" },
    })
    const nextDay = within(form).getByRole("checkbox", {
      name: "Keluar keesokan hari",
    })
    expect((nextDay as HTMLButtonElement).getAttribute("aria-checked")).toBe(
      "false"
    )
    fireEvent.click(within(form).getByRole("button", { name: "Kirim koreksi" }))
    expect(
      within(form).getByText(
        "Tandai keluar keesokan hari untuk jam yang melewati tengah malam."
      )
    ).toBeTruthy()

    fireEvent.click(nextDay)
    fireEvent.change(within(form).getByLabelText(/Alasan koreksi/), {
      target: { value: "Dikonfirmasi" },
    })
    fireEvent.click(within(form).getByRole("button", { name: "Kirim koreksi" }))
    expect(within(day).getByTestId("pending-correction").textContent).toContain(
      "Usulan 23.30–01.10 keesokan hari · menunggu ditetapkan"
    )
  })

  it("keeps recorded times while a correction is pending, applies it with the toggle", () => {
    render(<Page />)
    const { employee, session, day } = openAdjust()
    const header = () =>
      within(detail()).getByText("Total jam").nextElementSibling?.textContent
    const before = employeeTotals(employee, "2026-11-01", "2026-11-30")
    const earlier = fromMinutes(toMinutes(session.checkOut as string) - 43)
    submitAdjust(day, earlier)
    // Pending (default): record and totals unchanged, proposal + way forward shown.
    expect(screen.getByRole("status").textContent).toContain(OWNER_PENDING)
    expect(
      within(day).getByText(`${session.checkIn}–${session.checkOut}`)
    ).toBeTruthy()
    expect(within(day).getByTestId("pending-correction").textContent).toContain(
      `Usulan keluar ${earlier} · menunggu ditetapkan`
    )
    expect(
      within(day).getByRole("link", { name: "Tetapkan di Perlu ditindak" })
    ).toBeTruthy()
    expect(header()).toBe(formatDuration(before.minutes))
    expect(within(day).queryByText("Diperbarui oleh Owner")).toBeNull()
    fireEvent.click(
      within(day).getByRole("button", { name: "Batalkan usulan" })
    )
    expect(within(day).queryByTestId("pending-correction")).toBeNull()

    // Applied (toggle on): record changes, badge shows, totals recompute.
    fireEvent.click(
      screen.getByRole("button", { name: "Pratinjau DEV, atur keadaan" })
    )
    const ownerApplyToggle = screen.getByRole("checkbox", {
      name: OWNER_APPLY_LABEL,
    })
    expect(ownerApplyToggle.getAttribute("aria-checked")).toBe("false")
    fireEvent.click(ownerApplyToggle)
    fireEvent.click(within(day).getByRole("button", { name: /^Ubah jam/ }))
    submitAdjust(day, earlier, "Simpan koreksi")
    expect(screen.getByRole("status").textContent).toContain(OWNER_UPDATED)
    expect(within(day).getByText(`${session.checkIn}–${earlier}`)).toBeTruthy()
    expect(within(day).getByText("Diperbarui oleh Owner")).toBeTruthy()
    expect(header()).toBe(formatDuration(before.minutes - 43))
    fireEvent.click(
      screen.getByRole("button", { name: "Pratinjau DEV, atur keadaan" })
    )
    fireEvent.click(screen.getByText("Payload terakhir"))
    expect(screen.getByText(/"hypothetical": true/)).toBeTruthy()
    expect(
      screen.getByText(
        /Simulasi hipotetis; backend saat ini tetap mengembalikan/
      )
    ).toBeTruthy()
  })

  it("shares a pending Owner correction with the queue and removes it on cancellation", () => {
    render(
      <>
        <Page />
        <QueuePage />
      </>
    )
    const { day, session } = openAdjust()
    const earlier = fromMinutes(toMinutes(session.checkOut as string) - 43)
    submitAdjust(day, earlier)

    expect(within(day).getByTestId("pending-correction")).toBeTruthy()
    expect(screen.getByRole("tab", { name: /Perlu keputusan 10/ })).toBeTruthy()
    const queue = screen.getByRole("region", { name: "Antrean Perlu ditindak" })
    const ownerGroup = within(queue).getByRole("heading", {
      name: "Koreksi oleh Owner",
    })
    const employeeGroup = within(queue).getByRole("heading", {
      name: "Permintaan karyawan",
    })
    expect(
      ownerGroup.compareDocumentPosition(employeeGroup) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    const ownerRow = screen.getByRole("button", {
      name: "Karyawan Contoh 02, Ubah jam, Koreksi oleh Owner, Baru diajukan",
    })
    expect(ownerRow).toBeTruthy()
    expect(within(ownerRow).getByText("Ubah jam")).toBeTruthy()
    expect(within(ownerRow).getByText("Koreksi oleh Owner")).toBeTruthy()
    fireEvent.click(ownerRow)
    expect(screen.getAllByText("Koreksi oleh Owner").length).toBeGreaterThan(1)
    expect(screen.getByText("Alasan Owner")).toBeTruthy()

    fireEvent.click(
      within(day).getByRole("button", { name: "Batalkan usulan" })
    )
    expect(within(day).queryByTestId("pending-correction")).toBeNull()
    expect(
      screen.queryByRole("button", {
        name: "Karyawan Contoh 02, Ubah jam, Koreksi oleh Owner, Baru diajukan",
      })
    ).toBeNull()
    expect(screen.getByRole("tab", { name: /Perlu keputusan 9/ })).toBeTruthy()
  })

  it("preserves overnight checkout meaning and duration in the decision queue", () => {
    render(
      <>
        <Page />
        <QueuePage />
      </>
    )
    const { day } = openAdjust()
    const form = within(day).getByRole("form", { name: /Ubah jam/ })
    fireEvent.change(within(form).getByLabelText("Masuk"), {
      target: { value: "22:00" },
    })
    fireEvent.change(within(form).getByLabelText("Keluar"), {
      target: { value: "06:00" },
    })
    fireEvent.click(
      within(form).getByRole("checkbox", { name: "Keluar keesokan hari" })
    )
    fireEvent.change(within(form).getByLabelText(/Alasan koreksi/), {
      target: { value: "Shift malam dikonfirmasi Owner" },
    })
    fireEvent.click(within(form).getByRole("button", { name: "Kirim koreksi" }))

    const ownerRow = screen.getByRole("button", {
      name: "Karyawan Contoh 02, Ubah jam, Koreksi oleh Owner, Baru diajukan",
    })
    fireEvent.click(ownerRow)
    const evidence = screen.getByRole("region", {
      name: "Bukti sesi tercatat",
    })
    expect(within(evidence).getByText("Masuk · 07.48")).toBeTruthy()
    expect(within(evidence).getByText("Keluar · 16.43")).toBeTruthy()
    expect(within(evidence).queryByText(/Lokasi/)).toBeNull()
    expect(within(evidence).queryByText(/22\.00/)).toBeNull()
    expect(screen.getByText("Alasan Owner")).toBeTruthy()
    expect(screen.getByText("06.00 keesokan hari")).toBeTruthy()
    expect(screen.getByText("8j 00m")).toBeTruthy()
    expect(screen.getByText("−0j 55m")).toBeTruthy()
    expect(
      screen.getByRole("img", {
        name: /usulan 22\.00–06\.00 keesokan hari.*→ besok 06\.00/,
      })
    ).toBeTruthy()
    expect(screen.getByText("→ besok 06.00")).toBeTruthy()
  })

  it("opens Bukti presensi with a 14-day filmstrip and moves days with the arrow keys", () => {
    render(<Page />)
    const { day, date } = openAdjust(false)
    fireEvent.click(
      within(day).getByRole("button", {
        name: `Foto masuk ${formatDay(date)}, lihat bukti`,
      })
    )
    const dialog = screen.getByRole("dialog", { name: "Bukti presensi" })
    const strip = within(dialog).getByRole("list", { name: /14 hari/ })
    expect(within(strip).getAllByRole("button")).toHaveLength(14)
    const current = () =>
      strip.querySelector('[aria-current="date"]')?.getAttribute("data-date")
    expect(current()).toBe(date)
    expect(within(dialog).getByText("Akurasi GPS")).toBeTruthy()
    fireEvent.keyDown(dialog, { key: "ArrowLeft" })
    expect(current()).toBe("2026-11-23")
    fireEvent.keyDown(dialog, { key: "ArrowLeft" })
    fireEvent.keyDown(dialog, { key: "ArrowRight" })
    expect(current()).toBe("2026-11-23")
    // The anchor day is the last slot: → stops there.
    fireEvent.keyDown(dialog, { key: "ArrowRight" })
    fireEvent.keyDown(dialog, { key: "ArrowRight" })
    expect(current()).toBe(date)
    // Days without a session stay in the strip as empty slots.
    expect(
      within(strip).getAllByRole("button", { name: /tidak ada sesi/ }).length
    ).toBeGreaterThan(0)
  })

  it("computes Jarak ke outlet from the event and outlet coordinates", () => {
    const outlet = OUTLETS[0]
    const evidence = {
      event_id: 1,
      type: "check_in" as const,
      available: true,
      expires_at: "2026-12-24T23:59:59+07:00",
      accuracy_meters: 8,
      // ~20 m north of the outlet point.
      location_latitude: outlet.latitude + 20 / 111_320,
      location_longitude: outlet.longitude,
    }
    expect(evidenceDistance(evidence, outlet)).toBe(20)
  })

  it("counts Tandai perlu dicek in the KPI and marks the day", () => {
    render(<Page />)
    const before = expectTotals("month")
    const { day, date } = openAdjust(false)
    const openPhoto = () =>
      fireEvent.click(
        within(day).getByRole("button", {
          name: `Foto keluar ${formatDay(date)}, lihat bukti`,
        })
      )
    const closeDialog = () =>
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
    openPhoto()
    fireEvent.click(screen.getByRole("button", { name: "Tandai perlu dicek" }))
    expect(
      within(screen.getByRole("dialog")).getByText("Ditandai perlu dicek")
    ).toBeTruthy()
    closeDialog()
    expect(kpiText()).toContain(`Perlu dicek${before.issues + 1}`)
    expect(kpiText()).toContain("1 ditandai")
    expect(within(day).getByText("Ditandai perlu dicek")).toBeTruthy()
    openPhoto()
    fireEvent.click(screen.getByRole("button", { name: "Hapus tanda" }))
    closeDialog()
    expect(kpiText()).toContain(`Perlu dicek${before.issues}`)
  })

  it("activates Ubah jam on the highlighted day and keyboard-focused rows", () => {
    window.history.replaceState(
      {},
      "",
      "/dev-backoffice-rekap?employee=e02&date=2026-11-24"
    )
    render(<Page />)
    const day = (date: string) =>
      detail().querySelector(`[data-date="${date}"]`) as HTMLElement
    const button = (date: string) =>
      within(day(date)).getByRole("button", {
        name: `Ubah jam, ${formatDay(date)}`,
      })
    const highlighted = button("2026-11-24")
    fireEvent.click(highlighted)
    expect(
      within(day("2026-11-24")).getByRole("form", { name: /Ubah jam/ })
    ).toBeTruthy()
    fireEvent.click(
      within(day("2026-11-24")).getByRole("button", { name: "Batal" })
    )

    const other = button("2026-11-22")
    other.focus()
    expect(document.activeElement).toBe(other)
    expect(other.getAttribute("tabindex")).not.toBe("-1")
    fireEvent.click(other)
    expect(
      within(day("2026-11-22")).getByRole("form", { name: /Ubah jam/ })
    ).toBeTruthy()
  })

  it("opens the employee and day from a deep link", () => {
    window.history.replaceState(
      {},
      "",
      "/dev-backoffice-rekap?employee=e01&date=2026-11-20"
    )
    render(<Page />)
    expect(
      within(detail()).getByRole("heading", { name: "Karyawan Contoh 01" })
    ).toBeTruthy()
    const target = scrollIntoView.mock.contexts.find(
      (item) => (item as HTMLElement).dataset?.date === "2026-11-20"
    ) as HTMLElement
    expect(target.getAttribute("data-highlighted")).toBe("true")
    // 20 Nov: the check-in photo never arrived.
    expect(within(target).getByText("Tanpa foto")).toBeTruthy()
    cleanup()
    window.history.replaceState(
      {},
      "",
      "/dev-backoffice-rekap?employee=e03&date=2026-10-14"
    )
    render(<Page />)
    expect(screen.getByText("1–31 Okt 2026")).toBeTruthy()
    expect(
      detail()
        .querySelector('[data-date="2026-10-14"]')
        ?.getAttribute("data-highlighted")
    ).toBe("true")
  })

  it("opens today's Hari ini deep link on the highlighted Rekap day", () => {
    window.history.replaceState(
      {},
      "",
      "/dev-backoffice-rekap?employee=e03&date=2026-11-26"
    )
    render(<Page />)

    expect(
      within(detail()).getByRole("heading", { name: "Karyawan Contoh 03" })
    ).toBeTruthy()
    expect(
      detail()
        .querySelector('[data-date="2026-11-26"]')
        ?.getAttribute("data-highlighted")
    ).toBe("true")
  })

  it("falls back to the current period for impossible or unsupported deep-link dates", () => {
    for (const date of ["2026-11-31", "2026-09-30"]) {
      cleanup()
      window.history.replaceState(
        {},
        "",
        `/dev-backoffice-rekap?employee=e01&date=${date}`
      )
      render(<Page />)
      expect(
        within(detail()).getByRole("heading", { name: "Karyawan Contoh 01" })
      ).toBeTruthy()
      expect(screen.getByText("1–30 Nov 2026")).toBeTruthy()
      expect(
        screen.getByText(
          "Tanggal tautan tidak valid atau di luar data pratinjau. Menampilkan bulan ini."
        )
      ).toBeTruthy()
      expect(detail().querySelector(`[data-date="${date}"]`)).toBeNull()
    }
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
