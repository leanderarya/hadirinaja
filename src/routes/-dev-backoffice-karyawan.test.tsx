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
import { Route } from "./dev-backoffice-karyawan"
import { INITIAL_EMPLOYEES } from "./dev-backoffice-karyawan/-fixture"

const Page = Route.options.component as ComponentType

function open(search = "") {
  window.history.replaceState({}, "", `/dev-backoffice-karyawan${search}`)
  return render(<Page />)
}

function listNames() {
  const list = screen.getByRole("list", { name: "Karyawan" })
  return within(list)
    .getAllByRole("button")
    .map((row) => row.querySelector(".text-label")?.textContent)
}

/** `useIsMobile` reads `innerWidth`, so a viewport is a width override. */
function setInnerWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: width,
  })
}

beforeEach(() => {
  window.history.replaceState({}, "", "/dev-backoffice-karyawan")
})

afterEach(() => {
  cleanup()
  setInnerWidth(1024)
})

describe("development Karyawan workspace", () => {
  it("uses KPI cards as filter tabs with arrow-key navigation", () => {
    open()
    const active = screen.getByRole("tab", { name: "Aktif 9" })
    expect(active.getAttribute("aria-selected")).toBe("true")
    expect(
      screen.getByRole("tab", { name: "Menunggu aktivasi 3" })
    ).toBeTruthy()
    expect(screen.getByRole("tab", { name: "Belum punya akun 2" })).toBeTruthy()
    expect(screen.getByRole("tab", { name: "Nonaktif 2" })).toBeTruthy()
    expect(screen.getByText("tertua 10 hari")).toBeTruthy()

    fireEvent.click(screen.getByRole("tab", { name: /Menunggu aktivasi/ }))
    expect(listNames()).toEqual([
      "Karyawan Contoh 10",
      "Karyawan Contoh 11",
      "Karyawan Contoh 12",
    ])
    expect(window.location.search).toContain("tab=pending")

    fireEvent.keyDown(screen.getByRole("tab", { name: /Menunggu aktivasi/ }), {
      key: "ArrowRight",
    })
    const none = screen.getByRole("tab", { name: /Belum punya akun/ })
    expect(none.getAttribute("aria-selected")).toBe("true")
    expect(document.activeElement).toBe(none)
    expect(listNames()).toEqual(["Karyawan Contoh 13", "Karyawan Contoh 14"])

    fireEvent.keyDown(none, { key: "End" })
    expect(
      screen
        .getByRole("tab", { name: /Nonaktif/ })
        .getAttribute("aria-selected")
    ).toBe("true")
  })

  it("moves the selected row with J/K and arrow keys", () => {
    open("?tab=pending")
    const current = () =>
      screen
        .getByRole("list", { name: "Karyawan" })
        .querySelector("[aria-current=true] .text-label")?.textContent
    expect(current()).toBe("Karyawan Contoh 10")
    fireEvent.keyDown(document.body, { key: "j" })
    expect(current()).toBe("Karyawan Contoh 11")
    fireEvent.keyDown(document.body, { key: "ArrowDown" })
    expect(current()).toBe("Karyawan Contoh 12")
    fireEvent.keyDown(document.body, { key: "k" })
    expect(current()).toBe("Karyawan Contoh 11")
  })

  it("filters by search, outlet and role with removable chips and reset", () => {
    open()
    fireEvent.change(screen.getByLabelText("Cari karyawan"), {
      target: { value: "0812-0000-0104" },
    })
    expect(listNames()).toEqual(["Karyawan Contoh 04"])
    fireEvent.change(screen.getByLabelText("Cari karyawan"), {
      target: { value: "" },
    })
    fireEvent.change(screen.getByLabelText("Filter peran"), {
      target: { value: "supervisor" },
    })
    expect(listNames()).toEqual(["Karyawan Contoh 02", "Karyawan Contoh 03"])
    fireEvent.change(screen.getByLabelText("Filter outlet"), {
      target: { value: "utara" },
    })
    expect(listNames()).toEqual(["Karyawan Contoh 02", "Karyawan Contoh 03"])
    fireEvent.click(
      screen.getByRole("button", { name: "Hapus filter Outlet Utara" })
    )
    expect(listNames()).toHaveLength(2)
    fireEvent.click(screen.getByRole("button", { name: "Reset" }))
    expect(listNames()).toHaveLength(9)
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull()
  })

  it("links the selected employee to the matching Rekap fixture", () => {
    open("?id=emp-04")

    expect(
      screen.getByRole("link", { name: "Lihat rekap" }).getAttribute("href")
    ).toBe("/dev-backoffice-rekap?employee=e04")
    expect(screen.queryByText("Segera")).toBeNull()
  })

  it("shows bulk actions only for rows that can be invited or reminded", () => {
    open()
    expect(screen.queryAllByRole("checkbox", { name: /^Pilih / })).toHaveLength(
      0
    )

    fireEvent.click(screen.getByRole("tab", { name: /Menunggu aktivasi/ }))
    expect(screen.queryByRole("toolbar")).toBeNull()
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Pilih Karyawan Contoh 10" })
    )
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Pilih Karyawan Contoh 11" })
    )
    const pendingBar = screen.getByRole("toolbar")
    expect(
      within(pendingBar).getByRole("button", { name: /Kirim ulang \(2\)/ })
    ).toBeTruthy()
    expect(
      within(pendingBar).queryByRole("button", { name: /Undang/ })
    ).toBeNull()
    expect(
      within(pendingBar).queryByRole("button", { name: /Nonaktifkan/ })
    ).toBeNull()

    fireEvent.click(screen.getByRole("tab", { name: /Belum punya akun/ }))
    expect(screen.queryByRole("toolbar")).toBeNull()
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Pilih semua karyawan di daftar" })
    )
    const noneBar = screen.getByRole("toolbar")
    expect(
      within(noneBar).getByRole("button", { name: /Undang \(1\)/ })
    ).toBeTruthy()
    expect(within(noneBar).getByText("1 tanpa email dilewati")).toBeTruthy()
    expect(
      within(noneBar).queryByRole("button", { name: /Kirim ulang/ })
    ).toBeNull()
  })

  it("resends an invitation with a pending state, fresh status and no undo", async () => {
    open("?tab=pending&id=emp-10")
    const line = () => screen.getByTestId("account-status-line").textContent
    expect(line()).toContain("kedaluwarsa")
    expect(
      screen.queryByRole("button", { name: /Salin tautan aktivasi/ })
    ).toBeNull()

    fireEvent.click(
      screen.getByRole("button", { name: "Kirim ulang undangan" })
    )
    const pending = screen.getByRole("button", { name: /Mengirim ulang/ })
    expect(pending).toHaveProperty("disabled", true)

    await waitFor(
      () =>
        expect(screen.getByRole("status").textContent).toContain(
          "Undangan dikirim ulang ke k***@contoh.id"
        ),
      { timeout: 2000 }
    )
    expect(line()).toContain("Undangan terkirim ke k***@contoh.id · baru saja")
    expect(screen.queryByRole("button", { name: "Batalkan" })).toBeNull()
    expect(
      screen.getByRole("button", { name: /Salin tautan aktivasi/ })
    ).toBeTruthy()
  })

  it("re-validates add-employee fields on change after the first submit", async () => {
    open()
    fireEvent.click(screen.getByRole("button", { name: "Tambah karyawan" }))
    const sheet = await screen.findByRole("dialog")
    const name = within(sheet).getByLabelText("Nama")
    expect(name.getAttribute("aria-invalid")).not.toBe("true")
    fireEvent.change(name, { target: { value: "" } })
    // No errors before the first submit.
    expect(within(sheet).queryByText("Isi nama karyawan.")).toBeNull()

    fireEvent.click(within(sheet).getByRole("button", { name: "Lanjut" }))
    expect(within(sheet).getByText("Isi nama karyawan.")).toBeTruthy()
    expect(within(sheet).getByText("Isi telepon atau email.")).toBeTruthy()
    expect(within(sheet).getByText("Pilih Outlet utama.")).toBeTruthy()

    fireEvent.change(name, { target: { value: "Karyawan Contoh 30" } })
    expect(within(sheet).queryByText("Isi nama karyawan.")).toBeNull()
    expect(name.getAttribute("aria-invalid")).toBe("false")

    // Telepon-or-email: filling email clears the error on both fields.
    fireEvent.change(within(sheet).getByLabelText("Email"), {
      target: { value: "karyawan30@contoh.id" },
    })
    expect(within(sheet).queryByText("Isi telepon atau email.")).toBeNull()
    expect(
      within(sheet).getByLabelText("Telepon").getAttribute("aria-invalid")
    ).toBe("false")
    expect(
      within(sheet).getByLabelText("Email").getAttribute("aria-invalid")
    ).toBe("false")

    fireEvent.change(within(sheet).getByLabelText("Outlet utama"), {
      target: { value: "timur" },
    })
    expect(within(sheet).queryByText("Pilih Outlet utama.")).toBeNull()

    // Clearing a valid field brings its error back immediately.
    fireEvent.change(name, { target: { value: " " } })
    expect(within(sheet).getByText("Isi nama karyawan.")).toBeTruthy()
  })

  it("validates the add-employee sheet and selects the new row", async () => {
    open()
    fireEvent.click(screen.getByRole("button", { name: "Tambah karyawan" }))
    const sheet = await screen.findByRole("dialog")
    fireEvent.click(within(sheet).getByRole("button", { name: "Lanjut" }))
    expect(within(sheet).getByText("Isi nama karyawan.")).toBeTruthy()
    expect(within(sheet).getByText("Isi telepon atau email.")).toBeTruthy()
    expect(within(sheet).getByText("Pilih Outlet utama.")).toBeTruthy()

    fireEvent.change(within(sheet).getByLabelText("Nama"), {
      target: { value: "Karyawan Contoh 30" },
    })
    fireEvent.change(within(sheet).getByLabelText("Email"), {
      target: { value: "salah" },
    })
    fireEvent.change(within(sheet).getByLabelText("Outlet utama"), {
      target: { value: "timur" },
    })
    fireEvent.click(within(sheet).getByRole("button", { name: "Lanjut" }))
    expect(within(sheet).getByText("Format email belum benar.")).toBeTruthy()

    fireEvent.change(within(sheet).getByLabelText("Email"), {
      target: { value: "karyawan30@contoh.id" },
    })
    fireEvent.click(within(sheet).getByRole("button", { name: "Lanjut" }))
    expect(within(sheet).getByRole("switch").getAttribute("aria-checked")).toBe(
      "true"
    )
    fireEvent.click(
      within(sheet).getByRole("button", { name: "Tambah karyawan" })
    )

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(
      document.activeElement?.isSameNode(
        screen.getAllByRole("button", { name: "Tambah karyawan" })[0]
      )
    ).toBe(true)
    expect(
      screen
        .getByRole("tab", { name: /Menunggu aktivasi 4/ })
        .getAttribute("aria-selected")
    ).toBe("true")
    expect(listNames()[0]).toBe("Karyawan Contoh 30")
    expect(
      screen
        .getByRole("list", { name: "Karyawan" })
        .querySelector("[aria-current=true] .text-label")?.textContent
    ).toBe("Karyawan Contoh 30")
    expect(screen.getByRole("status").textContent).toContain(
      "Karyawan ditambahkan · undangan terkirim"
    )
  })

  it("asks before discarding a filled add-employee sheet", async () => {
    open()
    fireEvent.click(screen.getByRole("button", { name: "Tambah karyawan" }))
    const sheet = await screen.findByRole("dialog")
    fireEvent.change(within(sheet).getByLabelText("Nama"), {
      target: { value: "Draf" },
    })
    fireEvent.click(within(sheet).getByRole("button", { name: "Batal" }))
    const confirm = await screen.findByRole("alertdialog")
    expect(within(confirm).getByText("Buang data karyawan baru?")).toBeTruthy()
  })

  it("shows the save bar only when the detail is dirty and saves once", async () => {
    open("?id=emp-04")
    expect(
      screen.queryByRole("region", { name: "Perubahan belum disimpan" })
    ).toBeNull()
    fireEvent.change(screen.getByLabelText("Telepon"), {
      target: { value: "0812-9999-0000" },
    })
    fireEvent.change(screen.getByLabelText("Outlet utama"), {
      target: { value: "selatan" },
    })
    expect(screen.getByLabelText("Berlaku mulai")).toHaveProperty(
      "value",
      "2026-11-26"
    )
    const bar = screen.getByRole("region", { name: "Perubahan belum disimpan" })
    fireEvent.click(
      within(bar).getByRole("button", { name: "Simpan perubahan" })
    )
    await waitFor(
      () =>
        expect(screen.getByRole("status").textContent).toContain(
          "Perubahan tersimpan"
        ),
      { timeout: 2000 }
    )
    expect(
      screen.queryByRole("region", { name: "Perubahan belum disimpan" })
    ).toBeNull()
    expect(screen.getByLabelText("Telepon")).toHaveProperty(
      "value",
      "0812-9999-0000"
    )

    fireEvent.change(screen.getByLabelText("Telepon"), {
      target: { value: "0812-1111-2222" },
    })
    expect(
      screen.getByRole("region", { name: "Perubahan belum disimpan" })
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Buang" }))
    expect(
      screen.queryByRole("region", { name: "Perubahan belum disimpan" })
    ).toBeNull()
  })

  it("keeps Kiosk PIN controls out of the V1.0 preview", () => {
    open("?id=emp-04")
    expect(screen.getByRole("heading", { name: "Akun & akses" })).toBeTruthy()
    expect(screen.queryByRole("heading", { name: "PIN kiosk" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Buat PIN" })).toBeNull()
    expect(screen.queryByText("Organisasi memakai kiosk")).toBeNull()
  })

  it("requires a reason before deactivating access", async () => {
    open("?id=emp-04")
    fireEvent.click(screen.getByRole("button", { name: "Lainnya" }))
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Nonaktifkan akses" })
    )
    const dialog = await screen.findByRole("alertdialog")
    expect(
      within(dialog).getByText(
        "Tidak bisa masuk aplikasi. Riwayat presensi tetap tersimpan."
      )
    ).toBeTruthy()
    const confirm = within(dialog).getByRole("button", {
      name: "Nonaktifkan akses",
    })
    expect(confirm).toHaveProperty("disabled", true)
    fireEvent.change(within(dialog).getByLabelText("Alasan"), {
      target: { value: "Kontrak selesai" },
    })
    fireEvent.click(confirm)
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Nonaktif 3" })).toBeTruthy()
    )
  })

  it("renders the Supervisor view as read-only and scoped to accessible outlets", () => {
    open("?state=tidak-berwenang&id=emp-04")
    expect(screen.queryByRole("button", { name: "Tambah karyawan" })).toBeNull()
    expect(
      screen.getByText(/Outlet yang dapat Anda akses: Outlet Utara/)
    ).toBeTruthy()
    expect(screen.getByRole("tab", { name: "Aktif 4" })).toBeTruthy()
    for (const name of [
      "Ubah peran",
      "Lainnya",
      "Reset kata sandi",
      "Ubah email",
    ])
      expect(screen.queryByRole("button", { name })).toBeNull()
    fireEvent.click(screen.getByRole("tab", { name: /Menunggu aktivasi/ }))
    expect(screen.queryAllByRole("checkbox", { name: /^Pilih / })).toHaveLength(
      0
    )
    expect(
      screen.queryByRole("button", { name: "Kirim ulang undangan" })
    ).toBeNull()
  })

  it("covers empty, loading and failed states", () => {
    open("?state=kosong")
    expect(screen.getByText("Belum ada karyawan")).toBeTruthy()
    cleanup()
    open("?state=memuat")
    expect(
      screen.getByRole("status", { name: "Memuat karyawan…" })
    ).toBeTruthy()
    cleanup()
    open("?state=gagal")
    expect(
      screen.getByText("Data karyawan belum dapat dimuat. Coba lagi.")
    ).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }))
    expect(screen.getByRole("tab", { name: "Aktif 9" })).toBeTruthy()
  })
  it("keeps the list to three columns and swaps the header row for bulk actions", () => {
    open("?tab=pending")
    expect(screen.queryByText(/Siapa yang bekerja/)).toBeNull()
    expect(screen.getByText("Outlet · peran")).toBeTruthy()
    expect(screen.queryByText(/Terakhir absen$/i)).toBeNull()
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Pilih Karyawan Contoh 11" })
    )
    const toolbar = screen.getByRole("toolbar", {
      name: "Tindakan untuk karyawan terpilih",
    })
    expect(toolbar.parentElement?.className).toContain("sticky")
    expect(screen.queryByText("Outlet · peran")).toBeNull()
    fireEvent.click(
      within(toolbar).getByRole("button", { name: "Batalkan pilihan" })
    )
    expect(screen.getByText("Outlet · peran")).toBeTruthy()
  })

  it("shows last attendance in the detail header and hides empty month totals", () => {
    open("?tab=pending&id=emp-11")
    const detail = screen.getByRole("region", { name: "Rincian karyawan" })
    expect(within(detail).getByText("Belum pernah absen")).toBeTruthy()
    expect(
      within(detail).getByText("Belum ada presensi bulan ini")
    ).toBeTruthy()
    expect(within(detail).queryByText("0 hari")).toBeNull()
    expect(within(detail).getByTestId("link-hint").textContent).toBe(
      "Tautan bisa disalin setelah kirim ulang."
    )
    cleanup()
    open("?id=emp-04")
    const active = screen.getByRole("region", { name: "Rincian karyawan" })
    expect(
      within(active).getByText(/^Terakhir absen 22 Nov 07\.58$/)
    ).toBeTruthy()
    const employee = INITIAL_EMPLOYEES.find(({ id }) => id === "emp-04")
    expect(within(active).getByText(`${employee?.monthDays} hari`)).toBeTruthy()
  })

  it("opens the detail as a full-height sheet below md", () => {
    setInnerWidth(390)
    open("?id=emp-04")
    // The desktop column is present in the DOM but hidden under `md`.
    const column = screen.getByRole("region", { name: "Rincian karyawan" })
    expect(column.className).toContain("hidden")
    // Clicking a row opens the drawer with a way back.
    const list = screen.getByRole("list", { name: "Karyawan" })
    fireEvent.click(within(list).getAllByRole("button")[0])
    const drawer = screen.getByRole("dialog")
    expect(within(drawer).getByRole("button", { name: "Kembali" })).toBeTruthy()
    // The drawer is named for the record and shows its detail body.
    expect(drawer.getAttribute("aria-labelledby")).toBeTruthy()
    expect(
      within(drawer).getAllByText(INITIAL_EMPLOYEES[0].name).length
    ).toBeGreaterThan(0)
    fireEvent.click(within(drawer).getByRole("button", { name: "Kembali" }))
    waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })
})
