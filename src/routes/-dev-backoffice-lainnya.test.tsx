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
  type PreviewActivityEvent,
  removePreviewActivityEvent,
  upsertPreviewActivityEvent,
} from "@/components/backoffice/preview-store"
import { Route } from "./dev-backoffice-lainnya"
import { filterActivity } from "./dev-backoffice-lainnya/-activity"
import {
  ACTIVITY,
  KIOSKS,
  kioskStatus,
  remainingLabel,
} from "./dev-backoffice-lainnya/-fixture"
import { ISSUE_DELAY_MS } from "./dev-backoffice-lainnya/-kiosk"

const Page = Route.options.component as ComponentType
const TEST_EMAIL_ACTIVITY: PreviewActivityEvent[] = [
  {
    id: "email-link-created:test",
    type: "email-link-created",
    occurredAt: "2026-11-26T10:30:00.000Z",
    actorName: "Pemilik Contoh",
    employeeId: "emp-04",
    employeeName: "Karyawan Contoh 04",
    outletId: "utara",
    outletName: "Outlet Utara",
    changes: [
      { field: "Status tautan", before: "Belum dibuat", after: "Aktif" },
    ],
  },
  {
    id: "email-link-revoked:test",
    type: "email-link-revoked",
    occurredAt: "2026-11-26T10:31:00.000Z",
    actorName: "Supervisor Contoh",
    employeeId: "emp-04",
    employeeName: "Karyawan Contoh 04",
    outletId: "utara",
    outletName: "Outlet Utara",
    changes: [{ field: "Status tautan", before: "Aktif", after: "Dicabut" }],
  },
  {
    id: "employee-email-changed:test",
    type: "employee-email-changed",
    occurredAt: "2026-11-26T10:32:00.000Z",
    actorName: "Karyawan Contoh 04",
    employeeId: "emp-04",
    employeeName: "Karyawan Contoh 04",
    outletId: "utara",
    outletName: "Outlet Utara",
    changes: [
      {
        field: "Email masuk",
        before: "karyawan04@contoh.id",
        after: "baru04@contoh.id",
      },
    ],
  },
]

function open(search = "") {
  window.history.replaceState({}, "", `/dev-backoffice-lainnya${search}`)
  return render(<Page />)
}

function panel() {
  return document.getElementById("lainnya-panel") as HTMLElement
}

beforeEach(() => {
  window.history.replaceState({}, "", "/dev-backoffice-lainnya")
})

afterEach(() => {
  cleanup()
  for (const event of TEST_EMAIL_ACTIVITY) removePreviewActivityEvent(event.id)
  vi.useRealTimers()
})

describe("development Lainnya preview", () => {
  it("opens on Kiosk with the four entry cards and a single title", () => {
    open()
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Lainnya"
    )
    const cards = within(
      screen.getByRole("list", { name: "Fitur lainnya" })
    ).getAllByRole("listitem")
    expect(cards).toHaveLength(4)
    expect(
      document
        .getElementById("lainnya-entry-kiosk")
        ?.getAttribute("aria-pressed")
    ).toBe("true")
    expect(screen.getByRole("button", { name: /^Kiosk, 2 aktif/ })).toBeTruthy()
    expect(within(panel()).getByRole("heading", { name: "Kiosk" })).toBeTruthy()
  })

  it("switches panels through the entry cards and keeps ?tab in the URL", () => {
    open()
    fireEvent.click(screen.getByRole("button", { name: /^Riwayat aktivitas/ }))
    expect(window.location.search).toBe("?tab=riwayat")
    expect(
      within(panel()).getByRole("heading", { name: "Riwayat aktivitas" })
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /^Kiosk/ }))
    expect(window.location.search).toBe("")
  })

  it("explains the unused Jadwal card instead of being a dead click", () => {
    open()
    const card = screen.getByRole("button", {
      name: "Jadwal & shift, tidak dipakai. Lihat penjelasan",
    })
    expect(card.hasAttribute("disabled")).toBe(false)
    fireEvent.click(card)
    expect(
      screen.getByText(
        "Organisasi Contoh belum memakai jadwal di aplikasi. Absen tetap bisa dilakukan kapan saja."
      )
    ).toBeTruthy()
    expect(
      screen.getByRole("link", { name: /Lihat cara kerja Jadwal/ })
    ).toBeTruthy()
  })

  it("issues a pairing code with a live countdown and a copy button", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "Date"] })
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    open()
    fireEvent.click(screen.getByRole("button", { name: "Pasang kiosk" }))
    const dialog = screen.getByRole("dialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Buat kode" }))
    expect(within(dialog).getByText("Isi nama perangkat.")).toBeTruthy()
    expect(
      within(dialog).getByText("Pilih outlet tempat kiosk dipasang.")
    ).toBeTruthy()

    fireEvent.change(within(dialog).getByLabelText("Nama perangkat"), {
      target: { value: "Tablet baru" },
    })
    fireEvent.change(within(dialog).getByLabelText("Outlet"), {
      target: { value: "2" },
    })
    fireEvent.click(within(dialog).getByRole("button", { name: "Buat kode" }))
    act(() => {
      vi.advanceTimersByTime(ISSUE_DELAY_MS)
    })

    const code = dialog.querySelector("[data-pairing-code]")
    expect(code?.getAttribute("data-pairing-code")).toMatch(/^[A-Z2-9]{12}$/)
    expect(screen.getByTestId("countdown").textContent).toBe(
      "Berlaku 5 menit 0 detik lagi"
    )
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(screen.getByTestId("countdown").textContent).toBe(
      "Berlaku 4 menit 59 detik lagi"
    )

    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Salin kode" })
      )
    })
    expect(writeText).toHaveBeenCalledWith(
      code?.getAttribute("data-pairing-code")
    )
    expect(within(dialog).getByRole("button", { name: "Disalin" })).toBeTruthy()

    act(() => {
      vi.advanceTimersByTime(5 * 60 * 1000)
    })
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "Kode kedaluwarsa. Buat kode baru."
    )
    expect(
      within(dialog).getByRole("button", { name: "Buat kode baru" })
    ).toBeTruthy()
  })

  it("formats the remaining time in minutes and seconds", () => {
    expect(remainingLabel(300_000)).toBe("5 menit 0 detik")
    expect(remainingLabel(61_200)).toBe("1 menit 2 detik")
    expect(remainingLabel(9_000)).toBe("9 detik")
    expect(remainingLabel(-5)).toBe("0 detik")
  })

  it("requires a reason before revoking a kiosk", () => {
    open()
    fireEvent.click(
      screen.getByRole("button", { name: "Cabut Tablet kasir Utara" })
    )
    const dialog = screen.getByRole("alertdialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Cabut akses" }))
    expect(
      within(dialog).getByText("Tulis alasan pencabutan, minimal 3 karakter.")
    ).toBeTruthy()
    expect(screen.queryByRole("alertdialog")).toBeTruthy()

    fireEvent.change(within(dialog).getByLabelText("Alasan pencabutan"), {
      target: { value: "Perangkat hilang" },
    })
    fireEvent.click(within(dialog).getByRole("button", { name: "Cabut akses" }))
    const row = document.querySelector('[data-kiosk-row="11"]') as HTMLElement
    expect(within(row).getByText("Dicabut")).toBeTruthy()
    expect(screen.getByRole("status").textContent).toBe(
      "Akses Tablet kasir Utara dicabut"
    )
  })

  it("derives kiosk status like the production device list", () => {
    expect(KIOSKS.map((device) => kioskStatus(device))).toEqual([
      "active",
      "active",
      "expired",
      "revoked",
    ])
  })

  it("filters the activity history by kind and person", () => {
    expect(filterActivity(ACTIVITY, "koreksi", "")).toHaveLength(2)
    expect(filterActivity(ACTIVITY, "persetujuan", "")).toHaveLength(2)
    expect(filterActivity(ACTIVITY, "", "Supervisor Contoh")).toHaveLength(1)
    expect(
      filterActivity(ACTIVITY, "koreksi", "Supervisor Contoh")
    ).toHaveLength(0)

    open("?tab=riwayat")
    const rows = () => document.querySelectorAll("[data-activity-row]")
    expect(rows()).toHaveLength(ACTIVITY.length)
    expect(document.querySelectorAll("[data-activity-day]")).toHaveLength(3)
    expect(screen.getByText(/^Hari ini · /)).toBeTruthy()

    const kindOptions = [
      ...(screen.getByLabelText("Jenis aktivitas") as HTMLSelectElement)
        .options,
    ].map((option) => option.text)
    expect(kindOptions).toEqual([
      "Semua jenis",
      "Persetujuan permintaan",
      "Koreksi oleh Owner",
      "Kiosk",
      "Outlet & aturan",
      "Karyawan & akses",
    ])
    fireEvent.change(screen.getByLabelText("Jenis aktivitas"), {
      target: { value: "koreksi" },
    })
    expect(rows()).toHaveLength(2)
    fireEvent.change(screen.getByLabelText("Orang yang melakukan"), {
      target: { value: "Supervisor Contoh" },
    })
    expect(rows()).toHaveLength(0)
    fireEvent.click(screen.getByRole("button", { name: "Hapus filter" }))
    expect(rows()).toHaveLength(ACTIVITY.length)
  })

  it("opens a read-only side detail with before and after values", () => {
    open("?tab=riwayat")
    fireEvent.click(
      document.querySelector(
        '[data-activity-row="management_change-901"]'
      ) as HTMLElement
    )
    const sheet = screen.getByRole("dialog")
    expect(
      within(sheet).getByRole("heading", {
        name: "Pemilik Contoh menutup absen keluar Karyawan Contoh 03",
      })
    ).toBeTruthy()
    const change = within(sheet).getByRole("row", { name: /Absen keluar/ })
    expect(within(change).getByText("Belum ada")).toBeTruthy()
    expect(within(change).getByText("17.00")).toBeTruthy()
    expect(within(sheet).getByText("Koreksi oleh Owner")).toBeTruthy()
    expect(within(sheet).queryByText(/Persetujuan/)).toBeNull()
    expect(within(sheet).queryByRole("textbox")).toBeNull()
  })

  it("shows email-link creation, revocation, and employee email changes", () => {
    for (const event of TEST_EMAIL_ACTIVITY) upsertPreviewActivityEvent(event)
    open("?tab=riwayat")
    const rows = [
      ...document.querySelectorAll<HTMLElement>("[data-activity-row]"),
    ]
    expect(
      rows.some((row) =>
        row.textContent?.includes(
          "Pemilik Contoh membuat tautan ubah email untuk Karyawan Contoh 04"
        )
      )
    ).toBe(true)
    expect(
      rows.some((row) =>
        row.textContent?.includes(
          "Supervisor Contoh mencabut tautan ubah email untuk Karyawan Contoh 04"
        )
      )
    ).toBe(true)
    const changedEmail = rows.find((row) =>
      row.textContent?.includes("Karyawan Contoh 04 mengubah email masuk")
    )
    expect(changedEmail).toBeTruthy()
    fireEvent.click(changedEmail as HTMLElement)
    const detail = screen.getByRole("dialog")
    expect(
      within(detail).getByRole("row", { name: /Email masuk/ }).textContent
    ).toContain("baru04@contoh.id")
  })

  it("labels every fixture entry with a kind that matches its sentence", () => {
    for (const entry of ACTIVITY) {
      if (entry.kind === "koreksi") {
        expect(entry.actor_name).toBe("Pemilik Contoh")
        expect(entry.summary).toMatch(/menutup|mengoreksi/)
      }
      if (entry.kind === "persetujuan")
        expect(entry.summary).toMatch(/menyetujui|menolak|mengajukan/)
      if (entry.kind === "kiosk") expect(entry.summary).toMatch(/kiosk/)
      if (entry.kind === "outlet")
        expect(entry.summary).toMatch(/Outlet|radius/)
      if (entry.kind === "karyawan")
        expect(entry.summary).toMatch(/Karyawan Contoh/)
    }
  })

  it("keeps the Supervisor read-only: no kiosk actions, scoped history", () => {
    open("?state=tidak-berwenang")
    expect(screen.getByText("Perangkat kiosk dikelola Owner")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Pasang kiosk" })).toBeNull()
    expect(screen.queryByRole("button", { name: /^Cabut/ })).toBeNull()
    expect(screen.queryByRole("link", { name: /Akses & peran/ })).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: /^Riwayat aktivitas/ }))
    expect(
      screen.getByText(
        "Outlet yang dapat Anda akses: Outlet Utara, Outlet Selatan · hanya baca"
      )
    ).toBeTruthy()
    const rows = document.querySelectorAll("[data-activity-row]")
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows)
      expect(row.textContent).not.toMatch(/Outlet Timur|Semua outlet/)
  })

  it.each([
    ["memuat", "Memuat perangkat…"],
    ["kosong", "Belum ada kiosk"],
    ["gagal", "Daftar kiosk belum dapat dimuat. Coba lagi."],
  ])("renders the %s state of the Kiosk panel", (state, text) => {
    open(`?state=${state}`)
    expect(
      screen.queryAllByLabelText(text).length +
        within(panel()).queryAllByText(text).length
    ).toBeGreaterThan(0)
  })

  it.each([
    ["memuat", "Memuat riwayat…"],
    ["kosong", "Belum ada aktivitas dalam 7 hari terakhir"],
    ["gagal", "Riwayat aktivitas belum dapat dimuat. Coba lagi."],
  ])("renders the %s state of the Riwayat panel", (state, text) => {
    open(`?state=${state}&tab=riwayat`)
    expect(
      screen.queryAllByLabelText(text).length +
        within(panel()).queryAllByText(text).length
    ).toBeGreaterThan(0)
  })

  it("retries from the failed state back to filled data", () => {
    open("?state=gagal")
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }))
    expect(window.location.search).toBe("")
    expect(document.querySelectorAll("[data-kiosk-row]")).toHaveLength(4)
  })
})
