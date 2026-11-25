// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import type { ComponentType } from "react"
import { afterEach, describe, expect, it } from "vitest"
import { Route } from "./dev-backoffice-perlu-ditindak"

const Page = Route.options.component as ComponentType

afterEach(cleanup)

describe("development Perlu ditindak preview", () => {
  it("omits only unscheduled_work alone and preserves it when mixed", () => {
    render(<Page />)
    expect(screen.getByText("6 item pada filter ini")).toBeTruthy()
    expect(screen.queryByText("Kerja di luar jadwal")).toBeNull()

    fireEvent.click(
      screen.getByRole("button", {
        name: /Presensi keluar dan kerja tanpa jadwal/,
      })
    )
    expect(
      screen.getAllByText("Presensi keluar belum tercatat", {
        selector: "span",
      }).length
    ).toBeGreaterThan(0)
    expect(screen.getAllByText("Kerja di luar jadwal").length).toBeGreaterThan(
      0
    )

    const groups = screen
      .getAllByRole("region")
      .filter((region) =>
        [
          "Permintaan karyawan",
          "Presensi keluar dan konflik izin",
          "Indikator lain",
        ].includes(region.getAttribute("aria-label") ?? "")
      )
    expect(groups.map((group) => group.getAttribute("aria-label"))).toEqual([
      "Permintaan karyawan",
      "Presensi keluar dan konflik izin",
      "Indikator lain",
    ])
  })

  it("keeps refresh read-only, adds discoveries only on explicit action, and deduplicates", () => {
    render(<Page />)
    fireEvent.click(screen.getByRole("button", { name: "Perbarui daftar" }))
    expect(screen.getByText("6 item pada filter ini")).toBeTruthy()
    expect(screen.getByText(/Tidak ada tinjauan baru yang dicari/)).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "Cari tinjauan baru" }))
    expect(screen.getByText("7 item pada filter ini")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Cari tinjauan baru" }))
    expect(screen.getByText("7 item pada filter ini")).toBeTruthy()
    expect(
      screen.getByText("Tidak ada tinjauan baru pada simulasi ini.")
    ).toBeTruthy()
  })

  it("counts only items remaining in the active search and status filter", () => {
    render(<Page />)
    fireEvent.change(screen.getByLabelText("Cari karyawan atau kasus"), {
      target: { value: "Karyawan Contoh 03" },
    })
    expect(screen.getByText("1 item pada filter ini")).toBeTruthy()
    fireEvent.change(screen.getByLabelText("Status antrean"), {
      target: { value: "approved" },
    })
    expect(screen.getByText("0 item pada filter ini")).toBeTruthy()
    expect(screen.getByText("Tidak ada item pada filter ini.")).toBeTruthy()
  })

  it("preserves the queue on refresh and discovery failure", () => {
    render(<Page />)
    fireEvent.click(screen.getByLabelText("Simulasikan refresh gagal"))
    fireEvent.click(screen.getByRole("button", { name: "Perbarui daftar" }))
    expect(screen.getByText("6 item pada filter ini")).toBeTruthy()
    expect(
      screen.getByText(/Antrean yang sudah tampil tetap dipertahankan/)
    ).toBeTruthy()

    fireEvent.click(screen.getByLabelText("Simulasikan pencarian gagal"))
    fireEvent.click(screen.getByRole("button", { name: "Cari tinjauan baru" }))
    expect(screen.getByText("6 item pada filter ini")).toBeTruthy()
    expect(
      screen.getByText(/Antrean yang sudah ada tetap tersedia/)
    ).toBeTruthy()
  })

  it("keeps decision status separate from finalization and enforces per-case permission", () => {
    render(<Page />)
    fireEvent.change(screen.getByLabelText("Alasan keputusan"), {
      target: { value: "Waktu sesuai keterangan karyawan." },
    })
    fireEvent.click(screen.getByRole("button", { name: "Setujui permintaan" }))
    expect(screen.getByText(/Keputusan disetujui tersimpan/)).toBeTruthy()
    expect(
      screen.getByText("Keputusan tersimpan, hasil masih menunggu penetapan.")
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Tetapkan hasil" }))
    expect(screen.getByText("Hasil ditetapkan dalam simulasi.")).toBeTruthy()
    expect(screen.getByText("Hasil ditetapkan dalam simulasi.")).toBeTruthy()

    fireEvent.click(
      screen.getByRole("button", {
        name: /Izin berbenturan dengan presensi/,
      })
    )
    expect(screen.getByText("Perlu pengelola lain")).toBeTruthy()
    expect(
      within(screen.getByRole("region", { name: "Rincian kasus" }))
        .getByRole("button", { name: "Terima tinjauan" })
        .hasAttribute("disabled")
    ).toBe(true)
  })
})
