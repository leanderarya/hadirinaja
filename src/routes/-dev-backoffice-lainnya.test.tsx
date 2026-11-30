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
import {
  type PreviewActivityEvent,
  removePreviewActivityEvent,
  upsertPreviewActivityEvent,
} from "@/components/backoffice/preview-store"
import { Route } from "./dev-backoffice-lainnya"
import { filterActivity } from "./dev-backoffice-lainnya/-activity"
import { ACTIVITY } from "./dev-backoffice-lainnya/-fixture"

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
})

describe("development Lainnya preview", () => {
  it("shows Organisasi, Riwayat, Jadwal, and Akses cards with activity history", () => {
    open()
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Lainnya"
    )
    const cards = within(
      screen.getByRole("list", { name: "Fitur lainnya" })
    ).getAllByRole("listitem")
    expect(cards).toHaveLength(4)
    expect(
      within(panel()).getByRole("heading", { name: "Riwayat aktivitas" })
    ).toBeTruthy()
    expect(screen.queryByText("Kiosk")).toBeNull()
    expect(
      screen.queryByRole("button", { name: /Buat kode PIN kiosk/ })
    ).toBeNull()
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

  it("filters the activity history by kind and person", () => {
    expect(filterActivity(ACTIVITY, "koreksi", "")).toHaveLength(2)
    expect(filterActivity(ACTIVITY, "persetujuan", "")).toHaveLength(2)
    expect(filterActivity(ACTIVITY, "", "Supervisor Contoh")).toHaveLength(1)
    expect(
      filterActivity(ACTIVITY, "koreksi", "Supervisor Contoh")
    ).toHaveLength(0)

    open()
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
    open()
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
    open()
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
      if (entry.kind === "outlet")
        expect(entry.summary).toMatch(/Outlet|radius/)
      if (entry.kind === "karyawan")
        expect(entry.summary).toMatch(/Karyawan Contoh/)
    }
  })

  it("keeps the Supervisor read-only: no kiosk actions, scoped history", () => {
    open("?state=tidak-berwenang")
    expect(screen.queryByRole("link", { name: /Akses & peran/ })).toBeNull()
    expect(
      within(panel()).getByRole("heading", { name: "Riwayat aktivitas" })
    ).toBeTruthy()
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
    ["memuat", "Memuat riwayat…"],
    ["kosong", "Belum ada aktivitas dalam 7 hari terakhir"],
    ["gagal", "Riwayat aktivitas belum dapat dimuat. Coba lagi."],
  ])("renders the %s state of the Riwayat panel", (state, text) => {
    open(`?state=${state}`)
    expect(
      screen.queryAllByLabelText(text).length +
        within(panel()).queryAllByText(text).length
    ).toBeGreaterThan(0)
  })

  it("retries from the failed activity state back to filled data", () => {
    open("?state=gagal")
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }))
    expect(window.location.search).toBe("")
    expect(
      within(panel()).getByRole("heading", { name: "Riwayat aktivitas" })
    ).toBeTruthy()
    expect(document.querySelectorAll("[data-activity-row]")).toHaveLength(
      ACTIVITY.length
    )
  })
})
