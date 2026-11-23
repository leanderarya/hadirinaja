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
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { Route } from "./dev-backoffice-jadwal"

const BackofficeJadwal = Route.options.component as ComponentType

const STORAGE_KEY = "hadirinaja:dev-backoffice-jadwal:synthetic-v1"

function changeDate(value: string) {
  fireEvent.change(screen.getByLabelText("Tanggal kerja"), {
    target: { value },
  })
}

beforeEach(() => {
  window.localStorage.clear()
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  })
})

afterEach(() => cleanup())

describe("development backoffice jadwal route", () => {
  it("keeps the selected date when the Owner closes an unfinished pattern dialog", async () => {
    render(<BackofficeJadwal />)
    const date = screen.getByLabelText("Tanggal kerja") as HTMLInputElement
    const trigger = screen.getByRole("button", { name: "Ubah Tengah" })
    trigger.focus()
    fireEvent.click(trigger)
    const dialog = await screen.findByRole("dialog")
    fireEvent.change(within(dialog).getByLabelText("Tanggal efektif"), {
      target: { value: "2026-12-03" },
    })
    fireEvent.keyDown(dialog, { key: "Escape" })

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(date.value).toBe("2026-11-23")
    expect(window.localStorage.getItem(STORAGE_KEY)).not.toContain("2026-12-03")
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it("saves Rina with a date-only time exception, preserves it across contexts, and allows clearing", async () => {
    const { unmount } = render(<BackofficeJadwal />)
    fireEvent.click(screen.getByRole("button", { name: "Ubah Tengah" }))
    const dialog = await screen.findByRole("dialog")
    fireEvent.change(
      within(dialog).getByLabelText("Target karyawan, opsional"),
      {
        target: { value: "2" },
      }
    )
    fireEvent.click(within(dialog).getByRole("button", { name: "Simpan pola" }))

    fireEvent.click(screen.getByRole("button", { name: "Supervisor" }))
    fireEvent.click(
      await screen.findByRole("button", { name: "Ubah untuk tanggal ini" })
    )
    fireEvent.change(screen.getByLabelText("Mulai"), {
      target: { value: "12:00" },
    })
    fireEvent.change(screen.getByLabelText("Selesai"), {
      target: { value: "19:00" },
    })
    fireEvent.click(screen.getByLabelText("Rina"))
    expect(screen.getByText("Belum ada karyawan dijadwalkan")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Simpan jadwal" }))
    await screen.findByText("1 dari 2 orang dijadwalkan · kurang 1 orang")

    fireEvent.click(screen.getByRole("button", { name: "Owner" }))
    fireEvent.change(screen.getByLabelText("Outlet"), {
      target: { value: "Kaliceret Utara" },
    })
    fireEvent.change(screen.getByLabelText("Outlet"), {
      target: { value: "Kaliceret Tengah" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Supervisor" }))
    expect(screen.getByText("Tengah · 12:00–19:00")).toBeTruthy()
    expect((screen.getByLabelText("Rina") as HTMLInputElement).checked).toBe(
      true
    )

    changeDate("2026-11-24")
    expect(screen.getByText("Tengah · 11:00–18:00")).toBeTruthy()
    expect((screen.getByLabelText("Rina") as HTMLInputElement).checked).toBe(
      false
    )
    changeDate("2026-11-23")
    expect((screen.getByLabelText("Rina") as HTMLInputElement).checked).toBe(
      true
    )
    fireEvent.click(screen.getByLabelText("Rina"))
    fireEvent.click(screen.getByRole("button", { name: "Simpan jadwal" }))
    await screen.findByText("Belum ada karyawan dijadwalkan")

    unmount()
    render(<BackofficeJadwal />)
    fireEvent.click(screen.getByRole("button", { name: "Supervisor" }))
    expect(screen.getByText("Tengah · 12:00–19:00")).toBeTruthy()
    expect(screen.getByText("Belum ada karyawan dijadwalkan")).toBeTruthy()
    expect(window.localStorage.getItem(STORAGE_KEY)).toContain("2026-11-23")
  })

  it("blocks a future weekday mismatch and offers its next applicable date", async () => {
    render(<BackofficeJadwal />)
    fireEvent.click(screen.getByRole("button", { name: "Tambah shift" }))
    const dialog = await screen.findByRole("dialog")
    fireEvent.change(within(dialog).getByLabelText("Nama shift"), {
      target: { value: "Akhir pekan" },
    })
    fireEvent.change(within(dialog).getByLabelText("Mulai"), {
      target: { value: "09:00" },
    })
    fireEvent.change(within(dialog).getByLabelText("Selesai"), {
      target: { value: "15:00" },
    })
    fireEvent.change(within(dialog).getByLabelText("Tanggal efektif"), {
      target: { value: "2026-11-30" },
    })
    for (const day of ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Minggu"]) {
      fireEvent.click(within(dialog).getByLabelText(day, { exact: true }))
    }
    fireEvent.click(within(dialog).getByRole("button", { name: "Simpan pola" }))
    fireEvent.click(screen.getByRole("button", { name: "Supervisor" }))

    expect(
      await screen.findByText(
        "Akhir pekan tidak berlaku pada 2026-11-23 karena belum efektif atau bukan hari kerjanya."
      )
    ).toBeTruthy()
    expect(
      screen.getByText("Tanggal berikutnya yang sesuai: 2026-12-05.")
    ).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Simpan jadwal" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Pilih 2026-12-05" }))
    expect(
      (screen.getByLabelText("Tanggal kerja") as HTMLInputElement).value
    ).toBe("2026-12-05")
  })

  it("removes a shift prospectively without deleting its saved schedule", async () => {
    render(<BackofficeJadwal />)
    fireEvent.click(screen.getByRole("button", { name: "Supervisor" }))
    fireEvent.click(
      await screen.findByRole("button", { name: "Ubah untuk tanggal ini" })
    )
    fireEvent.click(screen.getByLabelText("Rina"))
    fireEvent.click(screen.getByRole("button", { name: "Simpan jadwal" }))
    await screen.findByText("1 karyawan dijadwalkan")

    fireEvent.click(screen.getByRole("button", { name: "Owner" }))
    fireEvent.click(screen.getByRole("button", { name: "Hapus Tengah" }))
    const dialog = await screen.findByRole("dialog")
    fireEvent.change(within(dialog).getByLabelText("Tanggal efektif"), {
      target: { value: "2026-12-01" },
    })
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Hapus mulai tanggal ini" })
    )

    fireEvent.click(screen.getByRole("button", { name: "Supervisor" }))
    expect(screen.getByText("Tengah · 11:00–18:00")).toBeTruthy()
    expect((screen.getByLabelText("Rina") as HTMLInputElement).checked).toBe(
      true
    )
    changeDate("2026-12-02")
    expect(
      screen.getByText("Tengah sudah tidak berlaku pada tanggal ini.")
    ).toBeTruthy()
  })
})
