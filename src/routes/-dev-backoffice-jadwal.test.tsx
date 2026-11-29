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

function shiftOptions() {
  const select = screen.getByRole("combobox", { name: "Shift" })
  return [...(select as HTMLSelectElement).options].map((option) => option.text)
}

function clickCheckbox(container: HTMLElement, label: string) {
  fireEvent.click(within(container).getByLabelText(label))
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
  it("lets Owner edit definitions and both recurring groups without date fields", async () => {
    render(<BackofficeJadwal />)
    expect(screen.queryByLabelText("Tanggal kerja")).toBeNull()
    expect(screen.queryByText(/Atur nama dan jam shift sekali/)).toBeNull()
    expect(
      screen.queryByLabelText(/tanggal efektif|mulai berlaku|sampai/i)
    ).toBeNull()
    expect(screen.getByText("Senin–Kamis")).toBeTruthy()
    expect(screen.getByText("Jumat–Minggu")).toBeTruthy()
    expect(
      screen.getByText("Pagi, Tengah, Sore", { selector: "p" })
    ).toBeTruthy()
    expect(screen.getByText("Pagi, Sore", { selector: "p" })).toBeTruthy()

    const editButton = screen.getByRole("button", {
      name: "Ubah shift Tengah",
    })
    expect(editButton.getAttribute("title")).toBe("Ubah shift Tengah")
    expect(
      screen.queryByRole("button", { name: "Hapus shift Tengah" })
    ).toBeNull()
    editButton.focus()
    fireEvent.click(editButton)
    const shiftDialog = await screen.findByRole("dialog")
    expect(within(shiftDialog).queryByText(/Nama dan jam disimpan/)).toBeNull()
    expect(
      within(shiftDialog).queryByRole("button", { name: "Batal" })
    ).toBeNull()
    expect(
      within(shiftDialog).getByRole("heading", { name: "Ubah shift Tengah" })
    ).toBeTruthy()
    expect(within(shiftDialog).queryByLabelText("Tanggal efektif")).toBeNull()
    fireEvent.change(within(shiftDialog).getByLabelText("Mulai"), {
      target: { value: "10:00" },
    })
    fireEvent.keyDown(shiftDialog, { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(editButton))
    expect(screen.getByText("11:00–18:00")).toBeTruthy()
    expect(
      JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}").patterns[
        "Kaliceret Tengah"
      ].shifts.find((shift: { id: string }) => shift.id === "tengah").start
    ).toBe("11:00")

    const weeklyEdit = screen.getByRole("button", {
      name: "Ubah pola shift Senin–Kamis",
    })
    expect(weeklyEdit.getAttribute("title")).toBe("Ubah pola shift Senin–Kamis")
    expect(weeklyEdit.className).toContain("min-w-11")
    weeklyEdit.focus()
    expect(document.activeElement).toBe(weeklyEdit)
    fireEvent.click(weeklyEdit)
    let dialog = await screen.findByRole("dialog")
    fireEvent.keyDown(dialog, { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(weeklyEdit))
    fireEvent.click(weeklyEdit)
    dialog = await screen.findByRole("dialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Tutup" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(weeklyEdit))
    fireEvent.click(weeklyEdit)
    dialog = await screen.findByRole("dialog")
    clickCheckbox(dialog, "Sore · 14:00–22:00")
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Simpan pola mingguan" })
    )
    await screen.findByText("Pagi, Tengah")

    fireEvent.click(
      screen.getByRole("button", {
        name: "Ubah pola shift Jumat–Minggu",
      })
    )
    dialog = await screen.findByRole("dialog")
    clickCheckbox(dialog, "Tengah · 11:00–18:00")
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Simpan pola mingguan" })
    )
    await screen.findByText("Pagi, Tengah, Sore")

    fireEvent.change(screen.getByLabelText("Outlet"), {
      target: { value: "Kaliceret Utara" },
    })
    expect(screen.getByText("Senin–Minggu")).toBeTruthy()
    expect(screen.getByText("Pagi, Sore", { selector: "p" })).toBeTruthy()
  })

  it("derives Supervisor shifts across Thursday, Friday, Sunday and Monday", async () => {
    render(<BackofficeJadwal />)
    fireEvent.click(screen.getByRole("button", { name: "Supervisor" }))
    changeDate("2026-11-26")
    expect(shiftOptions()).toEqual(["Pagi", "Tengah", "Sore"])

    changeDate("2026-11-27")
    expect(shiftOptions()).toEqual(["Pagi", "Sore"])
    expect(screen.queryByText("Tengah · 11:00–18:00")).toBeNull()

    changeDate("2026-11-29")
    expect(shiftOptions()).toEqual(["Pagi", "Sore"])
    changeDate("2026-11-30")
    expect(shiftOptions()).toEqual(["Pagi", "Tengah", "Sore"])
  })

  it("keeps a saved Friday Tengah snapshot visible after Owner excludes it", async () => {
    render(<BackofficeJadwal />)
    fireEvent.click(
      screen.getByRole("button", {
        name: "Ubah pola shift Senin–Kamis",
      })
    )
    let dialog = await screen.findByRole("dialog")
    clickCheckbox(dialog, "Sore · 14:00–22:00")
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Simpan pola mingguan" })
    )
    await screen.findByText("Pagi, Tengah")

    fireEvent.click(
      screen.getByRole("button", {
        name: "Ubah pola shift Jumat–Minggu",
      })
    )
    dialog = await screen.findByRole("dialog")
    clickCheckbox(dialog, "Tengah · 11:00–18:00")
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Simpan pola mingguan" })
    )
    await screen.findByText("Pagi, Tengah, Sore")

    fireEvent.click(screen.getByRole("button", { name: "Supervisor" }))
    changeDate("2026-11-27")
    fireEvent.change(screen.getByLabelText("Shift"), {
      target: { value: "tengah" },
    })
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
    fireEvent.click(screen.getByRole("button", { name: "Simpan jadwal" }))
    await screen.findByText("1 karyawan dijadwalkan")

    fireEvent.click(screen.getByRole("button", { name: "Owner" }))
    fireEvent.click(
      screen.getByRole("button", {
        name: "Ubah pola shift Jumat–Minggu",
      })
    )
    dialog = await screen.findByRole("dialog")
    clickCheckbox(dialog, "Sabtu")
    clickCheckbox(dialog, "Minggu")
    clickCheckbox(dialog, "Tengah · 11:00–18:00")
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Simpan pola mingguan" })
    )
    await screen.findByText("Jumat")

    fireEvent.click(screen.getByRole("button", { name: "Supervisor" }))
    expect(shiftOptions()).toContain("Tengah")
    fireEvent.change(screen.getByLabelText("Shift"), {
      target: { value: "tengah" },
    })
    expect(screen.getByText("Tengah · 12:00–19:00")).toBeTruthy()
    expect((screen.getByLabelText("Rina") as HTMLInputElement).checked).toBe(
      true
    )
  })

  it("confirms shift deletion inside the editor, supports cancel, and preserves saved schedules", async () => {
    render(<BackofficeJadwal />)
    fireEvent.click(screen.getByRole("button", { name: "Supervisor" }))
    fireEvent.change(screen.getByLabelText("Shift"), {
      target: { value: "tengah" },
    })
    fireEvent.click(screen.getByLabelText("Rina"))
    fireEvent.click(screen.getByRole("button", { name: "Simpan jadwal" }))
    await screen.findByText("1 karyawan dijadwalkan")

    fireEvent.click(screen.getByRole("button", { name: "Owner" }))
    const editButton = screen.getByRole("button", {
      name: "Ubah shift Tengah",
    })
    editButton.focus()
    fireEvent.click(editButton)
    let dialog = await screen.findByRole("dialog")
    expect(
      within(dialog).getByRole("button", { name: "Hapus shift" })
    ).toBeTruthy()

    fireEvent.click(within(dialog).getByRole("button", { name: "Hapus shift" }))
    dialog = await screen.findByRole("dialog")
    expect(
      within(dialog).getByRole("heading", { name: "Hapus shift Tengah?" })
    ).toBeTruthy()
    expect(
      within(dialog).getByText(
        /Jadwal yang sudah disimpan tetap memakai snapshot/
      )
    ).toBeTruthy()
    fireEvent.click(within(dialog).getByRole("button", { name: "Batal hapus" }))
    dialog = await screen.findByRole("dialog")
    expect(
      within(dialog).getByRole("heading", { name: "Ubah shift Tengah" })
    ).toBeTruthy()
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(dialog).getByLabelText("Nama shift")
      )
    )
    fireEvent.click(within(dialog).getByRole("button", { name: "Tutup" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(editButton))
    expect(
      screen.getByRole("button", { name: "Ubah shift Tengah" })
    ).toBeTruthy()

    fireEvent.click(editButton)
    dialog = await screen.findByRole("dialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Hapus shift" }))
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Konfirmasi hapus shift" })
    )
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Ubah shift Tengah" })
      ).toBeNull()
    )

    fireEvent.click(screen.getByRole("button", { name: "Supervisor" }))
    fireEvent.change(screen.getByLabelText("Shift"), {
      target: { value: "tengah" },
    })
    expect(screen.getByText("Tengah · 11:00–18:00")).toBeTruthy()
    expect((screen.getByLabelText("Rina") as HTMLInputElement).checked).toBe(
      true
    )
  })

  it("migrates recent dated storage and leaves saved people and hours intact", async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        patterns: {
          "Kaliceret Tengah": {
            effectiveDate: "2026-11-01",
            shifts: [
              {
                id: "tengah",
                name: "Tengah",
                start: "11:00",
                end: "18:00",
                effectiveDate: "2026-11-01",
                weekdays: [1, 2, 3, 4, 5, 6, 0],
              },
              {
                id: "tengah",
                name: "Tengah",
                start: "12:00",
                end: "19:00",
                effectiveDate: "2026-11-30",
                weekdays: [1, 2, 3, 4],
              },
            ],
          },
        },
        schedules: {
          "Kaliceret Tengah::2026-11-27::tengah": {
            shiftId: "tengah",
            shiftName: "Tengah",
            start: "13:00",
            end: "20:00",
            employees: ["Dimas"],
          },
        },
      })
    )
    render(<BackofficeJadwal />)
    fireEvent.click(screen.getByRole("button", { name: "Supervisor" }))
    changeDate("2026-11-27")
    expect(shiftOptions()).toEqual(["Tengah"])
    expect(screen.getByText("Tengah · 13:00–20:00")).toBeTruthy()
    expect((screen.getByLabelText("Dimas") as HTMLInputElement).checked).toBe(
      true
    )
  })

  it("saves a date-only exception, preserves it across contexts, and allows clearing", async () => {
    const { unmount } = render(<BackofficeJadwal />)
    fireEvent.click(screen.getByRole("button", { name: "Supervisor" }))
    fireEvent.change(screen.getByLabelText("Shift"), {
      target: { value: "tengah" },
    })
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
    fireEvent.click(screen.getByRole("button", { name: "Simpan jadwal" }))
    await screen.findByText("1 karyawan dijadwalkan")

    fireEvent.click(screen.getByRole("button", { name: "Owner" }))
    fireEvent.change(screen.getByLabelText("Outlet"), {
      target: { value: "Kaliceret Utara" },
    })
    fireEvent.change(screen.getByLabelText("Outlet"), {
      target: { value: "Kaliceret Tengah" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Supervisor" }))
    fireEvent.change(screen.getByLabelText("Shift"), {
      target: { value: "tengah" },
    })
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
    fireEvent.change(screen.getByLabelText("Shift"), {
      target: { value: "tengah" },
    })
    expect(screen.getByText("Tengah · 12:00–19:00")).toBeTruthy()
    expect(screen.getByText("Belum ada karyawan dijadwalkan")).toBeTruthy()
  })
})
