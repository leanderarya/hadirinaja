// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import type { ComponentType } from "react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { Route } from "./dev-backoffice-rekap"
import {
  correctionPayload,
  reconstructionPayload,
} from "./dev-backoffice-rekap/-data"

const Page = Route.options.component as ComponentType

beforeEach(() => window.history.replaceState({}, "", "/dev-backoffice-rekap"))
afterEach(cleanup)

describe("offline Rekap preview", () => {
  it("matches management correction and reconstruction validation field names", () => {
    expect(
      correctionPayload(
        { id: "s1", date: "2026-11-24", checkIn: "08:00", checkOut: "" },
        "17:00",
        " Ditutup "
      )
    ).toEqual({
      effective_check_out_at: "2026-11-24T17:00:00",
      reason: "Ditutup",
    })
    expect(
      reconstructionPayload(7, 2, "2026-11-24", "08:00", "17:00", "Dicatat")
    ).toEqual({
      employee_id: 7,
      work_date: "2026-11-24",
      effective_check_in_at: "2026-11-24T08:00:00",
      effective_check_out_at: "2026-11-24T17:00:00",
      effective_outlet_id: 2,
      reason: "Dicatat",
    })
  })

  it("switches periods, sorts employees, and filters issues with auto-selection", () => {
    render(<Page />)
    fireEvent.click(screen.getByRole("button", { name: "Bulan lalu" }))
    expect(screen.getByText("Belum ada presensi di periode ini")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Bulan ini" }))
    const daysHeader = screen.getByRole("button", { name: /Hari masuk/ })
    fireEvent.click(daysHeader)
    expect(daysHeader.closest("th")?.getAttribute("aria-sort")).toBe(
      "ascending"
    )
    fireEvent.click(screen.getByRole("button", { name: /Perlu dicek/ }))
    expect(
      within(screen.getByRole("region", { name: "Rincian harian" })).getByText(
        "Vita"
      )
    ).toBeTruthy()
    expect(screen.queryByRole("row", { name: /Adam/ })).toBeNull()
  })

  it("requires a reason, saves an Owner checkout correction, recomputes and undoes it", () => {
    render(<Page />)
    fireEvent.click(screen.getByRole("button", { name: /Perlu dicek/ }))
    fireEvent.click(screen.getByRole("button", { name: "Tutup absen keluar" }))
    const form = screen
      .getByRole("button", { name: "Simpan koreksi" })
      .closest("form")
    expect(form).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Simpan koreksi" }))
    expect(screen.getByRole("alert").textContent).toContain("wajib")
    fireEvent.change(screen.getByLabelText("Alasan koreksi"), {
      target: { value: "Terverifikasi Owner" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Simpan koreksi" }))
    expect(
      screen.getByText("Catatan presensi diperbarui oleh Owner")
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Batalkan" }))
    expect(
      screen.queryByText("Catatan presensi diperbarui oleh Owner")
    ).toBeNull()
  })

  it("supports recording attendance and supervisor read-only state", () => {
    render(<Page />)
    const detail = screen.getByRole("region", { name: "Rincian harian" })
    fireEvent.click(
      within(detail).getAllByRole("button", { name: "Catat presensi" })[0]
    )
    fireEvent.change(screen.getByLabelText("Alasan koreksi"), {
      target: { value: "Catatan manual" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Simpan koreksi" }))
    expect(
      screen.getByText("Catatan presensi diperbarui oleh Owner")
    ).toBeTruthy()
    fireEvent.click(screen.getByText("Pratinjau DEV"))
    fireEvent.change(screen.getByLabelText("Peran pratinjau"), {
      target: { value: "supervisor" },
    })
    expect(
      screen.queryByRole("button", { name: "Tutup absen keluar" })
    ).toBeNull()
    expect(screen.queryByRole("button", { name: "Catat presensi" })).toBeNull()
  })

  it("renders all preview states and avoids schedule-absence language", () => {
    render(<Page />)
    expect(screen.queryByText(/mangkir|tidak hadir/i)).toBeNull()
    fireEvent.click(screen.getByText("Pratinjau DEV"))
    const state = screen.getByLabelText("Keadaan rekap")
    fireEvent.change(state, { target: { value: "memuat" } })
    expect(screen.getByText("Memuat rekap…")).toBeTruthy()
    fireEvent.change(state, { target: { value: "kosong" } })
    expect(screen.getByText("Belum ada presensi di periode ini")).toBeTruthy()
    fireEvent.change(state, { target: { value: "gagal" } })
    expect(screen.getByText(/gagal dimuat/)).toBeTruthy()
    fireEvent.change(state, { target: { value: "tidak-berwenang" } })
    expect(screen.getByText(/Supervisor dapat melihat/)).toBeTruthy()
  })
})
